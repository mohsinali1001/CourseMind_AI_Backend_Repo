import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { aiConfigured, mockAiService } from '../helpers/aiMock.js';

describe('ML routes: authentication and validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'ml-validation' });
    });

    it.each([
        ['post', 'topic-classifier/train'],
        ['get', 'status'],
        ['post', 'classify-questions'],
    ])('%s /ml/%s requires a token', async (method, path) => {
        const res = await api[method](`${BASE}/courses/${randomUUID()}/ml/${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects an invalid course id', async () => {
        const res = await api.get(`${BASE}/courses/nope/ml/status`).set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it.each([
        ['topic-classifier/train', { force: 'yes' }],
        ['topic-classifier/train', { unknown: true }],
        ['classify-questions', { min_confidence: 2 }],
        ['classify-questions', { limit: 0 }],
        ['classify-questions', { question_ids: ['nope'] }],
        ['classify-questions', { save: 'true' }],
    ])('rejects a bad body for /ml/%s: %j', async (path, body) => {
        const res = await api
            .post(`${BASE}/courses/${randomUUID()}/ml/${path}`)
            .set(authHeader(user.accessToken))
            .send(body);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe.skipIf(!aiConfigured)('ML routes: through the AI service', () => {
    let owner;
    let stranger;
    let course;
    let ai;
    let reply;

    const asOwner = (method, path, body) => {
        const req = api[method](`${BASE}/courses/${course.id}/ml/${path}`).set(authHeader(owner.accessToken));
        return body === undefined ? req : req.send(body);
    };

    beforeAll(async () => {
        owner = await createTestUser({ label: 'ml-owner' });
        stranger = await createTestUser({ label: 'ml-stranger' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(owner.accessToken))
            .send({ title: `ML ${runId}` });

        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService(() => reply);
    });

    afterAll(() => ai?.restore());

    beforeEach(() => {
        ai.reset();
        reply = { status: 200, body: { ok: true } };
    });

    it('trains: 201 and forwards the options', async () => {
        reply = { status: 200, body: { version: 1, algorithm: 'logistic_regression' } };

        const res = await asOwner('post', 'topic-classifier/train', { include_ai_links: true });

        expect(res.status).toBe(201);
        expect(res.body.data.version).toBe(1);
        expect(ai.calls[0].url.pathname).toBe(`/internal/courses/${course.id}/ml/topic-classifier/train`);
        expect(ai.calls[0].body).toEqual({ user_id: owner.id, include_ai_links: true, force: false });
    });

    it('passes "not enough data" (422) through so the UI can explain it', async () => {
        reply = { status: 422, body: { detail: 'Not enough labelled data to train a topic classifier yet.' } };

        const res = await asOwner('post', 'topic-classifier/train', {});

        expect(res.status).toBe(422);
    });

    it('returns the model status', async () => {
        reply = { status: 200, body: { using_fallback: true, can_train: false } };

        const res = await asOwner('get', 'status');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ using_fallback: true, can_train: false });
        expect(ai.calls[0].url.searchParams.get('user_id')).toBe(owner.id);
    });

    it('classifies questions and forwards the options', async () => {
        reply = { status: 200, body: { model_used: 'topic_classifier', items: [] } };

        const res = await asOwner('post', 'classify-questions', { save: true, min_confidence: 0.7, limit: 5 });

        expect(res.status).toBe(200);
        expect(ai.calls[0].body).toMatchObject({ user_id: owner.id, save: true, min_confidence: 0.7, limit: 5 });
    });

    it('reports 503 when the AI service is down', async () => {
        reply = { status: 503, body: {} };

        expect((await asOwner('get', 'status')).status).toBe(503);
    });

    it('ML calls do not use the Gemini quota', async () => {
        const res = await asOwner('get', 'status');

        expect(res.headers['x-ai-requests-remaining']).toBeUndefined();
    });

    it.each([
        ['post', 'topic-classifier/train', {}],
        ['get', 'status', undefined],
        ['post', 'classify-questions', {}],
    ])('another user cannot use %s %s on my course', async (method, path, body) => {
        const req = api[method](`${BASE}/courses/${course.id}/ml/${path}`).set(authHeader(stranger.accessToken));
        const res = body === undefined ? await req : await req.send(body);

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
        expect(ai.calls).toHaveLength(0);
    });
});
