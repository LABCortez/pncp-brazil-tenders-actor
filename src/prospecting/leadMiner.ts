import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
    addDays,
    cleanDisplayText,
    formatBrlCurrency,
    formatDateYYYYMMDD,
    normalizeText,
    truncate,
} from '../utils.js';

const PNCP_CONTRACTS_URL = 'https://pncp.gov.br/api/consulta/v1/contratos';
const BRASIL_API_CNPJ_URL = 'https://brasilapi.com.br/api/cnpj/v1';
const USER_AGENT = 'RadarPNCPDireto/1.0 (+https://github.com/LABCortez/pncp-brazil-tenders-actor)';

export interface PncpRawContract {
    tipoPessoa?: string | null;
    niFornecedor?: string | null;
    nomeRazaoSocialFornecedor?: string | null;
    objetoContrato?: string | null;
    informacaoComplementar?: string | null;
    valorGlobal?: number | null;
    valorInicial?: number | null;
    dataAssinatura?: string | null;
    dataVigenciaInicio?: string | null;
    dataVigenciaFim?: string | null;
    orgaoEntidade?: {
        razaoSocial?: string | null;
        cnpj?: string | null;
    } | null;
    unidadeOrgao?: {
        ufSigla?: string | null;
        municipioNome?: string | null;
    } | null;
}

export interface BrasilApiCnpjResponse {
    cnpj?: string;
    razao_social?: string | null;
    nome_fantasia?: string | null;
    porte?: string | null;
    cnae_fiscal?: number | null;
    cnae_fiscal_descricao?: string | null;
    municipio?: string | null;
    uf?: string | null;
    ddd_telefone_1?: string | null;
    ddd_telefone_2?: string | null;
    email?: string | null;
    capital_social?: number | null;
    qsa?: Array<{
        nome_socio?: string | null;
        qualificacao_socio?: string | null;
    }> | null;
}

export interface MinedLead {
    cnpj: string;
    razaoSocial: string;
    nomeFantasia: string | null;
    porte: string | null;
    cnaeCodigo: string | null;
    cnaeDescricao: string | null;
    municipio: string | null;
    uf: string | null;
    socioPrincipal: string | null;
    cargoSocio: string | null;
    telefone: string | null;
    telefoneSecundario: string | null;
    email: string | null;
    capitalSocialBRL: number | null;
    contratosRecentesCount: number;
    valorTotalContratosBRL: number;
    ultimoOrgaoComprador: string | null;
    ultimoObjetoContrato: string;
    vigenciaFimMaisProxima: string | null;
    whatsappDigits: string | null;
    whatsappOutreachUrl: string | null;
    outreachMessage: string;
}

export interface MineLeadsOptions {
    nicheKeywords?: string[];
    uf?: string[];
    daysBack?: number;
    minValue?: number;
    maxValue?: number;
    limit?: number;
    maxPages?: number;
    enrichCnpj?: boolean;
    now?: Date;
}

export interface MineLeadsResult {
    leads: MinedLead[];
    contractsScanned: number;
    uniqueCnpjsMatched: number;
    pagesFetched: number;
}

interface ContractAggregate {
    cnpj: string;
    razaoSocial: string;
    uf: string | null;
    municipio: string | null;
    contratosCount: number;
    valorTotalBRL: number;
    ultimoOrgao: string | null;
    ultimoObjeto: string;
    vigenciaFimMaisProxima: string | null;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeBrazilianPhoneToWhatsapp(rawPhone: string | null | undefined): string | null {
    if (!rawPhone) return null;
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 13) return null;
    if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
        return digits;
    }
    if (digits.length === 10 || digits.length === 11) {
        return `55${digits}`;
    }
    return null;
}

