import { describe, it, expect, afterEach } from 'vitest';

import { api, BASE } from '../helpers/api.js';
import { aiConfigured, mockAiService } from '../helpers/aiMock.js';
import { env } from '../../src/config/env.js';

const healthyAi = {
    status: 'healthy',
    checks: {
        database: { status: 'healthy' },
        worker: { status: 'healthy' },
        gemini: { status: 'configured' },
    },
};

// The API must be able to reach the AI service for these checks, so they need
// AI_INTERNAL_KEY (the AI service itself is mocked).
describe.skipIf(!aiConfigured)('GET /health/full (N-05)', () => {
    let ai;

    afterEach(() => ai?.restore());

    it('reports healthy (200) when API, database, worker and AI provider are healthy', async () => {
        ai = mockAiService(() => ({ status: 200, body: healthyAi }));

        const res = await api.get(`${BASE}/health/full`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.status).toBe('healthy');
        expect(res.body.data.checks.api.status).toBe('healthy');
        expect(res.body.data.checks.database.status).toBe('healthy');
        expect(res.body.data.checks.ai_service.status).toBe('healthy');
        expect(res.body.data.checks.ai_service.checks.worker.status).toBe('healthy');
    });

    it('asks the AI service for its full health, using the internal key', async () => {
        ai = mockAiService(() => ({ status: 200, body: healthyAi }));

        await api.get(`${BASE}/health/full`);

        expect(ai.calls).toHaveLength(1);
        expect(ai.calls[0].url.pathname).toBe('/internal/health/full');
        expect(ai.calls[0].headers['X-Internal-Key']).toBe(env.ai.internalKey);
    });

    it('reports degraded (503) when the AI service says it is unhealthy', async () => {
        ai = mockAiService(() => ({
            status: 200,
            body: {
                status: 'unhealthy',
                checks: { worker: { status: 'unhealthy' } },
            },
        }));

        const res = await api.get(`${BASE}/health/full`);

        expect(res.status).toBe(503);
        expect(res.body.data.status).toBe('degraded');
        expect(res.body.data.checks.api.status).toBe('healthy');
        expect(res.body.data.checks.ai_service.status).toBe('unhealthy');
        expect(res.body.data.checks.ai_service.checks.worker.status).toBe('unhealthy');
    });

    it('reports degraded when the AI service is only partly healthy', async () => {
        ai = mockAiService(() => ({ status: 200, body: { status: 'degraded', checks: {} } }));

        const res = await api.get(`${BASE}/health/full`);

        expect(res.status).toBe(503);
        expect(res.body.data.status).toBe('degraded');
    });

    it('reports degraded when the AI service returns a server error', async () => {
        ai = mockAiService(() => ({ status: 500, body: { detail: 'boom' } }));

        const res = await api.get(`${BASE}/health/full`);

        expect(res.status).toBe(503);
        expect(res.body.data.checks.ai_service.status).toBe('unhealthy');
        expect(res.body.data.checks.api.status).toBe('healthy');
    });

    it('reports degraded when the AI service cannot be reached', async () => {
        ai = mockAiService(() => {
            throw new TypeError('fetch failed');
        });

        const res = await api.get(`${BASE}/health/full`);

        expect(res.status).toBe(503);
        expect(res.body.data.status).toBe('degraded');
        expect(res.body.data.checks.ai_service.status).toBe('unhealthy');
        expect(res.body.data.checks.api.status).toBe('healthy');
        expect(res.body.data.checks.database.status).toBe('healthy');
    });

    it('does not leak keys, URLs or error details', async () => {
        ai = mockAiService(() => ({ status: 500, body: { detail: 'secret-internal-detail' } }));

        const res = await api.get(`${BASE}/health/full`);
        const text = JSON.stringify(res.body);

        expect(text).not.toContain(env.ai.internalKey);
        expect(text).not.toContain(env.ai.serviceUrl);
        expect(text).not.toContain('secret-internal-detail');
        expect(text).not.toContain(process.env.SUPABASE_SERVICE_ROLE_KEY);
    });

    it('needs no login, so uptime monitors and load balancers can call it', async () => {
        ai = mockAiService(() => ({ status: 200, body: healthyAi }));

        const res = await api.get(`${BASE}/health/full`);

        expect(res.status).toBe(200);
    });
});

describe('GET /health (basic)', () => {
    it('stays a cheap check that does not call the AI service', async () => {
        const ai = mockAiService(() => ({ status: 200, body: {} }));

        const res = await api.get(`${BASE}/health`);
        ai.restore();

        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe('ok');
        expect(ai.calls).toHaveLength(0);
    });
});
