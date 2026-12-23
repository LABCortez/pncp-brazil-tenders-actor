import { Actor, log } from 'apify';

import { safeChargeTenderEvent } from './billing.js';
import { extractPncpTenders } from './extractor.js';
import type { ActorInput } from './types.js';

await Actor.init();

try {
    const rawInput = (await Actor.getInput<ActorInput>()) ?? {};

    const { stats } = await extractPncpTenders({
        input: rawInput,
        logger: {
            info: (msg, data) => log.info(msg, data),
            warning: (msg, data) => log.warning(msg, data),
        },
        onRecord: async (record) => {
            await Actor.pushData(record);
            const chargeOutcome = await safeChargeTenderEvent(1);
            if (chargeOutcome.limitReached) {
                log.info('Stopping extraction because user maxTotalChargeUsd limit was reached.');
                return false;
            }
            return true;
        },
    });

    log.info('PNCP extraction completed successfully', {
        mode: stats.mode,
        savedCount: stats.savedCount,
        rawScanned: stats.rawScanned,
        duplicatesSkipped: stats.duplicatesSkipped,
        filteredOut: stats.filteredOut,
        requestsMade: stats.requestsMade,
        sliceErrors: stats.sliceErrors,
        stoppedByChargeLimit: stats.stoppedByChargeLimit,
    });
} catch (error) {
    log.error('Fatal error during PNCP tender extraction', {
        error: error instanceof Error ? error.message : String(error),
    });
    throw error;
} finally {
    await Actor.exit();
}
