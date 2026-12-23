import { mineB2GLeads, saveLeadsArtifacts } from './leadMiner.js';

function getArg(flag: string): string | undefined {
    const idx = process.argv.indexOf(flag);
    if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
    return process.argv[idx + 1];
}

function splitList(raw?: string): string[] {
    if (!raw) return [];
    return raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

async function run(): Promise<void> {
    const nicheKeywords = splitList(getArg('--niche'));
    const uf = splitList(getArg('--uf'));
    const daysBack = Number(getArg('--days') ?? 5);
    const minValue = Number(getArg('--minValue') ?? 20_000);
    const maxValue = Number(getArg('--maxValue') ?? 20_000_000);
    const limit = Number(getArg('--limit') ?? 15);
    const maxPages = Number(getArg('--maxPages') ?? 6);
    const slug = getArg('--slug') ?? (nicheKeywords[0] ? `leads-${nicheKeywords[0]}` : 'leads-geral');
    const enrichCnpj = !process.argv.includes('--no-enrich');

    console.log(`[LeadMiner] Buscando fornecedores PJ no PNCP (/v1/contratos)...`, {
        nicheKeywords,
        uf,
        daysBack,
        minValue,
        limit,
        enrichCnpj,
    });

    const result = await mineB2GLeads({
        nicheKeywords,
        uf,
        daysBack,
        minValue,
        maxValue,
        limit,
        maxPages,
        enrichCnpj,
    });

    const files = await saveLeadsArtifacts(result.leads, slug);
    const withPhone = result.leads.filter((l) => Boolean(l.whatsappOutreachUrl)).length;
    const withEmail = result.leads.filter((l) => Boolean(l.email)).length;

    console.log(JSON.stringify({
        contractsScanned: result.contractsScanned,
        pagesFetched: result.pagesFetched,
        uniqueCnpjsMatched: result.uniqueCnpjsMatched,
        leadsExported: result.leads.length,
        withWhatsappLink: withPhone,
        withEmail,
        files,
        top3: result.leads.slice(0, 3).map((l) => ({
            cnpj: l.cnpj,
            empresa: l.nomeFantasia || l.razaoSocial,
            uf: l.uf,
            socio: l.socioPrincipal,
            telefone: l.telefone,
            valorTotalContratosBRL: l.valorTotalContratosBRL,
            vigenciaFimMaisProxima: l.vigenciaFimMaisProxima,
        })),
    }, null, 2));
}

run().catch((err) => {
    console.error('[LeadMiner] Erro:', err instanceof Error ? err.message : err);
    process.exit(1);
});
