import assert from 'node:assert/strict';
import test from 'node:test';

import { extractPncpTenders } from '../extractor.js';
import { PncpClient } from '../pncpClient.js';
import type { PncpPageResponse, PncpRawTender } from '../types.js';
import {
    buildPncpPortalUrl,
    formatDateYYYYMMDD,
    mapRawTenderToRecord,
    matchesFilters,
    normalizeInput,
    normalizeText,
} from '../utils.js';

const SAMPLE_RAW_TENDER: PncpRawTender = {
    numeroControlePNCP: '08358723000179-1-000065/2026',
    sequencialCompra: 65,
    anoCompra: 2026,
    situacaoCompraNome: 'Divulgada no PNCP',
    orgaoEntidade: {
        cnpj: '08358723000179',
        razaoSocial: 'MUNICÍPIO DE CAMPO REDONDO',
    },
    unidadeOrgao: {
        municipioNome: 'Campo Redondo',
        ufSigla: 'RN',
        nomeUnidade: 'Prefeitura Municipal',
    },
    modalidadeId: 6,
    modalidadeNome: 'Pregão - Eletrônico',
    objetoCompra: 'Locação   de   Veículo tipo trator para corte de terra e manutenção agrícola.',
    informacaoComplementar: 'Atendimento à Secretaria de Agricultura.',
    dataPublicacaoPncp: '2026-12-20T13:40:11',
    dataEncerramentoProposta: '2027-01-07T08:00:00',
    linkSistemaOrigem: '',
    linkProcessoEletronico: 'https://sistema.exemplo.gov.br/processo/65',
    valorTotalEstimado: 621205.2,
};

test('normalizeText removes accents, lowercases, and collapses whitespace', () => {
    assert.equal(
        normalizeText('  Aquisição   de   Equipamentos de INFORMÁTICA — Saúde Pública  '),
        'aquisicao de equipamentos de informatica — saude publica',
    );
    assert.equal(normalizeText(null), '');
    assert.equal(normalizeText(undefined), '');
});

test('normalizeInput applies safe defaults and clamps bounds', () => {
    const defaults = normalizeInput({});
    assert.equal(defaults.mode, 'propostas_abertas');
    assert.deepEqual(defaults.modalidades, ['6', '8', '4']);
    assert.deepEqual(defaults.uf, []);
    assert.equal(defaults.daysBack, 3);
    assert.equal(defaults.maxItems, 50);

    const clamped = normalizeInput({
        mode: 'publicacoes_recentes',
        uf: ['sp', 'RJ', 'INVALID', 'sp'],
        modalidades: ['6', 'invalid', '8'],
        daysBack: 999,
        maxItems: 5000,
        minEstimatedValue: -100,
    });
    assert.equal(clamped.mode, 'publicacoes_recentes');
    assert.deepEqual(clamped.uf, ['SP', 'RJ']);
    assert.deepEqual(clamped.modalidades, ['6', '8']);
    assert.equal(clamped.daysBack, 30);
    assert.equal(clamped.maxItems, 2000);
    assert.equal(clamped.minEstimatedValue, 0);
});

test('mapRawTenderToRecord maps fields cleanly and builds 2-line summaryText', () => {
    const record = mapRawTenderToRecord(SAMPLE_RAW_TENDER, '2026-12-23T19:00:00.000Z');
    assert.ok(record);
    assert.equal(record.numeroControlePNCP, '08358723000179-1-000065/2026');
    assert.equal(record.uf, 'RN');
    assert.equal(record.municipio, 'Campo Redondo');
    assert.equal(record.valorTotalEstimadoBRL, 621205.2);
    assert.equal(record.linkSistemaOrigem, 'https://sistema.exemplo.gov.br/processo/65');
    assert.equal(record.linkPortalPNCP, 'https://pncp.gov.br/app/editais/08358723000179/2026/65');
    assert.equal(buildPncpPortalUrl({}), null);

    const summaryLines = record.summaryText.split('\n');
    assert.equal(summaryLines.length, 2);
    assert.match(summaryLines[0], /Campo Redondo\/RN/);
    assert.match(summaryLines[1], /https:\/\/pncp\.gov\.br\/app\/editais\/08358723000179\/2026\/65/);
});

test('matchesFilters handles accent-insensitive keywords, UF, and BRL value ranges', () => {
    const record = mapRawTenderToRecord(SAMPLE_RAW_TENDER, '2026-12-23T19:00:00.000Z')!;

    assert.equal(
        matchesFilters(SAMPLE_RAW_TENDER, record, normalizeInput({ keywords: ['locacao', 'software'] })),
        true,
    );
    assert.equal(
        matchesFilters(SAMPLE_RAW_TENDER, record, normalizeInput({ keywords: ['VEICULO'] })),
        true,
    );
    assert.equal(
        matchesFilters(SAMPLE_RAW_TENDER, record, normalizeInput({ keywords: ['medicamentos'] })),
        false,
    );
    assert.equal(
        matchesFilters(SAMPLE_RAW_TENDER, record, normalizeInput({ uf: ['RN'], minEstimatedValue: 500000, maxEstimatedValue: 700000 })),
        true,
    );
    assert.equal(
        matchesFilters(SAMPLE_RAW_TENDER, record, normalizeInput({ uf: ['SP'] })),
        false,
    );
    assert.equal(
        matchesFilters(SAMPLE_RAW_TENDER, record, normalizeInput({ minEstimatedValue: 1000000 })),
        false,
    );
});

test('PncpClient clamps tamanhoPagina to [10, 50] and builds expected query strings', () => {
    const client = new PncpClient();
    const urlLow = client.buildUrl({
        mode: 'propostas_abertas',
        pagina: 1,
        tamanhoPagina: 3,
        codigoModalidadeContratacao: '6',
        dataFinal: '20270122',
    });
    assert.match(urlLow, /tamanhoPagina=10/);

    const urlHigh = client.buildUrl({
        mode: 'publicacoes_recentes',
        pagina: 2,
        tamanhoPagina: 500,
        codigoModalidadeContratacao: '8',
        uf: 'SP',
        dataInicial: '20261220',
        dataFinal: '20261223',
    });
    assert.match(urlHigh, /\/publicacao\?/);
    assert.match(urlHigh, /tamanhoPagina=50/);
    assert.match(urlHigh, /dataInicial=20261220/);
    assert.match(urlHigh, /uf=SP/);
});

test('extractPncpTenders strictly deduplicates by numeroControlePNCP across pages/modalities', async () => {
    class MockPncpClient extends PncpClient {
        override async fetchPage(): Promise<PncpPageResponse> {
            return {
                data: [
                    SAMPLE_RAW_TENDER,
                    { ...SAMPLE_RAW_TENDER },
                    {
                        ...SAMPLE_RAW_TENDER,
                        numeroControlePNCP: '08358723000179-1-000066/2026',
                        sequencialCompra: 66,
                        objetoCompra: 'Aquisição de computadores para escola municipal.',
                    },
                ],
                totalRegistros: 3,
                totalPaginas: 1,
                numeroPagina: 1,
                paginasRestantes: 0,
                empty: false,
            };
        }
    }

    const result = await extractPncpTenders({
        input: { modalidades: ['6', '8'], maxItems: 10 },
        client: new MockPncpClient(),
    });

    assert.equal(result.records.length, 2);
    assert.equal(result.stats.savedCount, 2);
    assert.ok(result.stats.duplicatesSkipped >= 3);
    assert.equal(formatDateYYYYMMDD(new Date('2026-12-23T15:00:00Z')), '20261223');
});
