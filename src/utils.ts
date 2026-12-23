import type { ActorInput, NormalizedInput, PncpRawTender, TenderRecord } from './types.js';

export const VALID_UFS = new Set([
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
    'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
    'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

export const DEFAULT_MODALIDADES = ['6', '8', '4'];

/**
 * Normalizes Brazilian Portuguese text by stripping accents/diacritics,
 * lowercasing, and collapsing repeated whitespace.
 */
export function normalizeText(value: string | null | undefined): string {
    if (!value) return '';
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Cleans display strings without lowercasing or removing accents.
 */
export function cleanDisplayText(value: string | null | undefined): string {
    if (!value) return '';
    return value.replace(/\s+/g, ' ').trim();
}

/**
 * Formats a Date into YYYYMMDD in America/Sao_Paulo timezone (Brasília time).
 */
export function formatDateYYYYMMDD(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);

    const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const month = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${year}${month}${day}`;
}

export function addDays(baseDate: Date, deltaDays: number): Date {
    const d = new Date(baseDate.getTime());
    d.setUTCDate(d.getUTCDate() + deltaDays);
    return d;
}

export function normalizeInput(raw?: ActorInput | null): NormalizedInput {
    const mode = raw?.mode === 'publicacoes_recentes' ? 'publicacoes_recentes' : 'propostas_abertas';

    const keywords = (raw?.keywords ?? [])
        .map((k) => cleanDisplayText(String(k)))
        .filter(Boolean);

    const normalizedKeywords = keywords.map((k) => normalizeText(k)).filter(Boolean);

    const uf = Array.from(
        new Set(
            (raw?.uf ?? [])
                .map((s) => String(s).trim().toUpperCase())
                .filter((s) => VALID_UFS.has(s)),
        ),
    );

    const rawModalidades = (raw?.modalidades ?? DEFAULT_MODALIDADES)
        .map((m) => String(m).trim())
        .filter((m) => /^\d+$/.test(m));
    const modalidades = rawModalidades.length > 0 ? Array.from(new Set(rawModalidades)) : [...DEFAULT_MODALIDADES];

    const daysBackRaw = typeof raw?.daysBack === 'number' && Number.isFinite(raw.daysBack)
        ? Math.floor(raw.daysBack)
        : 3;
    const daysBack = Math.min(30, Math.max(1, daysBackRaw));

    const minEstimatedValue = typeof raw?.minEstimatedValue === 'number' && Number.isFinite(raw.minEstimatedValue)
        ? Math.max(0, raw.minEstimatedValue)
        : null;

    const maxEstimatedValue = typeof raw?.maxEstimatedValue === 'number' && Number.isFinite(raw.maxEstimatedValue)
        ? Math.max(0, raw.maxEstimatedValue)
        : null;

    const maxItemsRaw = typeof raw?.maxItems === 'number' && Number.isFinite(raw.maxItems)
        ? Math.floor(raw.maxItems)
        : 50;
    const maxItems = Math.min(2000, Math.max(1, maxItemsRaw));

    return {
        mode,
        keywords,
        normalizedKeywords,
        uf,
        modalidades,
        daysBack,
        minEstimatedValue,
        maxEstimatedValue,
        maxItems,
    };
}

export function buildPncpPortalUrl(raw: PncpRawTender): string | null {
    const cnpj = raw.orgaoEntidade?.cnpj?.replace(/\D/g, '');
    const ano = raw.anoCompra;
    const seq = raw.sequencialCompra;
    if (!cnpj || !ano || !seq) return null;
    return `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${seq}`;
}

export function formatBrlCurrency(value: number | null): string {
    if (value === null || !Number.isFinite(value)) return 'Valor não informado';
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        maximumFractionDigits: 2,
    }).format(value);
}

export function formatShortDate(isoDate: string | null): string {
    if (!isoDate) return 'N/D';
    const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/);
    if (!match) return isoDate;
    const [, y, m, d, hm] = match;
    return hm ? `${d}/${m}/${y} ${hm}` : `${d}/${m}/${y}`;
}

export function truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

/**
 * Builds a crisp 2-line summary ready for WhatsApp, Telegram, Slack, or n8n alerts.
 */
export function buildSummaryText(record: Omit<TenderRecord, 'summaryText'>): string {
    const location = [record.municipio, record.uf].filter(Boolean).join('/') || 'Brasil';
    const modality = record.modalidade || 'Licitação';
    const valueStr = formatBrlCurrency(record.valorTotalEstimadoBRL);
    const deadlineStr = record.dataEncerramentoProposta
        ? `Encerramento: ${formatShortDate(record.dataEncerramentoProposta)}`
        : `Publicação: ${formatShortDate(record.dataPublicacao)}`;

    const line1 = `[${location}] ${modality} | ${truncate(record.orgaoNome, 70)} | ${valueStr}`;
    const line2 = `${truncate(record.objeto, 140)} (${deadlineStr})${record.linkPortalPNCP ? ` — ${record.linkPortalPNCP}` : ''}`;
    return `${line1}\n${line2}`;
}

export function mapRawTenderToRecord(raw: PncpRawTender, extractedAtIso: string): TenderRecord | null {
    const numeroControlePNCP = cleanDisplayText(raw.numeroControlePNCP);
    if (!numeroControlePNCP) return null;

    const objeto = cleanDisplayText(raw.objetoCompra) || 'Objeto não informado';
    const orgaoNome = cleanDisplayText(raw.orgaoEntidade?.razaoSocial) || 'Órgão não informado';
    const cnpjOrgao = raw.orgaoEntidade?.cnpj?.replace(/\D/g, '') || null;
    const uf = raw.unidadeOrgao?.ufSigla?.trim().toUpperCase() || null;
    const municipio = cleanDisplayText(raw.unidadeOrgao?.municipioNome) || null;
    const modalidade = cleanDisplayText(raw.modalidadeNome) || null;
    const situacao = cleanDisplayText(raw.situacaoCompraNome) || null;
    const valorTotalEstimadoBRL =
        typeof raw.valorTotalEstimado === 'number' && Number.isFinite(raw.valorTotalEstimado)
            ? raw.valorTotalEstimado
            : null;

    const dataPublicacao = cleanDisplayText(raw.dataPublicacaoPncp || raw.dataInclusao) || null;
    const dataEncerramentoProposta = cleanDisplayText(raw.dataEncerramentoProposta) || null;
    const linkSistemaOrigem = cleanDisplayText(raw.linkSistemaOrigem) || cleanDisplayText(raw.linkProcessoEletronico) || null;
    const linkPortalPNCP = buildPncpPortalUrl(raw);

    const base: Omit<TenderRecord, 'summaryText'> = {
        numeroControlePNCP,
        objeto,
        orgaoNome,
        cnpjOrgao,
        uf,
        municipio,
        modalidade,
        situacao,
        valorTotalEstimadoBRL,
        dataPublicacao,
        dataEncerramentoProposta,
        linkSistemaOrigem,
        linkPortalPNCP,
        extractedAt: extractedAtIso,
    };

    return {
        ...base,
        summaryText: buildSummaryText(base),
    };
}

export function matchesFilters(raw: PncpRawTender, record: TenderRecord, input: NormalizedInput): boolean {
    if (input.uf.length > 0) {
        if (!record.uf || !input.uf.includes(record.uf)) {
            return false;
        }
    }

    if (input.minEstimatedValue !== null) {
        if (record.valorTotalEstimadoBRL === null || record.valorTotalEstimadoBRL < input.minEstimatedValue) {
            return false;
        }
    }

    if (input.maxEstimatedValue !== null) {
        if (record.valorTotalEstimadoBRL === null || record.valorTotalEstimadoBRL > input.maxEstimatedValue) {
            return false;
        }
    }

    if (input.normalizedKeywords.length > 0) {
        const searchable = normalizeText(
            [
                raw.objetoCompra,
                raw.informacaoComplementar,
                raw.orgaoEntidade?.razaoSocial,
                raw.unidadeOrgao?.nomeUnidade,
                raw.unidadeOrgao?.municipioNome,
            ]
                .filter(Boolean)
                .join(' '),
        );

        const hasMatch = input.normalizedKeywords.some((kw) => searchable.includes(kw));
        if (!hasMatch) {
            return false;
        }
    }

    return true;
}
