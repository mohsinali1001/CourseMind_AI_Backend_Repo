import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { aiConfigured, mockAiService } from '../helpers/aiMock.js';

describe('Difficulty routes: authentication and validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'mld-validation' });
    });

    it.each([
        ['post', 'difficulty/train'],
        ['get', 'difficulty/status'],
        ['post', 'difficulty/predict'],
    ])('%s /ml/%s requires a token', async (method, path) => {
        const res = await api[method](`${BASE}/courses/${randomUUID()}/ml/${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it.each([
        ['difficulty/train', { force: 'yes' }],
        ['difficulty/train', { unknown: true }],
        ['difficulty/predict', { min_confidence: 2 }],
        ['difficulty/predict', { limit: 0 }],
        ['difficulty/predict', { question_ids: ['nope'] }],
        ['difficulty/predict', { save: 'true' }],
    ])('rejects a bad body for /ml/%s: %j', async (path, body) => {
        const res = await api
            .post(`${BASE}/courses/${randomUUID()}/ml/${path}`)
            .set(authHeader(user.accessToken))
            .send(body);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe.skipIf(!aiConfigured)('Difficulty routes: through the AI service', () => {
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
        owner = await createTestUser({ label: 'mld-owner' });
        stranger = await createTestUser({ label: 'mld-stranger' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(owner.accessToken))
            .send({ title: `Difficulty ${runId}` });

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
        reply = { status: 200, body: { version: 1, algorithm: 'random_forest' } };

        const res = await asOwner('post', 'difficulty/train', { force: true });

        expect(res.status).toBe(201);
        expect(ai.calls[0].url.pathname).toBe(`/internal/courses/${course.id}/ml/difficulty/train`);
        expect(ai.calls[0].body).toEqual({ user_id: owner.id, force: true });
    });

    it('passes "not enough data" (422) through so the UI can explain it', async () => {
        reply = { status: 422, body: { detail: 'Not enough practice questions to train a difficulty model yet.' } };

        expect((await asOwner('post', 'difficulty/train', {})).status).toBe(422);
    });

    it('returns the model status', async () => {
        reply = { status: 200, body: { using_fallback: true, can_train: false } };

        const res = await asOwner('get', 'difficulty/status');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ using_fallback: true, can_train: false });
        expect(ai.calls[0].url.searchParams.get('user_id')).toBe(owner.id);
    });

    it('predicts difficulty and forwards the options', async () => {
        reply = { status: 200, body: { model_used: 'difficulty', items: [] } };

        const res = await asOwner('post', 'difficulty/predict', { save: true, min_confidence: 0.7, limit: 5 });

        expect(res.status).toBe(200);
        expect(ai.calls[0].body).toMatchObject({ user_id: owner.id, save: true, min_confidence: 0.7, limit: 5 });
    });

    it('does not use the Gemini quota', async () => {
        const res = await asOwner('get', 'difficulty/status');

        expect(res.headers['x-ai-requests-remaining']).toBeUndefined();
    });

    it.each([
        ['post', 'difficulty/train', {}],
        ['get', 'difficulty/status', undefined],
        ['post', 'difficulty/predict', {}],
    ])('another user cannot use %s %s on my course', async (method, path, body) => {
        const req = api[method](`${BASE}/courses/${course.id}/ml/${path}`).set(authHeader(stranger.accessToken));
        const res = body === undefined ? await req : await req.send(body);

        expect(res.status).toBe(404);
        expect(ai.calls).toHaveLength(0);
    });
});
