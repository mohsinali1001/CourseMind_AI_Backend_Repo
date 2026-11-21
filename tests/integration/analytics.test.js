
import {
    describe,
    it,
    expect,
    beforeAll,
    afterAll,
    vi,
} from 'vitest';

import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser } from '../helpers/testUsers.js';

const createCourse = (token, body) =>
    api.post(`${BASE}/courses`).set(authHeader(token)).send(body);

describe('Analytics: authentication', () => {
    it.each([
        ['GET', `/courses/${randomUUID()}/priority`],
        ['GET', `/courses/${randomUUID()}/priority/weights`],
        ['GET', `/courses/${randomUUID()}/coverage`],
        ['GET', `/courses/${randomUUID()}/gaps`],
    ])('%s %s requires a token', async (method, path) => {
        const res = await api[method.toLowerCase()](`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
});

describe('Analytics: validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'analytics-validation' });
    });

    it('rejects an invalid course ID', async () => {
        const res = await api
            .get(`${BASE}/courses/not-a-uuid/priority`)
            .set(authHeader(user.accessToken));

        console.log('VALIDATION ERROR RESPONSE:', res.body);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects priority weights outside the allowed range', async () => {
        const res = await api
            .put(`${BASE}/courses/${randomUUID()}/priority/weights`)
            .set(authHeader(user.accessToken))
            .send({
                frequency: 1.5,
                marks: 0.25,
                syllabus_weight: 0.2,
                mastery: 0.15,
            });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects unknown priority weight fields', async () => {
        const res = await api
            .put(`${BASE}/courses/${randomUUID()}/priority/weights`)
            .set(authHeader(user.accessToken))
            .send({
                frequency: 0.4,
                marks: 0.25,
                syllabus_weight: 0.2,
                mastery: 0.15,
                extra: true,
            });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('Analytics: priority integration', () => {
    let user;
    let otherUser;
    let course;
    let fetchSpy;

    beforeAll(async () => {
        user = await createTestUser({ label: 'analytics-owner' });
        otherUser = await createTestUser({ label: 'analytics-other' });

        const created = await createCourse(user.accessToken, {
            title: 'Analytics Test Course',
        });

        expect(created.status).toBe(201);
        course = created.body.data;

        fetchSpy = vi.spyOn(globalThis, 'fetch');
    });

    afterAll(() => {
        vi.restoreAllMocks();
    });

    it('returns priority data from the AI service', async () => {
        const aiResponse = {
            items: [
                {
                    topic_id: randomUUID(),
                    topic_title: 'Arrays',
                    priority_score: 0.85,
                },
            ],
        };

        fetchSpy.mockResolvedValueOnce({
            ok: true,
            status: 200,
            text: async () => JSON.stringify(aiResponse),
        });

        const res = await api
            .get(`${BASE}/courses/${course.id}/priority`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toEqual(aiResponse);

        expect(fetchSpy).toHaveBeenCalledTimes(1);

        const [url, options] = fetchSpy.mock.calls[0];

        expect(String(url)).toContain(
            `/internal/courses/${course.id}/priority`
        );

        expect(options.headers['X-Internal-Key']).toBeTruthy();
    });

    it('does not allow another user to access course analytics', async () => {
        fetchSpy.mockClear();

        const res = await api
            .get(`${BASE}/courses/${course.id}/priority`)
            .set(authHeader(otherUser.accessToken));

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');

        expect(fetchSpy).not.toHaveBeenCalled();
    });
});
