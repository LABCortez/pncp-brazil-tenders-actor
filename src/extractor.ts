import { PncpClient } from './pncpClient.js';
import type { ActorInput, NormalizedInput, TenderRecord } from './types.js';
import { addDays, formatDateYYYYMMDD, mapRawTenderToRecord, matchesFilters, normalizeInput } from './utils.js';

export interface ExtractionStats {
    mode: NormalizedInput['mode'];
    requestsMade: number;
    rawScanned: number;
    duplicatesSkipped: number;
    filteredOut: number;
    savedCount: number;
    stoppedByChargeLimit: boolean;
    sliceErrors: number;
}

export interface ExtractOptions {
    input?: ActorInput | null;
    client?: PncpClient;
    now?: Date;
    maxPagesPerSlice?: number;
    onRecord?: (record: TenderRecord) => Promise<boolean | void> | boolean | void;
    logger?: {
        info: (msg: string, data?: Record<string, unknown>) => void;
        warning: (msg: string, data?: Record<string, unknown>) => void;
    };
}

export interface ExtractResult {
    records: TenderRecord[];
    stats: ExtractionStats;
    normalizedInput: NormalizedInput;
}

/**
 * Extracts, deduplicates, filters, and normalizes Brazilian public tenders from PNCP.
 * Returns collected records and execution metrics.
 */
export async function extractPncpTenders(options: ExtractOptions = {}): Promise<ExtractResult> {
    const normalizedInput = normalizeInput(options.input);
    const now = options.now ?? new Date();
    const client = options.client ?? new PncpClient({ logger: options.logger });

    const hasClientSideFilters =
        normalizedInput.normalizedKeywords.length > 0 ||
        normalizedInput.minEstimatedValue !== null ||
        normalizedInput.maxEstimatedValue !== null ||
        normalizedInput.uf.length > 5;

    // PNCP API enforces 10 <= tamanhoPagina <= 50.
    const pageSize = hasClientSideFilters
        ? 50
        : Math.min(50, Math.max(10, normalizedInput.maxItems));

    const maxPagesPerSlice = options.maxPagesPerSlice ?? (hasClientSideFilters ? 20 : 15);

    // Date parameters (Brasília timezone, YYYYMMDD).
    const dataInicial = normalizedInput.mode === 'publicacoes_recentes'
        ? formatDateYYYYMMDD(addDays(now, -normalizedInput.daysBack))
        : undefined;

    const dataFinal = normalizedInput.mode === 'publicacoes_recentes'
        ? formatDateYYYYMMDD(now)
        : formatDateYYYYMMDD(addDays(now, Math.max(30, normalizedInput.daysBack * 10)));

    // Query API per UF when <= 5 states are selected; otherwise query nationwide and filter locally.
    const ufSlices: Array<string | undefined> =
        normalizedInput.uf.length > 0 && normalizedInput.uf.length <= 5
            ? normalizedInput.uf
            : [undefined];

    const seenIds = new Set<string>();
    const records: TenderRecord[] = [];
    const stats: ExtractionStats = {
        mode: normalizedInput.mode,
        requestsMade: 0,
        rawScanned: 0,
        duplicatesSkipped: 0,
        filteredOut: 0,
        savedCount: 0,
        stoppedByChargeLimit: false,
        sliceErrors: 0,
    };

    options.logger?.info('Starting PNCP tender extraction', {
        mode: normalizedInput.mode,
        modalidades: normalizedInput.modalidades,
        uf: normalizedInput.uf,
        keywords: normalizedInput.keywords,
        dataInicial,
        dataFinal,
        maxItems: normalizedInput.maxItems,
        pageSize,
    });

    outerLoop:
    for (const modalidade of normalizedInput.modalidades) {
        for (const ufSlice of ufSlices) {
            let pagina = 1;

            while (pagina <= maxPagesPerSlice && stats.savedCount < normalizedInput.maxItems) {
                let page;
                try {
                    stats.requestsMade += 1;
                    page = await client.fetchPage({
                        mode: normalizedInput.mode,
                        pagina,
                        tamanhoPagina: pageSize,
                        codigoModalidadeContratacao: modalidade,
                        uf: ufSlice,
                        dataInicial,
                        dataFinal,
                    });
                } catch (error) {
                    stats.sliceErrors += 1;
                    options.logger?.warning('Failed to fetch PNCP slice; continuing with remaining modalities/states', {
                        modalidade,
                        uf: ufSlice ?? 'ALL',
                        pagina,
                        error: error instanceof Error ? error.message : String(error),
                    });
                    break;
                }

                if (page.empty || page.data.length === 0) {
                    break;
                }

                const extractedAtIso = new Date().toISOString();

                for (const raw of page.data) {
                    if (stats.savedCount >= normalizedInput.maxItems) {
                        break outerLoop;
                    }

                    stats.rawScanned += 1;
                    const record = mapRawTenderToRecord(raw, extractedAtIso);
                    if (!record) {
                        stats.filteredOut += 1;
                        continue;
                    }

                    if (seenIds.has(record.numeroControlePNCP)) {
                        stats.duplicatesSkipped += 1;
                        continue;
                    }

                    if (!matchesFilters(raw, record, normalizedInput)) {
                        stats.filteredOut += 1;
                        continue;
                    }

                    seenIds.add(record.numeroControlePNCP);

                    if (options.onRecord) {
                        const shouldContinue = await options.onRecord(record);
                        if (shouldContinue === false) {
                            stats.stoppedByChargeLimit = true;
                            break outerLoop;
                        }
                    }

                    records.push(record);
                    stats.savedCount += 1;
                }

                if (page.paginasRestantes <= 0 || pagina >= page.totalPaginas) {
                    break;
                }

                pagina += 1;
            }
        }
    }

    if (stats.savedCount === 0 && stats.sliceErrors > 0 && stats.rawScanned === 0) {
        throw new Error(`All PNCP API requests failed (${stats.sliceErrors} slice errors).`);
    }

    return { records, stats, normalizedInput };
}
