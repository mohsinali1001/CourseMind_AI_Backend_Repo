import { describe, it, expect } from 'vitest';
import { api, BASE } from '../helpers/api.js';
import { env } from '../../src/config/env.js';

describe('Health and platform behaviour', () => {
    it('GET /health returns ok', async () => {
        const res = await api.get(`${BASE}/health`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.status).toBe('ok');
        expect(typeof res.body.data.uptime_seconds).toBe('number');
    });

    it('unknown routes return a JSON 404 with a request id', async () => {
        const res = await api.get(`${BASE}/does-not-exist`);

        expect(res.status).toBe(404);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('NOT_FOUND');
        expect(res.body.error.request_id).toBeTruthy();
    });

    it('echoes a provided X-Request-Id header', async () => {
        const res = await api.get(`${BASE}/health`).set('X-Request-Id', 'test-request-123');
        expect(res.headers['x-request-id']).toBe('test-request-123');
    });

    it('generates an X-Request-Id when none is sent', async () => {
        const res = await api.get(`${BASE}/health`);
        expect(res.headers['x-request-id']).toBeTruthy();
    });

    it('rejects malformed JSON with INVALID_JSON', async () => {
        const res = await api
            .post(`${BASE}/auth/login`)
            .set('Content-Type', 'application/json')
            .send('{"email": broken');

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_JSON');
    });

    it('sets security headers and hides the framework', async () => {
        const res = await api.get(`${BASE}/health`);

        expect(res.headers['x-powered-by']).toBeUndefined();
        expect(res.headers['x-content-type-options']).toBe('nosniff');
    });

    it('allows the configured frontend origin via CORS', async () => {
        const origin = env.clientUrls[0];
        const res = await api.get(`${BASE}/health`).set('Origin', origin);
        expect(res.headers['access-control-allow-origin']).toBe(origin);
    });

    it('does not grant CORS access to unknown origins', async () => {
        const res = await api.get(`${BASE}/health`).set('Origin', 'https://evil.example.org');
        expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
});