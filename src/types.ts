export type ExtractionMode = 'propostas_abertas' | 'publicacoes_recentes';

export interface ActorInput {
    mode?: ExtractionMode;
    keywords?: string[];
    uf?: string[];
    modalidades?: Array<string | number>;
    daysBack?: number;
    minEstimatedValue?: number | null;
    maxEstimatedValue?: number | null;
    maxItems?: number;
}

export interface NormalizedInput {
    mode: ExtractionMode;
    keywords: string[];
    normalizedKeywords: string[];
    uf: string[];
    modalidades: string[];
    daysBack: number;
    minEstimatedValue: number | null;
    maxEstimatedValue: number | null;
    maxItems: number;
}

export interface PncpOrgaoEntidade {
    cnpj?: string | null;
    razaoSocial?: string | null;
    poderId?: string | null;
    esferaId?: string | null;
}

export interface PncpUnidadeOrgao {
    ufNome?: string | null;
    ufSigla?: string | null;
    municipioNome?: string | null;
    codigoIbge?: string | null;
    nomeUnidade?: string | null;
    codigoUnidade?: string | null;
}

export interface PncpRawTender {
    numeroControlePNCP?: string | null;
    sequencialCompra?: number | null;
    numeroCompra?: string | null;
    anoCompra?: number | null;
    processo?: string | null;
    situacaoCompraId?: number | null;
    situacaoCompraNome?: string | null;
    orgaoEntidade?: PncpOrgaoEntidade | null;
    unidadeOrgao?: PncpUnidadeOrgao | null;
    modalidadeId?: number | null;
    modalidadeNome?: string | null;
    modoDisputaNome?: string | null;
    objetoCompra?: string | null;
    informacaoComplementar?: string | null;
    dataAberturaProposta?: string | null;
    dataEncerramentoProposta?: string | null;
    dataPublicacaoPncp?: string | null;
    dataInclusao?: string | null;
    dataAtualizacao?: string | null;
    linkSistemaOrigem?: string | null;
    linkProcessoEletronico?: string | null;
    valorTotalEstimado?: number | null;
    valorTotalHomologado?: number | null;
    srp?: boolean | null;
}

export interface PncpPageResponse {
    data: PncpRawTender[];
    totalRegistros: number;
    totalPaginas: number;
    numeroPagina: number;
    paginasRestantes: number;
    empty: boolean;
}

export interface TenderRecord {
    numeroControlePNCP: string;
    objeto: string;
    orgaoNome: string;
    cnpjOrgao: string | null;
    uf: string | null;
    municipio: string | null;
    modalidade: string | null;
    situacao: string | null;
    valorTotalEstimadoBRL: number | null;
    dataPublicacao: string | null;
    dataEncerramentoProposta: string | null;
    linkSistemaOrigem: string | null;
    linkPortalPNCP: string | null;
    extractedAt: string;
    summaryText: string;
}
