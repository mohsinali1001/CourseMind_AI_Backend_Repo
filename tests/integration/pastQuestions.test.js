
import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser } from '../helpers/testUsers.js';

describe('Past questions: authentication', () => {
    it.each([
        ['GET', `/courses/${randomUUID()}/past-questions`],
        ['POST', `/courses/${randomUUID()}/past-questions`],
        ['PATCH', `/past-questions/${randomUUID()}`],
        ['DELETE', `/past-questions/${randomUUID()}`],
        ['POST', `/past-questions/${randomUUID()}/topics`],
        ['DELETE', `/past-questions/${randomUUID()}/topics/${randomUUID()}`],
    ])('%s %s requires authentication', async (method, path) => {
        const res = await api[method.toLowerCase()](`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
});

describe('Past questions: validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'past-questions' });
    });

    const createQuestion = (courseId, body) =>
        api.post(`${BASE}/courses/${courseId}/past-questions`)
            .set(authHeader(user.accessToken))
            .send(body);

    it('rejects an invalid course ID', async () => {
        const res = await createQuestion('invalid-id', {
            document_id: randomUUID(),
            question_text: 'Explain arrays.',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects a missing document ID', async () => {
        const res = await createQuestion(randomUUID(), {
            question_text: 'Explain arrays.',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects empty question text', async () => {
        const res = await createQuestion(randomUUID(), {
            document_id: randomUUID(),
            question_text: '   ',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an unsupported question type', async () => {
        const res = await createQuestion(randomUUID(), {
            document_id: randomUUID(),
            question_text: 'Explain arrays.',
            question_type: 'essay',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid paper year filter', async () => {
        const res = await api
            .get(`${BASE}/courses/${randomUUID()}/past-questions?paper_year=abc`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid review status filter', async () => {
        const res = await api
            .get(`${BASE}/courses/${randomUUID()}/past-questions?review_status=unknown`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid topic mapping ID', async () => {
        const res = await api
            .post(`${BASE}/past-questions/${randomUUID()}/topics`)
            .set(authHeader(user.accessToken))
            .send({
                topic_id: 'invalid-id',
            });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an empty question update', async () => {
        const res = await api
            .patch(`${BASE}/past-questions/${randomUUID()}`)
            .set(authHeader(user.accessToken))
            .send({});

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});
