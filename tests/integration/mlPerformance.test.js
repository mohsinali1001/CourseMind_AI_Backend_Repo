import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { aiConfigured, mockAiService } from '../helpers/aiMock.js';

describe('Readiness route: authentication and validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'mlp-validation' });
    });

    it('requires a token', async () => {
        const res = await api.get(`${BASE}/courses/${randomUUID()}/ml/readiness`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects an invalid course id', async () => {
        const res = await api.get(`${BASE}/courses/nope/ml/readiness`).set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it.each([[{ difficulty: 'impossible' }], [{ difficulty: '' }], [{ other: 1 }]])(
        'rejects the query %j',
        async (query) => {
            const res = await api
                .get(`${BASE}/courses/${randomUUID()}/ml/readiness`)
                .query(query)
                .set(authHeader(user.accessToken));

            expect(res.status).toBe(400);
            expect(res.body.error.code).toBe('VALIDATION_ERROR');
        }
    );
});

describe('Pooled performance model: admin only', () => {
    let student;
    let admin;

    beforeAll(async () => {
        student = await createTestUser({ label: 'mlp-student' });
        admin = await createTestUser({ label: 'mlp-admin', role: 'admin' });
    });

    it.each([
        ['post', '/admin/ml/performance/train'],
        ['get', '/admin/ml/performance/status'],
    ])('%s %s requires a token', async (method, path) => {
        const res = await api[method](`${BASE}${path}`);

        expect(res.status).toBe(401);
    });

    it.each([
        ['post', '/admin/ml/performance/train'],
        ['get', '/admin/ml/performance/status'],
    ])('%s %s is forbidden for a normal student', async (method, path) => {
        const res = await api[method](`${BASE}${path}`).set(authHeader(student.accessToken)).send({});

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it.each([[{ force: 'yes' }], [{ unknown: true }]])('rejects the train body %j', async (body) => {
        const res = await api
            .post(`${BASE}/admin/ml/performance/train`)
            .set(authHeader(admin.accessToken))
            .send(body);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe.skipIf(!aiConfigured)('Performance routes: through the AI service', () => {
    let owner;
    let stranger;
    let admin;
    let course;
    let ai;
    let reply;

    const readiness = (token, query) =>
        api.get(`${BASE}/courses/${course.id}/ml/readiness`).query(query).set(authHeader(token));

    beforeAll(async () => {
        owner = await createTestUser({ label: 'mlp-owner' });
        stranger = await createTestUser({ label: 'mlp-stranger' });
        admin = await createTestUser({ label: 'mlp-admin2', role: 'admin' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(owner.accessToken))
            .send({ title: `Performance ${runId}` });

        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService(() => reply);
    });

    afterAll(() => ai?.restore());

    beforeEach(() => {
        ai.reset();
        reply = { status: 200, body: { ok: true } };
    });

    it('returns the student readiness and forwards user and difficulty', async () => {
        reply = { status: 200, body: { model_used: 'performance', topics: [] } };

        const res = await readiness(owner.accessToken, { difficulty: 'hard' });

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ model_used: 'performance', topics: [] });
        expect(ai.calls[0].url.pathname).toBe(`/internal/courses/${course.id}/ml/readiness`);
        expect(ai.calls[0].url.searchParams.get('user_id')).toBe(owner.id);
        expect(ai.calls[0].url.searchParams.get('difficulty')).toBe('hard');
    });

    it('defaults the difficulty to medium', async () => {
        await readiness(owner.accessToken);

        expect(ai.calls[0].url.searchParams.get('difficulty')).toBe('medium');
    });

    it('does not use the Gemini quota', async () => {
        const res = await readiness(owner.accessToken);

        expect(res.headers['x-ai-requests-remaining']).toBeUndefined();
    });

    it('reports 503 when the AI service is down', async () => {
        reply = { status: 503, body: {} };

        expect((await readiness(owner.accessToken)).status).toBe(503);
    });

    it("another user cannot read the readiness of my course", async () => {
        const res = await readiness(stranger.accessToken);

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
        expect(ai.calls).toHaveLength(0);
    });

    it('an admin trains the global model: 201, forwarded without any student id', async () => {
        reply = { status: 200, body: { version: 1, scope: 'global' } };

        const res = await api
            .post(`${BASE}/admin/ml/performance/train`)
            .set(authHeader(admin.accessToken))
            .send({ force: true });

        expect(res.status).toBe(201);
        expect(res.body.data.scope).toBe('global');
        expect(ai.calls[0].url.pathname).toBe('/internal/ml/performance/train');
        expect(ai.calls[0].body).toEqual({ force: true });
    });

    it('passes "not enough data" (422) through to the admin', async () => {
        reply = { status: 422, body: { detail: 'Not enough practice history to train a performance model yet.' } };

        const res = await api
            .post(`${BASE}/admin/ml/performance/train`)
            .set(authHeader(admin.accessToken))
            .send({});

        expect(res.status).toBe(422);
    });

    it('an admin reads the global model status', async () => {
        reply = { status: 200, body: { scope: 'global', can_train: false } };

        const res = await api.get(`${BASE}/admin/ml/performance/status`).set(authHeader(admin.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ scope: 'global', can_train: false });
        expect(ai.calls[0].url.pathname).toBe('/internal/ml/performance/status');
    });

    it('a student never reaches the AI service through the admin routes', async () => {
        await api.post(`${BASE}/admin/ml/performance/train`).set(authHeader(owner.accessToken)).send({});
        await api.get(`${BASE}/admin/ml/performance/status`).set(authHeader(owner.accessToken));

        expect(ai.calls).toHaveLength(0);
    });
});
