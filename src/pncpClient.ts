import type { ExtractionMode, PncpPageResponse } from './types.js';

const PNCP_BASE_URL = 'https://pncp.gov.br/api/consulta/v1/contratacoes';
const USER_AGENT = 'BrazilPNCPTendersExtractor/1.0 (+https://apify.com; official-pncp-api-client)';

export interface FetchPageParams {
    mode: ExtractionMode;
    pagina: number;
    tamanhoPagina: number;
    codigoModalidadeContratacao?: string;
    uf?: string;
    dataInicial?: string;
    dataFinal: string;
}

export interface PncpClientOptions {
    timeoutMs?: number;
    maxRetries?: number;
    minDelayBetweenRequestsMs?: number;
    logger?: {
        info: (msg: string, data?: Record<string, unknown>) => void;
        warning: (msg: string, data?: Record<string, unknown>) => void;
    };
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue: string | null): number | null {
    if (!headerValue) return null;
    const seconds = Number(headerValue);
    if (Number.isFinite(seconds) && seconds >= 0) {
        return Math.min(30_000, Math.round(seconds * 1000));
    }
    const targetMs = Date.parse(headerValue);
    if (!Number.isNaN(targetMs)) {
        return Math.min(30_000, Math.max(500, targetMs - Date.now()));
    }
    return null;
}

export class PncpClient {
    private readonly timeoutMs: number;
    private readonly maxRetries: number;
    private readonly minDelayMs: number;
    private readonly logger?: PncpClientOptions['logger'];
    private lastRequestAt = 0;

    constructor(options: PncpClientOptions = {}) {
        this.timeoutMs = options.timeoutMs ?? 20_000;
        this.maxRetries = options.maxRetries ?? 4;
        this.minDelayMs = options.minDelayBetweenRequestsMs ?? 250;
        this.logger = options.logger;
    }

    buildUrl(params: FetchPageParams): string {
        const endpoint = params.mode === 'publicacoes_recentes' ? 'publicacao' : 'proposta';
        const clampedPageSize = Math.min(50, Math.max(10, Math.floor(params.tamanhoPagina)));
        const search = new URLSearchParams();

        if (params.mode === 'publicacoes_recentes' && params.dataInicial) {
            search.set('dataInicial', params.dataInicial);
        }
        search.set('dataFinal', params.dataFinal);

        if (params.codigoModalidadeContratacao) {
            search.set('codigoModalidadeContratacao', params.codigoModalidadeContratacao);
        }
        if (params.uf) {
            search.set('uf', params.uf);
        }

        search.set('pagina', String(Math.max(1, Math.floor(params.pagina))));
        search.set('tamanhoPagina', String(clampedPageSize));

        return `${PNCP_BASE_URL}/${endpoint}?${search.toString()}`;
    }

    private async applyRateLimit(): Promise<void> {
        const elapsed = Date.now() - this.lastRequestAt;
        if (this.lastRequestAt > 0 && elapsed < this.minDelayMs) {
            await sleep(this.minDelayMs - elapsed);
        }
        this.lastRequestAt = Date.now();
    }

    async fetchPage(params: FetchPageParams): Promise<PncpPageResponse> {
        const url = this.buildUrl(params);
        let lastError: Error | null = null;

        for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
            await this.applyRateLimit();

            try {
                const response = await fetch(url, {
                    method: 'GET',
                    headers: {
                        Accept: 'application/json',
                        'User-Agent': USER_AGENT,
                    },
                    signal: AbortSignal.timeout(this.timeoutMs),
                });

                if (response.status === 204) {
                    return {
                        data: [],
                        totalRegistros: 0,
                        totalPaginas: 0,
                        numeroPagina: params.pagina,
                        paginasRestantes: 0,
                        empty: true,
                    };
                }

                if (response.status === 429 || response.status >= 500) {
                    const retryAfter = parseRetryAfterMs(response.headers.get('retry-after'));
                    const backoffMs = retryAfter ?? Math.min(15_000, 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250));
                    this.logger?.warning(`PNCP API returned HTTP ${response.status}; retrying`, {
                        attempt,
                        maxRetries: this.maxRetries,
                        backoffMs,
                        url,
                    });
                    if (attempt < this.maxRetries) {
                        await sleep(backoffMs);
                        continue;
                    }
                    throw new Error(`PNCP API failed after ${attempt} attempts with HTTP ${response.status}`);
                }

                if (!response.ok) {
                    const bodyText = await response.text().catch(() => '');
                    throw new Error(`PNCP API HTTP ${response.status}: ${bodyText.slice(0, 300)}`);
                }

                const text = await response.text();
                if (!text.trim()) {
                    return {
                        data: [],
                        totalRegistros: 0,
                        totalPaginas: 0,
                        numeroPagina: params.pagina,
                        paginasRestantes: 0,
                        empty: true,
                    };
                }

                const json = JSON.parse(text) as Partial<PncpPageResponse>;
                const data = Array.isArray(json.data) ? json.data : [];
                return {
                    data,
                    totalRegistros: typeof json.totalRegistros === 'number' ? json.totalRegistros : data.length,
                    totalPaginas: typeof json.totalPaginas === 'number' ? json.totalPaginas : (data.length > 0 ? 1 : 0),
                    numeroPagina: typeof json.numeroPagina === 'number' ? json.numeroPagina : params.pagina,
                    paginasRestantes: typeof json.paginasRestantes === 'number' ? json.paginasRestantes : 0,
                    empty: Boolean(json.empty ?? data.length === 0),
                };
            } catch (error) {
                lastError = error instanceof Error ? error : new Error(String(error));
                const isRetryable =
                    lastError.name === 'TimeoutError' ||
                    lastError.name === 'AbortError' ||
                    lastError.message.includes('fetch failed') ||
                    lastError.message.includes('HTTP 429') ||
                    lastError.message.includes('HTTP 5');

                if (isRetryable && attempt < this.maxRetries) {
                    const backoffMs = Math.min(15_000, 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250));
                    this.logger?.warning('PNCP request failed transiently; retrying', {
                        attempt,
                        maxRetries: this.maxRetries,
                        backoffMs,
                        error: lastError.message,
                    });
                    await sleep(backoffMs);
                    continue;
                }

                throw lastError;
            }
        }

        throw lastError ?? new Error('PNCP request failed unexpectedly');
    }
}
