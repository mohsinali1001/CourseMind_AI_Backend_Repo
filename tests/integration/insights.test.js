import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { aiConfigured, mockAiService } from '../helpers/aiMock.js';

const TOPIC = randomUUID();

describe('K-03 / S-01: authentication and validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'insights-validation' });
    });

    it.each([
        `/courses/${randomUUID()}/paper-insights`,
        `/courses/${randomUUID()}/knowledge-map`,
        `/courses/${randomUUID()}/knowledge-map/topics/${TOPIC}`,
    ])('GET %s requires a token', async (path) => {
        const res = await api.get(`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it.each(['paper-insights', 'knowledge-map'])('rejects an invalid course id on /%s', async (path) => {
        const res = await api.get(`${BASE}/courses/nope/${path}`).set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid topic id and bad limits on the topic detail', async () => {
        const course = randomUUID();
        const get = (path, query) =>
            api.get(`${BASE}/courses/${course}/knowledge-map/${path}`).query(query).set(authHeader(user.accessToken));

        expect((await get('topics/nope', {})).status).toBe(400);
        expect((await get(`topics/${TOPIC}`, { limit: 0 })).status).toBe(400);
        expect((await get(`topics/${TOPIC}`, { limit: 101 })).status).toBe(400);
        expect((await get(`topics/${TOPIC}`, { extra: 1 })).status).toBe(400);
    });
});

describe.skipIf(!aiConfigured)('K-03 / S-01: through the AI service', () => {
    let owner;
    let stranger;
    let course;
    let ai;
    let reply;

    const asOwner = (path, query) =>
        api.get(`${BASE}/courses/${course.id}/${path}`).query(query).set(authHeader(owner.accessToken));

    beforeAll(async () => {
        owner = await createTestUser({ label: 'insights-owner' });
        stranger = await createTestUser({ label: 'insights-stranger' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(owner.accessToken))
            .send({ title: `Insights ${runId}` });

        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService(() => reply);
    });

    afterAll(() => ai?.restore());

    beforeEach(() => {
        ai.reset();
        reply = { status: 200, body: { reliable: true, topics: [] } };
    });

    it('returns paper insights from the AI service for the owner', async () => {
        const res = await asOwner('paper-insights');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ reliable: true, topics: [] });
        expect(ai.calls[0].url.pathname).toBe(`/internal/courses/${course.id}/paper-insights`);
        expect(ai.calls[0].url.searchParams.get('user_id')).toBe(owner.id);
    });

    it('returns the knowledge map', async () => {
        const res = await asOwner('knowledge-map');

        expect(res.status).toBe(200);
        expect(ai.calls[0].url.pathname).toBe(`/internal/courses/${course.id}/knowledge-map`);
    });

    it('returns one topic and passes the limit on', async () => {
        const res = await asOwner(`knowledge-map/topics/${TOPIC}`, { limit: 5 });

        expect(res.status).toBe(200);
        expect(ai.calls[0].url.pathname).toBe(`/internal/courses/${course.id}/knowledge-map/topics/${TOPIC}`);
        expect(ai.calls[0].url.searchParams.get('limit')).toBe('5');
    });

    it('defaults the topic limit to 20', async () => {
        await asOwner(`knowledge-map/topics/${TOPIC}`);

        expect(ai.calls[0].url.searchParams.get('limit')).toBe('20');
    });

    it('passes an unknown-topic answer from the AI service through as a 400', async () => {
        reply = { status: 400, body: { detail: 'Topic not found in this course.' } };

        const res = await asOwner(`knowledge-map/topics/${TOPIC}`);

        expect(res.status).toBe(400);
    });

    it('reports 503 when the AI service is down', async () => {
        reply = { status: 503, body: {} };

        const res = await asOwner('paper-insights');

        expect(res.status).toBe(503);
    });

    it.each(['paper-insights', 'knowledge-map', `knowledge-map/topics/${TOPIC}`])(
        'another user cannot read /%s of my course',
        async (path) => {
            const res = await api
                .get(`${BASE}/courses/${course.id}/${path}`)
                .set(authHeader(stranger.accessToken));

            expect(res.status).toBe(404);
            expect(res.body.error.code).toBe('NOT_FOUND');
            expect(ai.calls).toHaveLength(0);
        }
    );
});
