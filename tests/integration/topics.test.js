
import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser } from '../helpers/testUsers.js';

describe('Topics: authentication', () => {
    it.each([
        ['GET', `/courses/${randomUUID()}/topics`],
        ['POST', `/courses/${randomUUID()}/topics`],
        ['PATCH', `/topics/${randomUUID()}`],
        ['DELETE', `/topics/${randomUUID()}`],
        ['GET', `/courses/${randomUUID()}/prerequisites`],
        ['POST', `/courses/${randomUUID()}/prerequisites`],
        ['DELETE', `/prerequisites/${randomUUID()}`],
    ])('%s %s requires authentication', async (method, path) => {
        const res = await api[method.toLowerCase()](`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
});

describe('Topics: validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'topics' });
    });

    const createTopic = (courseId, body) =>
        api.post(`${BASE}/courses/${courseId}/topics`)
            .set(authHeader(user.accessToken))
            .send(body);

    it('rejects an invalid course ID', async () => {
        const res = await createTopic('invalid-id', {
            title: 'Arrays',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects a topic without a title', async () => {
        const res = await createTopic(randomUUID(), {
            description: 'Array fundamentals',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(
            res.body.error.details.some(item => item.field === 'title')
        ).toBe(true);
    });

    it('rejects an empty topic title', async () => {
        const res = await createTopic(randomUUID(), {
            title: '   ',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid parent topic ID', async () => {
        const res = await createTopic(randomUUID(), {
            title: 'Child Topic',
            parent_topic_id: 'invalid-id',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an empty topic update', async () => {
        const res = await api
            .patch(`${BASE}/topics/${randomUUID()}`)
            .set(authHeader(user.accessToken))
            .send({});

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects a topic as its own prerequisite', async () => {
        const topicId = randomUUID();

        const res = await api
            .post(`${BASE}/courses/${randomUUID()}/prerequisites`)
            .set(authHeader(user.accessToken))
            .send({
                topic_id: topicId,
                prerequisite_topic_id: topicId,
            });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects invalid prerequisite UUIDs', async () => {
        const res = await api
            .post(`${BASE}/courses/${randomUUID()}/prerequisites`)
            .set(authHeader(user.accessToken))
            .send({
                topic_id: 'invalid',
                prerequisite_topic_id: randomUUID(),
            });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});