export function extractFirstName(fullName: string | null | undefined): string | null {
    const cleaned = cleanDisplayText(fullName);
    if (!cleaned) return null;
    const first = cleaned.split(' ')[0];
    if (!first || first.length < 2) return null;
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

export function pickPrimaryPartner(
    qsa?: BrasilApiCnpjResponse['qsa'],
): { nome: string | null; cargo: string | null } {
    if (!Array.isArray(qsa) || qsa.length === 0) {
        return { nome: null, cargo: null };
    }
    const preferred =
        qsa.find((s) => /administrador|diretor|presidente|titular/i.test(s.qualificacao_socio ?? '')) ??
        qsa[0];

    return {
        nome: cleanDisplayText(preferred?.nome_socio) || null,
        cargo: cleanDisplayText(preferred?.qualificacao_socio) || null,
    };
}

export function buildLeadOutreachMessage(params: {
    socioPrincipal: string | null;
    companyName: string;
    uf: string | null;
    nicheLabel: string;
    valorTotalContratosBRL: number;
    vigenciaFimMaisProxima: string | null;
}): string {
    const firstName = extractFirstName(params.socioPrincipal);
    const greeting = firstName ? `Olá ${firstName}, tudo bem?` : 'Olá, tudo bem?';
    const ufPart = params.uf ? ` em ${params.uf}` : '';
    const valueNote =
        params.valorTotalContratosBRL >= 10_000
            ? ` (vi contratações recentes somando ${formatBrlCurrency(params.valorTotalContratosBRL)})`
            : '';
    const renewalHook = params.vigenciaFimMaisProxima
        ? ` Também mapeamos vigências próximas (${params.vigenciaFimMaisProxima}).`
        : '';

    return [
        `${greeting} Vi nos dados públicos do PNCP que a ${truncate(params.companyName, 55)} já fornece para órgãos públicos${ufPart} na área de ${params.nicheLabel}${valueNote}.`,
        `Rodei nosso Radar PNCP Direto hoje cedo e separei um dossiê gratuito com editais abertos agora no seu segmento (com valor estimado, prazo e link oficial do PNCP).${renewalHook}`,
        'Posso te enviar esse dossiê gratuito por aqui para o seu comercial avaliar? (Sem custo e sem compromisso — se não tiver interesse, basta responder PARAR).',
    ].join('\n\n');
}

export function aggregateContractsBySupplier(
    contracts: PncpRawContract[],
    options: {
        normalizedKeywords: string[];
        ufSet: Set<string>;
        minValue: number;
        maxValue: number;
    },
): ContractAggregate[] {
    const map = new Map<string, ContractAggregate>();

    for (const c of contracts) {
        if (c.tipoPessoa && c.tipoPessoa.toUpperCase() !== 'PJ') continue;

        const cnpj = (c.niFornecedor ?? '').replace(/\D/g, '');
        if (cnpj.length !== 14) continue;

        const uf = c.unidadeOrgao?.ufSigla?.trim().toUpperCase() || null;
        if (options.ufSet.size > 0 && (!uf || !options.ufSet.has(uf))) {
            continue;
        }

        const objeto = cleanDisplayText(c.objetoContrato) || 'Objeto não informado';
        const razaoSocial = cleanDisplayText(c.nomeRazaoSocialFornecedor) || 'Empresa não informada';

        if (options.normalizedKeywords.length > 0) {
            const searchable = normalizeText(
                [objeto, c.informacaoComplementar, razaoSocial].filter(Boolean).join(' '),
            );
            const matched = options.normalizedKeywords.some((kw) => searchable.includes(kw));
            if (!matched) continue;
        }

        const valor =
            typeof c.valorGlobal === 'number' && Number.isFinite(c.valorGlobal)
                ? c.valorGlobal
                : typeof c.valorInicial === 'number' && Number.isFinite(c.valorInicial)
                    ? c.valorInicial
                    : 0;

        const existing = map.get(cnpj);
        const vigencia = cleanDisplayText(c.dataVigenciaFim) || null;
        const orgao = cleanDisplayText(c.orgaoEntidade?.razaoSocial) || null;
        const municipio = cleanDisplayText(c.unidadeOrgao?.municipioNome) || null;

        if (!existing) {
            map.set(cnpj, {
                cnpj,
                razaoSocial,
                uf,
                municipio,
                contratosCount: 1,
                valorTotalBRL: valor,
                ultimoOrgao: orgao,
                ultimoObjeto: objeto,
                vigenciaFimMaisProxima: vigencia,
            });
        } else {
            existing.contratosCount += 1;
            existing.valorTotalBRL += valor;
            if (vigencia && (!existing.vigenciaFimMaisProxima || vigencia < existing.vigenciaFimMaisProxima)) {
                existing.vigenciaFimMaisProxima = vigencia;
            }
            if (valor > 0 && existing.ultimoObjeto === 'Objeto não informado') {
                existing.ultimoObjeto = objeto;
            }
        }
    }

    return Array.from(map.values())
        .filter((agg) => agg.valorTotalBRL >= options.minValue && agg.valorTotalBRL <= options.maxValue)
        .sort((a, b) => b.valorTotalBRL - a.valorTotalBRL);
}

async function fetchContractsPage(params: {
    dataInicial: string;
    dataFinal: string;
    pagina: number;
    tamanhoPagina: number;
}): Promise<{ data: PncpRawContract[]; paginasRestantes: number; totalPaginas: number }> {
    const qs = new URLSearchParams({
        dataInicial: params.dataInicial,
        dataFinal: params.dataFinal,
        pagina: String(params.pagina),
        tamanhoPagina: String(Math.min(500, Math.max(10, params.tamanhoPagina))),
    });
    const url = `${PNCP_CONTRACTS_URL}?${qs.toString()}`;

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const res = await fetch(url, {
                headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
                signal: AbortSignal.timeout(25_000),
            });
            if (res.status === 204) {
                return { data: [], paginasRestantes: 0, totalPaginas: 0 };
            }
            if (res.status === 429 || res.status >= 500) {
                if (attempt < 3) {
                    await sleep(1000 * attempt);
                    continue;
                }
                throw new Error(`PNCP /v1/contratos HTTP ${res.status}`);
            }
            if (!res.ok) {
                throw new Error(`PNCP /v1/contratos HTTP ${res.status}`);
            }
            const json = (await res.json()) as {
                data?: PncpRawContract[];
                paginasRestantes?: number;
                totalPaginas?: number;
            };
            return {
                data: Array.isArray(json.data) ? json.data : [],
                paginasRestantes: json.paginasRestantes ?? 0,
                totalPaginas: json.totalPaginas ?? 0,
            };
        } catch (err) {
            if (attempt < 3) {
                await sleep(1000 * attempt);
                continue;
            }
            throw err;
        }
    }
    return { data: [], paginasRestantes: 0, totalPaginas: 0 };
}

