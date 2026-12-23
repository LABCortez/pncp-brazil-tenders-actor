import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
    type ClientProfile,
    runMultiClientDelivery,
} from '../delivery/clientRunner.js';
import {
    buildDossierCopies,
    computeDossierMetrics,
    DEFAULT_BRAND_CONFIG,
    renderDossierHtml,
} from '../prospecting/dossierGenerator.js';
import {
    aggregateContractsBySupplier,
    leadsToCsv,
    normalizeBrazilianPhoneToWhatsapp,
    pickPrimaryPartner,
    type PncpRawContract,
} from '../prospecting/leadMiner.js';
import type { TenderRecord } from '../types.js';

const MOCK_TENDERS: TenderRecord[] = [
    {
        numeroControlePNCP: '11111111000111-1-000001/2026',
        objeto: 'Aquisição de servidores e licença de software de gestão',
        orgaoNome: 'PREFEITURA DE CAMPINAS',
        cnpjOrgao: '11111111000111',
        uf: 'SP',
        municipio: 'Campinas',
        modalidade: 'Pregão - Eletrônico',
        situacao: 'Divulgada no PNCP',
        valorTotalEstimadoBRL: 450000,
        dataPublicacao: '2026-12-20T10:00:00',
        dataEncerramentoProposta: '2027-01-10T09:00:00',
        linkSistemaOrigem: null,
        linkPortalPNCP: 'https://pncp.gov.br/app/editais/11111111000111/2026/1',
        extractedAt: '2026-12-23T22:00:00.000Z',
        summaryText: '[Campinas/SP] Pregão - Eletrônico | PREFEITURA DE CAMPINAS | R$ 450.000,00\nAquisição de servidores e licença de software de gestão',
    },
    {
        numeroControlePNCP: '22222222000122-1-000002/2026',
        objeto: 'Fornecimento de notebooks para rede municipal',
        orgaoNome: 'MUNICIPIO DE BELO HORIZONTE',
        cnpjOrgao: '22222222000122',
        uf: 'MG',
        municipio: 'Belo Horizonte',
        modalidade: 'Pregão - Eletrônico',
        situacao: 'Divulgada no PNCP',
        valorTotalEstimadoBRL: 150000,
        dataPublicacao: '2026-12-21T10:00:00',
        dataEncerramentoProposta: '2027-01-05T14:00:00',
        linkSistemaOrigem: null,
        linkPortalPNCP: 'https://pncp.gov.br/app/editais/22222222000122/2026/2',
        extractedAt: '2026-12-23T22:00:00.000Z',
        summaryText: '[Belo Horizonte/MG] Pregão - Eletrônico | MUNICIPIO DE BELO HORIZONTE | R$ 150.000,00\nFornecimento de notebooks para rede municipal',
    },
];

test('aggregateContractsBySupplier filters PJ, aggregates values by CNPJ, and picks earliest expiration', () => {
    const raw: PncpRawContract[] = [
        {
            tipoPessoa: 'PF',
            niFornecedor: '12345678901',
            nomeRazaoSocialFornecedor: 'Pessoa Fisica',
            objetoContrato: 'Software de gestão',
            valorGlobal: 50000,
            unidadeOrgao: { ufSigla: 'SP', municipioNome: 'São Paulo' },
        },
        {
            tipoPessoa: 'PJ',
            niFornecedor: '12.345.678/0001-99',
            nomeRazaoSocialFornecedor: 'TECH BRASIL LTDA',
            objetoContrato: 'Fornecimento de equipamentos de informática',
            valorGlobal: 120000,
            dataVigenciaFim: '2027-03-15',
            unidadeOrgao: { ufSigla: 'SP', municipioNome: 'Campinas' },
        },
        {
            tipoPessoa: 'PJ',
            niFornecedor: '12345678000199',
            nomeRazaoSocialFornecedor: 'TECH BRASIL LTDA',
            objetoContrato: 'Licença de software em nuvem',
            valorGlobal: 80000,
            dataVigenciaFim: '2027-02-01',
            unidadeOrgao: { ufSigla: 'SP', municipioNome: 'Campinas' },
        },
    ];

    const result = aggregateContractsBySupplier(raw, {
        normalizedKeywords: ['informatica', 'software'],
        ufSet: new Set(['SP']),
        minValue: 50000,
        maxValue: 500000,
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].cnpj, '12345678000199');
    assert.equal(result[0].contratosCount, 2);
    assert.equal(result[0].valorTotalBRL, 200000);
    assert.equal(result[0].vigenciaFimMaisProxima, '2027-02-01');
});

