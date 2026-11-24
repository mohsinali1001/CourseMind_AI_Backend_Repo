import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { aiConfigured, mockAiService } from '../helpers/aiMock.js';

describe('Learning-pattern routes: authentication and validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'patterns-validation' });
    });

    it.each([
        ['post', '/ml/patterns/train'],
        ['get', '/ml/patterns/status'],
        ['get', `/courses/${randomUUID()}/ml/learning-patterns`],
    ])('%s %s requires authentication', async (method, path) => {
        const res = await api[method](`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects an invalid course id for learning patterns', async () => {
        const res = await api
            .get(`${BASE}/courses/not-a-uuid/ml/learning-patterns`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it.each([
        { force: 'yes' },
        { force: 1 },
        { unexpected: true },
    ])('rejects invalid patterns-training body: %j', async (body) => {
        const res = await api
            .post(`${BASE}/ml/patterns/train`)
            .set(authHeader(user.accessToken))
            .send(body);

        // A normal user is not allowed to train, but validation runs first.
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe.skipIf(!aiConfigured)('Learning-pattern routes: through the AI service', () => {
    let admin;
    let owner;
    let stranger;
    let course;
    let ai;
    let reply;

    const asAdmin = (method, path, body) => {
        const req = api[method](`${BASE}${path}`).set(authHeader(admin.accessToken));
        return body === undefined ? req : req.send(body);
    };

    const asOwner = (method, path, body) => {
        const req = api[method](`${BASE}/courses/${course.id}/ml/learning-patterns`)
            .set(authHeader(owner.accessToken));
        return body === undefined ? req : req.send(body);
    };

    beforeAll(async () => {
        admin = await createTestUser({ label: 'patterns-admin', role: 'admin' });
        owner = await createTestUser({ label: 'patterns-owner' });
        stranger = await createTestUser({ label: 'patterns-stranger' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(owner.accessToken))
            .send({ title: `Patterns ${runId}` });

        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService(() => reply);
    });

    afterAll(() => ai?.restore());

    beforeEach(() => {
        ai.reset();
        reply = { status: 200, body: { model_used: 'fallback', topics: [] } };
    });

    it('allows an administrator to train the global patterns model', async () => {
        reply = { status: 200, body: { version: 2, model_type: 'patterns' } };

        const res = await asAdmin('post', '/ml/patterns/train', { force: true });

        expect(res.status).toBe(201);
        expect(res.body.data.version).toBe(2);
        expect(ai.calls[0].url.pathname).toBe('/internal/ml/patterns/train');
        expect(ai.calls[0].body).toEqual({ force: true });
    });

    it('blocks a normal user from training the global patterns model', async () => {
        const res = await api
            .post(`${BASE}/ml/patterns/train`)
            .set(authHeader(owner.accessToken))
            .send({});

        expect(res.status).toBe(403);
        expect(ai.calls).toHaveLength(0);
    });

    it('returns global patterns model status', async () => {
        reply = { status: 200, body: { active: true, model_type: 'patterns' } };

        const res = await asAdmin('get', '/ml/patterns/status');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ active: true, model_type: 'patterns' });
        expect(ai.calls[0].url.pathname).toBe('/internal/ml/patterns/status');
    });

    it('returns the learning-pattern assignments for the course owner', async () => {
        reply = {
            status: 200,
            body: {
                model_used: 'patterns',
                topics: [
                    {
                        topic_id: randomUUID(),
                        pattern: 'weak_and_not_improving',
                        explanation: 'Accuracy is low and the recent trend is declining.',
                    },
                ],
            },
        };

        const res = await asOwner('get');

        expect(res.status).toBe(200);
        expect(res.body.data.model_used).toBe('patterns');
        expect(ai.calls[0].url.pathname).toBe(
            `/internal/courses/${course.id}/ml/learning-patterns`
        );
        expect(ai.calls[0].url.searchParams.get('user_id')).toBe(owner.id);
    });

    it('does not allow another user to read the course learning patterns', async () => {
        const res = await api
            .get(`${BASE}/courses/${course.id}/ml/learning-patterns`)
            .set(authHeader(stranger.accessToken));

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
        expect(ai.calls).toHaveLength(0);
    });

    it('passes insufficient-data responses through to the client', async () => {
        reply = { status: 422, body: { detail: 'Need at least 8 pooled assessed topics.' } };

        const res = await asAdmin('post', '/ml/patterns/train', {});

        expect(res.status).toBe(422);
    });

    it('reports AI-service unavailability', async () => {
        reply = { status: 503, body: {} };

        const res = await asAdmin('get', '/ml/patterns/status');

        expect(res.status).toBe(503);
    });
});
