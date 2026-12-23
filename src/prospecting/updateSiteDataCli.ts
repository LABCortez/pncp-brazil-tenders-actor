import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { extractPncpTenders } from '../extractor.js';
import type { TenderRecord } from '../types.js';

interface NicheSnapshot {
    id: string;
    label: string;
    keywords: string[];
    totalTenders: number;
    totalEstimatedValueBRL: number;
    samples: Array<{
        numeroControlePNCP: string;
        orgaoNome: string;
        uf: string | null;
        municipio: string | null;
        modalidade: string | null;
        objeto: string;
        valorTotalEstimadoBRL: number | null;
        dataEncerramentoProposta: string | null;
        linkPortalPNCP: string | null;
    }>;
}

const TARGET_NICHES: Array<{ id: string; label: string; keywords: string[] }> = [
    {
        id: 'ti',
        label: 'TI, Software e Informática',
        keywords: ['informatica', 'software', 'computador', 'notebook', 'servidor', 'sistema', 'nuvem'],
    },
    {
        id: 'saude',
        label: 'Saúde, Hospitalar e Medicamentos',
        keywords: ['hospitalar', 'medicamento', 'saude', 'laboratorio', 'odontologico', 'exame'],
    },
    {
        id: 'engenharia',
        label: 'Engenharia, Obras e Manutenção Predial',
        keywords: ['engenharia', 'manutencao', 'obra', 'eletrica', 'ar condicionado', 'reforma'],
    },
];

function toSample(t: TenderRecord) {
    return {
        numeroControlePNCP: t.numeroControlePNCP,
        orgaoNome: t.orgaoNome,
        uf: t.uf,
        municipio: t.municipio,
        modalidade: t.modalidade,
        objeto: t.objeto,
        valorTotalEstimadoBRL: t.valorTotalEstimadoBRL,
        dataEncerramentoProposta: t.dataEncerramentoProposta,
        linkPortalPNCP: t.linkPortalPNCP,
    };
}

async function run(): Promise<void> {
    const niches: NicheSnapshot[] = [];

    for (const niche of TARGET_NICHES) {
        const { records } = await extractPncpTenders({
            input: {
                mode: 'propostas_abertas',
                keywords: niche.keywords,
                modalidades: ['6', '8', '4'],
                daysBack: 5,
                maxItems: 8,
            },
            maxPagesPerSlice: 5,
        });

        const sorted = [...records].sort(
            (a, b) => (b.valorTotalEstimadoBRL ?? 0) - (a.valorTotalEstimadoBRL ?? 0),
        );
        const totalEstimatedValueBRL = Number(
            sorted.reduce((sum, r) => sum + (r.valorTotalEstimadoBRL ?? 0), 0).toFixed(2),
        );

        niches.push({
            id: niche.id,
            label: niche.label,
            keywords: niche.keywords,
            totalTenders: sorted.length,
            totalEstimatedValueBRL,
            samples: sorted.slice(0, 6).map(toSample),
        });
    }

    const payload = {
        updatedAt: new Date().toISOString(),
        source: 'API Oficial PNCP (pncp.gov.br)',
        niches,
    };

    const outDir = path.resolve(process.cwd(), 'docs-site/data');
    await mkdir(outDir, { recursive: true });
    const outPath = path.join(outDir, 'live-preview.json');
    await writeFile(outPath, JSON.stringify(payload, null, 2), 'utf-8');

    console.log(JSON.stringify({
        outPath,
        updatedAt: payload.updatedAt,
        summary: niches.map((n) => ({
            id: n.id,
            count: n.totalTenders,
            totalBRL: n.totalEstimatedValueBRL,
        })),
    }, null, 2));
}

run().catch((err) => {
    console.error('[UpdateSiteData] Erro:', err instanceof Error ? err.message : err);
    process.exit(1);
});
