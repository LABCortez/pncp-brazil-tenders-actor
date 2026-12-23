import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { type ClientProfile, runMultiClientDelivery } from './clientRunner.js';

function getArg(flag: string): string | undefined {
    const idx = process.argv.indexOf(flag);
    if (idx === -1 || idx + 1 >= process.argv.length) return undefined;
    return process.argv[idx + 1];
}

async function run(): Promise<void> {
    const configPath = path.resolve(
        process.cwd(),
        getArg('--config') ?? 'clients.local.json',
    );
    const statePath = path.resolve(
        process.cwd(),
        getArg('--state') ?? 'state/sent-tenders.json',
    );
    const queueHtmlPath = path.resolve(
        process.cwd(),
        getArg('--queue') ?? 'out/daily-whatsapp-queue.html',
    );
    const dryRun = process.argv.includes('--dry-run');

    const raw = await readFile(configPath, 'utf-8');
    const clients = JSON.parse(raw) as ClientProfile[];

    const summaries = await runMultiClientDelivery({
        clients,
        statePath,
        queueHtmlPath,
        dryRun,
        persistState: true,
    });

    console.log(JSON.stringify({
        configPath,
        statePath,
        queueHtmlPath,
        dryRun,
        clientsProcessed: summaries.length,
        results: summaries.map((s) => ({
            clientId: s.clientId,
            clientName: s.clientName,
            matchedCount: s.matchedCount,
            newTendersCount: s.newTendersCount,
            totalEstimatedValueBRL: s.totalEstimatedValueBRL,
            telegramSent: s.telegramSent,
            emailSent: s.emailSent,
            hasWhatsappButton: Boolean(s.whatsappUrl),
        })),
    }, null, 2));
}

run().catch((err) => {
    console.error('[ClientRunner] Erro:', err instanceof Error ? err.message : err);
    process.exit(1);
});
