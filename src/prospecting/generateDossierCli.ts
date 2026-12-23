import { generatePersonalizedDossier, saveDossierArtifacts } from './dossierGenerator.js';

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
    const companyName = getArg('--company') ?? 'Empresa Parceira';
    const partnerName = getArg('--partner');
    const keywords = splitList(getArg('--niche') ?? 'informatica,software,computador');
    const nicheLabel = getArg('--label') ?? keywords.slice(0, 3).join(' / ');
    const uf = splitList(getArg('--uf'));
    const maxItems = Number(getArg('--maxItems') ?? 8);
    const minEstimatedValue = getArg('--minValue') ? Number(getArg('--minValue')) : undefined;
    const slug = getArg('--slug') ?? `dossie-${companyName}`;

    console.log('[Dossier] Extraindo oportunidades abertas ao vivo no PNCP...', {
        companyName,
        keywords,
        uf,
        maxItems,
    });

    const dossier = await generatePersonalizedDossier({
        companyName,
        partnerName,
        nicheLabel,
        keywords,
        uf,
        minEstimatedValue,
        maxItems,
    });

    const files = await saveDossierArtifacts(dossier, slug);

    console.log(JSON.stringify({
        companyName,
        metrics: dossier.metrics,
        files,
        emailSubject: dossier.emailSubject,
    }, null, 2));
}

run().catch((err) => {
    console.error('[Dossier] Erro:', err instanceof Error ? err.message : err);
    process.exit(1);
});
