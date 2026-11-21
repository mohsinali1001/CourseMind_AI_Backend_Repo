import { describe, it, expect, vi, beforeEach } from 'vitest';

const { select, aiGet } = vi.hoisted(() => ({ select: vi.fn(), aiGet: vi.fn() }));

vi.mock('../../src/config/supabase.js', () => ({
    supabaseAdmin: {
        from: () => ({ select: () => ({ limit: select }) }),
    },
}));
vi.mock('../../src/modules/ai/ai.client.js', () => ({
    aiClient: { get: aiGet },
}));

import { healthController } from '../../src/modules/admin/health.controller.js';

const call = async () => {
    const res = {
        statusCode: undefined,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };

    await healthController.full({}, res);
    return res;
};

const dbUp = () => select.mockResolvedValue({ data: [], error: null });
const dbDown = () => select.mockResolvedValue({ data: null, error: { message: 'down' } });

describe('healthController.full', () => {
    beforeEach(() => {
        select.mockReset();
        aiGet.mockReset();
    });

    it('is healthy (200) only when API, database and AI service are all healthy', async () => {
        dbUp();
        aiGet.mockResolvedValue({ status: 'healthy', checks: { worker: { status: 'healthy' } } });

        const res = await call();

        expect(res.statusCode).toBe(200);
        expect(res.body.data.status).toBe('healthy');
        expect(res.body.data.checks.ai_service.checks.worker.status).toBe('healthy');
        expect(aiGet).toHaveBeenCalledWith('/internal/health/full');
    });

    it('is degraded (503) when the database is down', async () => {
        dbDown();
        aiGet.mockResolvedValue({ status: 'healthy' });

        const res = await call();

        expect(res.statusCode).toBe(503);
        expect(res.body.data.status).toBe('degraded');
        expect(res.body.data.checks.database.status).toBe('unhealthy');
        expect(res.body.data.checks.ai_service.status).toBe('healthy');
    });

    it('is degraded when the database query throws', async () => {
        select.mockRejectedValue(new Error('network'));
        aiGet.mockResolvedValue({ status: 'healthy' });

        const res = await call();

        expect(res.statusCode).toBe(503);
        expect(res.body.data.checks.database.status).toBe('unhealthy');
    });

    it.each(['unhealthy', 'degraded', 'unknown'])(
        'is degraded when the AI service reports %s',
        async (status) => {
            dbUp();
            aiGet.mockResolvedValue({ status, checks: {} });

            const res = await call();

            expect(res.statusCode).toBe(503);
            expect(res.body.data.checks.ai_service.status).toBe(status);
        }
    );

    it('is degraded when the AI service cannot be reached', async () => {
        dbUp();
        aiGet.mockRejectedValue(new Error('ECONNREFUSED'));

        const res = await call();

        expect(res.statusCode).toBe(503);
        expect(res.body.data.checks.ai_service).toEqual({ status: 'unhealthy' });
        expect(res.body.data.checks.api.status).toBe('healthy');
    });

    it('reports both failures at once', async () => {
        dbDown();
        aiGet.mockRejectedValue(new Error('down'));

        const res = await call();

        expect(res.statusCode).toBe(503);
        expect(res.body.data.checks.database.status).toBe('unhealthy');
        expect(res.body.data.checks.ai_service.status).toBe('unhealthy');
    });

    it('does not include error messages in the response', async () => {
        select.mockRejectedValue(new Error('password=hunter2'));
        aiGet.mockRejectedValue(new Error('http://internal-host:8000 refused'));

        const res = await call();
        const text = JSON.stringify(res.body);

        expect(text).not.toContain('hunter2');
        expect(text).not.toContain('internal-host');
    });
});