async function fetchBrasilApiCnpj(cnpj: string): Promise<BrasilApiCnpjResponse | null> {
    const url = `${BRASIL_API_CNPJ_URL}/${cnpj}`;
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            const res = await fetch(url, {
                headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
                signal: AbortSignal.timeout(15_000),
            });
            if (res.status === 404 || res.status === 400) return null;
            if (res.status === 429 || res.status >= 500) {
                if (attempt < 2) {
                    await sleep(1500);
                    continue;
                }
                return null;
            }
            if (!res.ok) return null;
            return (await res.json()) as BrasilApiCnpjResponse;
        } catch {
            if (attempt < 2) {
                await sleep(1000);
                continue;
            }
            return null;
        }
    }
    return null;
}

export async function mineB2GLeads(options: MineLeadsOptions = {}): Promise<MineLeadsResult> {
    const now = options.now ?? new Date();
    const daysBack = Math.min(30, Math.max(1, options.daysBack ?? 5));
    const minValue = Math.max(0, options.minValue ?? 10_000);
    const maxValue = options.maxValue ?? 50_000_000;
    const limit = Math.min(200, Math.max(1, options.limit ?? 20));
    const maxPages = Math.min(30, Math.max(1, options.maxPages ?? 8));
    const enrichCnpj = options.enrichCnpj ?? true;

    const normalizedKeywords = (options.nicheKeywords ?? [])
        .map((k) => normalizeText(k))
        .filter(Boolean);
    const ufSet = new Set((options.uf ?? []).map((s) => s.trim().toUpperCase()).filter(Boolean));

    const dataInicial = formatDateYYYYMMDD(addDays(now, -daysBack));
    const dataFinal = formatDateYYYYMMDD(now);

    const allContracts: PncpRawContract[] = [];
    let pagesFetched = 0;

    for (let pagina = 1; pagina <= maxPages; pagina++) {
        const page = await fetchContractsPage({
            dataInicial,
            dataFinal,
            pagina,
            tamanhoPagina: 200,
        });
        pagesFetched += 1;
        if (page.data.length === 0) break;
        allContracts.push(...page.data);

        const interim = aggregateContractsBySupplier(allContracts, {
            normalizedKeywords,
            ufSet,
            minValue,
            maxValue,
        });
        if (interim.length >= limit * 2 || page.paginasRestantes <= 0 || pagina >= page.totalPaginas) {
            break;
        }
        await sleep(250);
    }

    const aggregates = aggregateContractsBySupplier(allContracts, {
        normalizedKeywords,
        ufSet,
        minValue,
        maxValue,
    });

    const selected = aggregates.slice(0, limit);
    const nicheLabel =
        options.nicheKeywords && options.nicheKeywords.length > 0
            ? options.nicheKeywords.slice(0, 3).join(' / ')
            : 'fornecimento público';

    const leads: MinedLead[] = [];

    for (const agg of selected) {
        let cnpjData: BrasilApiCnpjResponse | null = null;
        if (enrichCnpj) {
            cnpjData = await fetchBrasilApiCnpj(agg.cnpj);
            await sleep(450);
        }

        const partner = pickPrimaryPartner(cnpjData?.qsa);
        const telefone1 = cleanDisplayText(cnpjData?.ddd_telefone_1) || null;
        const telefone2 = cleanDisplayText(cnpjData?.ddd_telefone_2) || null;
        const whatsappDigits =
            normalizeBrazilianPhoneToWhatsapp(telefone1) ??
            normalizeBrazilianPhoneToWhatsapp(telefone2);

        const companyName = cleanDisplayText(cnpjData?.nome_fantasia) || cleanDisplayText(cnpjData?.razao_social) || agg.razaoSocial;
        const ufFinal = cleanDisplayText(cnpjData?.uf)?.toUpperCase() || agg.uf;

        const outreachMessage = buildLeadOutreachMessage({
            socioPrincipal: partner.nome,
            companyName,
            uf: ufFinal,
            nicheLabel,
            valorTotalContratosBRL: agg.valorTotalBRL,
            vigenciaFimMaisProxima: agg.vigenciaFimMaisProxima,
        });

        const whatsappOutreachUrl = whatsappDigits
            ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(outreachMessage)}`
            : null;

        leads.push({
            cnpj: agg.cnpj,
            razaoSocial: cleanDisplayText(cnpjData?.razao_social) || agg.razaoSocial,
            nomeFantasia: cleanDisplayText(cnpjData?.nome_fantasia) || null,
            porte: cleanDisplayText(cnpjData?.porte) || null,
            cnaeCodigo: cnpjData?.cnae_fiscal ? String(cnpjData.cnae_fiscal) : null,
            cnaeDescricao: cleanDisplayText(cnpjData?.cnae_fiscal_descricao) || null,
            municipio: cleanDisplayText(cnpjData?.municipio) || agg.municipio,
            uf: ufFinal,
            socioPrincipal: partner.nome,
            cargoSocio: partner.cargo,
            telefone: telefone1,
            telefoneSecundario: telefone2,
            email: cleanDisplayText(cnpjData?.email)?.toLowerCase() || null,
            capitalSocialBRL:
                typeof cnpjData?.capital_social === 'number' && Number.isFinite(cnpjData.capital_social)
                    ? cnpjData.capital_social
                    : null,
            contratosRecentesCount: agg.contratosCount,
            valorTotalContratosBRL: Number(agg.valorTotalBRL.toFixed(2)),
            ultimoOrgaoComprador: agg.ultimoOrgao,
            ultimoObjetoContrato: truncate(agg.ultimoObjeto, 220),
            vigenciaFimMaisProxima: agg.vigenciaFimMaisProxima,
            whatsappDigits,
            whatsappOutreachUrl,
            outreachMessage,
        });
    }

    return {
        leads,
        contractsScanned: allContracts.length,
        uniqueCnpjsMatched: aggregates.length,
        pagesFetched,
    };
}

function escapeCsvCell(value: string | number | null | undefined): string {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\n\r;]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

export function leadsToCsv(leads: MinedLead[]): string {
    const headers = [
        'cnpj',
        'razaoSocial',
        'nomeFantasia',
        'porte',
        'uf',
        'municipio',
        'cnaeDescricao',
        'socioPrincipal',
        'telefone',
        'email',
        'contratosRecentesCount',
        'valorTotalContratosBRL',
        'vigenciaFimMaisProxima',
        'ultimoOrgaoComprador',
        'ultimoObjetoContrato',
        'whatsappOutreachUrl',
    ];

    const rows = leads.map((l) =>
        [
            l.cnpj,
            l.razaoSocial,
            l.nomeFantasia,
            l.porte,
            l.uf,
            l.municipio,
            l.cnaeDescricao,
            l.socioPrincipal,
            l.telefone,
            l.email,
            l.contratosRecentesCount,
            l.valorTotalContratosBRL,
            l.vigenciaFimMaisProxima,
            l.ultimoOrgaoComprador,
            l.ultimoObjetoContrato,
            l.whatsappOutreachUrl,
        ]
            .map(escapeCsvCell)
            .join(','),
    );

    return `\uFEFF${headers.join(',')}\n${rows.join('\n')}\n`;
}

export async function saveLeadsArtifacts(
    leads: MinedLead[],
    slug: string,
    outDir = path.resolve(process.cwd(), 'out/leads'),
): Promise<{ jsonPath: string; csvPath: string }> {
    await mkdir(outDir, { recursive: true });
    const safeSlug = slug.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'b2g-leads';
    const jsonPath = path.join(outDir, `${safeSlug}.json`);
    const csvPath = path.join(outDir, `${safeSlug}.csv`);

    await writeFile(jsonPath, JSON.stringify(leads, null, 2), 'utf-8');
    await writeFile(csvPath, leadsToCsv(leads), 'utf-8');
    return { jsonPath, csvPath };
}