test('phone normalization, primary partner selection, and CSV formatting work reliably', () => {
    assert.equal(normalizeBrazilianPhoneToWhatsapp('(11) 98765-4321'), '5511987654321');
    assert.equal(normalizeBrazilianPhoneToWhatsapp('551133334444'), '551133334444');
    assert.equal(normalizeBrazilianPhoneToWhatsapp('123'), null);

    const partner = pickPrimaryPartner([
        { nome_socio: 'MARIA SILVA', qualificacao_socio: 'Sócio com Capital' },
        { nome_socio: 'JOAO PEREIRA', qualificacao_socio: 'Sócio-Administrador' },
    ]);
    assert.equal(partner.nome, 'JOAO PEREIRA');

    const csv = leadsToCsv([]);
    assert.ok(csv.startsWith('\uFEFFcnpj,razaoSocial'));
});

test('dossier metrics, HTML escaping, and multi-channel copies render accurately', () => {
    const metrics = computeDossierMetrics(MOCK_TENDERS);
    assert.equal(metrics.totalTenders, 2);
    assert.equal(metrics.totalEstimatedValueBRL, 600000);
    assert.equal(metrics.highestTenderBRL, 450000);
    assert.deepEqual(metrics.statesRepresented, ['MG', 'SP']);
    assert.equal(metrics.earliestDeadline, '2027-01-05T14:00:00');

    const html = renderDossierHtml({
        companyName: 'Acme <TI> & Cia',
        nicheLabel: 'TI / Software',
        metrics,
        tenders: MOCK_TENDERS,
        brand: DEFAULT_BRAND_CONFIG,
        generatedAtIso: '2026-12-23T22:00:00.000Z',
    });
    assert.ok(html.includes('Acme &lt;TI&gt; &amp; Cia'));
    assert.ok(html.includes('https://pncp.gov.br/app/editais/11111111000111/2026/1'));

    const copies = buildDossierCopies({
        companyName: 'Acme TI',
        partnerName: 'Carlos',
        nicheLabel: 'TI / Software',
        metrics,
        tenders: MOCK_TENDERS,
        brand: DEFAULT_BRAND_CONFIG,
    });
    assert.match(copies.whatsappCopy, /Olá Carlos/);
    assert.match(copies.whatsappCopy, /Garantia/i);
    assert.match(copies.emailSubject, /Acme TI: 2 licitações/);
});

test('runMultiClientDelivery deduplicates per client across runs and generates WhatsApp queue HTML', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'pncp-clients-test-'));
    try {
        const statePath = path.join(tmpDir, 'state.json');
        const queueHtmlPath = path.join(tmpDir, 'queue.html');
        const clients: ClientProfile[] = [
            {
                id: 'c1',
                name: 'Cliente TI',
                plan: 'trial',
                status: 'trial',
                keywords: ['software'],
                uf: ['SP'],
                whatsapp: '11988887777',
            },
            {
                id: 'c2',
                name: 'Cliente Pausado',
                plan: 'monthly',
                status: 'paused',
                keywords: ['software'],
                uf: ['SP'],
            },
        ];

        const mockExtractor = async () => ({
            records: MOCK_TENDERS,
            stats: {
                mode: 'propostas_abertas' as const,
                requestsMade: 1,
                rawScanned: 2,
                duplicatesSkipped: 0,
                filteredOut: 0,
                savedCount: 2,
                stoppedByChargeLimit: false,
                sliceErrors: 0,
            },
            normalizedInput: {
                mode: 'propostas_abertas' as const,
                keywords: ['software'],
                normalizedKeywords: ['software'],
                uf: ['SP'],
                modalidades: ['6'],
                daysBack: 3,
                minEstimatedValue: null,
                maxEstimatedValue: null,
                maxItems: 10,
            },
        });

        const run1 = await runMultiClientDelivery({
            clients,
            statePath,
            queueHtmlPath,
            dryRun: true,
            extractorFn: mockExtractor,
        });
        assert.equal(run1.length, 1);
        assert.equal(run1[0].newTendersCount, 2);
        assert.ok(run1[0].whatsappUrl?.startsWith('https://wa.me/5511988887777?text='));

        const queueHtml = await readFile(queueHtmlPath, 'utf-8');
        assert.ok(queueHtml.includes('Cliente TI'));
        assert.ok(queueHtml.includes('https://wa.me/5511988887777'));

        const run2 = await runMultiClientDelivery({
            clients,
            statePath,
            queueHtmlPath,
            dryRun: true,
            extractorFn: mockExtractor,
        });
        assert.equal(run2[0].newTendersCount, 0, 'Second run must skip already-sent tenders');
    } finally {
        await rm(tmpDir, { recursive: true, force: true });
    }
});
