import assert from 'node:assert/strict';
import test from 'node:test';

import { extractPncpTenders } from '../extractor.js';

test('live PNCP integration: extracts at least 5 real open-proposal tenders (propostas_abertas)', { timeout: 60_000 }, async () => {
    const result = await extractPncpTenders({
        input: {
            mode: 'propostas_abertas',
            modalidades: ['6', '8'],
            daysBack: 3,
            maxItems: 5,
        },
        maxPagesPerSlice: 3,
    });

    assert.equal(result.records.length, 5, `Expected 5 tenders, got ${result.records.length}`);

    const ids = new Set<string>();
    for (const tender of result.records) {
        assert.ok(tender.numeroControlePNCP.length > 5, 'numeroControlePNCP must be populated');
        assert.equal(ids.has(tender.numeroControlePNCP), false, 'Duplicate numeroControlePNCP detected');
        ids.add(tender.numeroControlePNCP);

        assert.ok(tender.objeto.length > 0, 'objeto must be populated');
        assert.ok(tender.orgaoNome.length > 0, 'orgaoNome must be populated');
        assert.ok(tender.extractedAt.includes('T'), 'extractedAt must be ISO timestamp');
        assert.equal(tender.summaryText.split('\n').length, 2, 'summaryText must have exactly 2 lines');
        if (tender.linkPortalPNCP) {
            assert.match(tender.linkPortalPNCP, /^https:\/\/pncp\.gov\.br\/app\/editais\/\d+\/\d+\/\d+$/);
        }
    }
});

test('live PNCP integration: extracts at least 5 real recently published tenders (publicacoes_recentes)', { timeout: 60_000 }, async () => {
    const result = await extractPncpTenders({
        input: {
            mode: 'publicacoes_recentes',
            modalidades: ['6', '8'],
            daysBack: 5,
            maxItems: 5,
        },
        maxPagesPerSlice: 3,
    });

    assert.equal(result.records.length, 5, `Expected 5 tenders, got ${result.records.length}`);
    for (const tender of result.records) {
        assert.ok(tender.numeroControlePNCP.length > 5);
        assert.ok(tender.dataPublicacao, 'dataPublicacao should be populated for published tenders');
    }
});
