import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { aiConfigured, mockAiService } from '../helpers/aiMock.js';
import { setAiUsage, getAiUsage } from '../helpers/aiUsage.js';
import { env } from '../../src/config/env.js';

const LIMIT = env.ai.dailyLimit;

// These tests need AI_INTERNAL_KEY so the API will forward requests to the
// (mocked) AI service.
describe.skipIf(!aiConfigured)('AI usage quota (N-03)', () => {
    let user;
    let other;
    let course;
    let ai;

    const chat = (token, body = { question: 'What is a binary tree?' }) =>
        api
            .post(`${BASE}/courses/${course.id}/ai/chat`)
            .set(authHeader(token))
            .send(body);

    beforeAll(async () => {
        user = await createTestUser({ label: 'quota-user' });
        other = await createTestUser({ label: 'quota-other' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(user.accessToken))
            .send({ title: `Quota ${runId}` });

        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService(({ url }) => {
            if (url.pathname.endsWith('/topic-stats')) {
                return { status: 200, body: { course_has_frequency_data: false, topics: [] } };
            }
            return { status: 200, body: { answer: 'A tree stores nodes.', session_id: randomUUID() } };
        });
    });

    afterAll(() => ai?.restore());

    beforeEach(async () => {
        ai.reset();
        await setAiUsage(user.id, 0);
        await setAiUsage(other.id, 0);
    });

    // ------------------------------------------------------------------ counting
    it('uses one request per Gemini call and reports what is left', async () => {
        const res = await chat(user.accessToken);

        expect(res.status).toBe(200);
        expect(res.headers['x-ai-requests-remaining']).toBe(String(LIMIT - 1));
        expect(await getAiUsage(user.id)).toBe(1);

        const second = await chat(user.accessToken);
        expect(second.headers['x-ai-requests-remaining']).toBe(String(LIMIT - 2));
        expect(await getAiUsage(user.id)).toBe(2);
    });

    it('does not count read-only routes such as topic-stats', async () => {
        for (let i = 0; i < 3; i += 1) {
            const res = await api
                .get(`${BASE}/courses/${course.id}/ai/topic-stats`)
                .set(authHeader(user.accessToken));

            expect(res.status).toBe(200);
            expect(res.headers['x-ai-requests-remaining']).toBeUndefined();
        }

        expect(await getAiUsage(user.id)).toBe(0);
    });

    it('does not count requests that fail validation', async () => {
        const badChat = await chat(user.accessToken, { question: 'a' });
        const badGenerate = await api
            .post(`${BASE}/courses/${course.id}/ai/practice/generate`)
            .set(authHeader(user.accessToken))
            .send({ topic_id: 'nope' });
        const badFormats = await api
            .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
            .set(authHeader(user.accessToken))
            .send({ topic_id: randomUUID(), document_id: randomUUID(), question_type: 'essay' });

        expect(badChat.status).toBe(400);
        expect(badGenerate.status).toBe(400);
        expect(badFormats.status).toBe(400);
        expect(await getAiUsage(user.id)).toBe(0);
        expect(ai.calls).toHaveLength(0);
    });

    // ------------------------------------------------------------------ limit
    it('blocks the call after the daily limit with 429 and never reaches the AI service', async () => {
        await setAiUsage(user.id, LIMIT);

        const res = await chat(user.accessToken);

        expect(res.status).toBe(429);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
        expect(res.body.error.message).toMatch(/daily AI usage limit/i);
        expect(ai.calls).toHaveLength(0);
        expect(await getAiUsage(user.id)).toBe(LIMIT); // blocked calls are not counted
    });

    it('allows exactly the last request of the day, then blocks', async () => {
        await setAiUsage(user.id, LIMIT - 1);

        const last = await chat(user.accessToken);
        expect(last.status).toBe(200);
        expect(last.headers['x-ai-requests-remaining']).toBe('0');

        const next = await chat(user.accessToken);
        expect(next.status).toBe(429);
    });

    it.each([
        [
            'POST /practice/generate',
            (c) => ({
                method: 'post',
                path: `/courses/${c}/ai/practice/generate`,
                body: { topic_id: randomUUID(), document_id: randomUUID() },
            }),
        ],
        [
            'POST /practice/formats/generate',
            (c) => ({
                method: 'post',
                path: `/courses/${c}/ai/practice/formats/generate`,
                body: {
                    topic_id: randomUUID(),
                    document_id: randomUUID(),
                    question_type: 'true_false',
                },
            }),
        ],
        [
            'POST /documents/:id/retry',
            () => ({ method: 'post', path: `/documents/${randomUUID()}/retry` }),
        ],
        [
            'POST /documents/:id/extraction/retry',
            () => ({ method: 'post', path: `/documents/${randomUUID()}/extraction/retry` }),
        ],
    ])('%s is limited too', async (_name, build) => {
        await setAiUsage(user.id, LIMIT);

        const { method, path, body } = build(course.id);
        const res = await api[method](`${BASE}${path}`)
            .set(authHeader(user.accessToken))
            .send(body);

        expect(res.status).toBe(429);
        expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
        expect(ai.calls).toHaveLength(0);
    });

    it('keeps read-only routes working after the limit is reached', async () => {
        await setAiUsage(user.id, LIMIT);

        const res = await api
            .get(`${BASE}/courses/${course.id}/ai/topic-stats`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
    });

    // ------------------------------------------------------------------ per user
    it('is tracked per user', async () => {
        await setAiUsage(user.id, LIMIT);

        const blocked = await chat(user.accessToken);
        expect(blocked.status).toBe(429);

        // a different student has their own allowance
        const course2 = await api
            .post(`${BASE}/courses`)
            .set(authHeader(other.accessToken))
            .send({ title: `Quota other ${runId}` });

        const allowed = await api
            .post(`${BASE}/courses/${course2.body.data.id}/ai/chat`)
            .set(authHeader(other.accessToken))
            .send({ question: 'What is recursion?' });

        expect(allowed.status).toBe(200);
        expect(await getAiUsage(other.id)).toBe(1);
        expect(await getAiUsage(user.id)).toBe(LIMIT);
    });

    it('answers 401, not 429, when there is no token', async () => {
        const res = await api
            .post(`${BASE}/courses/${course.id}/ai/chat`)
            .send({ question: 'What is a tree?' });

        expect(res.status).toBe(401);
    });

    // ------------------------------------------------------------------ atomicity
    it.skipIf(LIMIT < 3)(
        'cannot be exceeded by simultaneous requests',
        async () => {
            await setAiUsage(user.id, LIMIT - 2);

            const results = await Promise.all(
                Array.from({ length: 6 }, () => chat(user.accessToken))
            );

            const ok = results.filter((r) => r.status === 200).length;
            const blocked = results.filter((r) => r.status === 429).length;

            expect(ok).toBe(2);
            expect(blocked).toBe(4);
            expect(await getAiUsage(user.id)).toBe(LIMIT);
            expect(ai.calls).toHaveLength(2);
        }
    );
});

describe('AI usage quota: configuration', () => {
    it('the daily limit comes from configuration', () => {
        expect(Number.isInteger(LIMIT)).toBe(true);
        expect(LIMIT).toBeGreaterThanOrEqual(1);

        if (process.env.DAILY_AI_LIMIT) {
            expect(LIMIT).toBe(Number(process.env.DAILY_AI_LIMIT));
        }
    });
});
