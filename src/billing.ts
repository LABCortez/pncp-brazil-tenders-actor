import { Actor, log } from 'apify';

export interface ChargeOutcome {
    charged: boolean;
    limitReached: boolean;
}

/**
 * Safely charges a Pay-Per-Event (PPE) event on Apify.
 * Never throws in local runs or when PPE is not configured on the environment.
 */
export async function safeChargeTenderEvent(count = 1): Promise<ChargeOutcome> {
    if (count <= 0) {
        return { charged: false, limitReached: false };
    }

    try {
        const actorAny = Actor as unknown as {
            charge?: (options: { eventName: string; count?: number }) => Promise<{
                eventChargeLimitReached?: boolean;
                chargedCount?: number;
            } | undefined>;
        };

        if (typeof actorAny.charge !== 'function') {
            return { charged: false, limitReached: false };
        }

        const result = await actorAny.charge({
            eventName: 'tender-extracted',
            count,
        });

        const limitReached = Boolean(result?.eventChargeLimitReached);
        const charged = (result?.chargedCount ?? 0) > 0;
        return { charged, limitReached };
    } catch (error) {
        log.debug('PPE charge skipped (local or non-PPE environment)', {
            reason: error instanceof Error ? error.message : String(error),
        });
        return { charged: false, limitReached: false };
    }
}
