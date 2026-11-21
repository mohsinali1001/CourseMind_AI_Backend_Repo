import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('../../src/config/supabase.js', () => ({
    supabaseAdmin: { rpc },
}));

import { aiUsageQuota } from '../../src/middleware/aiUsageQuota.js';
import { env } from '../../src/config/env.js';
import { TooManyRequestsError, DatabaseError } from '../../src/shared/errors/index.js';

const run = async (req = { user: { id: 'user-1' } }) => {
    const res = { setHeader: vi.fn() };
    const next = vi.fn();

    await aiUsageQuota(req, res, next);

    return { res, next };
};

describe('aiUsageQuota middleware', () => {
    beforeEach(() => rpc.mockReset());

    it('asks the database to consume one request with the configured limit', async () => {
        rpc.mockResolvedValue({ data: [{ allowed: true, requests_used: 1, daily_limit: env.ai.dailyLimit }], error: null });

        await run();

        expect(rpc).toHaveBeenCalledWith('consume_ai_usage', {
            p_user_id: 'user-1',
            p_daily_limit: env.ai.dailyLimit,
        });
    });

    it('lets the request through and reports the remaining requests', async () => {
        rpc.mockResolvedValue({ data: [{ allowed: true, requests_used: 4 }], error: null });

        const { res, next } = await run();

        expect(next).toHaveBeenCalledWith();
        expect(res.setHeader).toHaveBeenCalledWith('X-AI-Requests-Remaining', env.ai.dailyLimit - 4);
    });

    it('accepts a single-object RPC result as well as an array', async () => {
        rpc.mockResolvedValue({ data: { allowed: true, requests_used: 1 }, error: null });

        const { next } = await run();

        expect(next).toHaveBeenCalledWith();
    });

    it('never reports a negative remaining count', async () => {
        rpc.mockResolvedValue({ data: [{ allowed: true, requests_used: env.ai.dailyLimit + 5 }], error: null });

        const { res } = await run();

        expect(res.setHeader).toHaveBeenCalledWith('X-AI-Requests-Remaining', 0);
    });

    it('blocks with 429 when the database says the limit is reached', async () => {
        rpc.mockResolvedValue({ data: [{ allowed: false, requests_used: env.ai.dailyLimit }], error: null });

        const { res, next } = await run();

        const error = next.mock.calls[0][0];
        expect(error).toBeInstanceOf(TooManyRequestsError);
        expect(error.statusCode).toBe(429);
        expect(error.message).toMatch(/daily AI usage limit/i);
        expect(res.setHeader).not.toHaveBeenCalled();
    });

    it('blocks when the database returns nothing (fails closed)', async () => {
        rpc.mockResolvedValue({ data: [], error: null });

        const { next } = await run();

        expect(next.mock.calls[0][0]).toBeInstanceOf(TooManyRequestsError);
    });

    it('turns a database error into a DatabaseError and does not let the call through', async () => {
        rpc.mockResolvedValue({ data: null, error: { message: 'connection lost' } });

        const { next } = await run();

        expect(next).toHaveBeenCalledTimes(1);
        expect(next.mock.calls[0][0]).toBeInstanceOf(DatabaseError);
    });

    it('skips the check when there is no authenticated user', async () => {
        const { next } = await run({});

        expect(rpc).not.toHaveBeenCalled();
        expect(next).toHaveBeenCalledWith();
    });
});
