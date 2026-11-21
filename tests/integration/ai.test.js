
import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser } from '../helpers/testUsers.js';

describe('AI routes: authentication', () => {
    const courseId = randomUUID();

    it.each([
        ['GET', `/courses/${courseId}/ai/topic-stats`],
        ['POST', `/courses/${courseId}/ai/practice/generate`],
        ['POST', `/courses/${courseId}/ai/practice/questions`],
        ['POST', `/courses/${courseId}/ai/practice/sessions`],
        ['POST', `/courses/${courseId}/ai/agents/dashboard`],
        ['POST', `/courses/${courseId}/ai/agents/study-plan/generate`],
        ['POST', `/courses/${courseId}/ai/quiz-duel/start`],
    ])('%s %s requires authentication', async (method, path) => {
        const res = await api[method.toLowerCase()](`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
});

describe('AI routes: request validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'ai-routes' });
    });

    const post = (path, body) =>
        api.post(`${BASE}${path}`)
            .set(authHeader(user.accessToken))
            .send(body);

    it('rejects an invalid course ID', async () => {
        const res = await post('/courses/invalid-id/ai/practice/generate', {
            topic_id: randomUUID(),
            document_id: randomUUID(),
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects missing required question-generation fields', async () => {
        const res = await post(
            `/courses/${randomUUID()}/ai/practice/generate`,
            {}
        );

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid idempotency key', async () => {
        const res = await post(
            `/courses/${randomUUID()}/ai/practice/generate`,
            {
                topic_id: randomUUID(),
                document_id: randomUUID(),
                idempotency_key: 'not-a-valid-uuid',
            }
        );

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an unsupported difficulty', async () => {
        const res = await post(
            `/courses/${randomUUID()}/ai/practice/generate`,
            {
                topic_id: randomUUID(),
                document_id: randomUUID(),
                difficulty: 'expert',
            }
        );

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects duplicate question IDs in a practice session', async () => {
        const questionId = randomUUID();

        const res = await post(
            `/courses/${randomUUID()}/ai/practice/sessions`,
            {
                question_ids: [questionId, questionId],
            }
        );

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an empty question list', async () => {
        const res = await post(
            `/courses/${randomUUID()}/ai/practice/sessions`,
            {
                question_ids: [],
            }
        );

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid practice question limit', async () => {
        const res = await post(
            `/courses/${randomUUID()}/ai/practice/questions`,
            {
                limit: 500,
            }
        );

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});
