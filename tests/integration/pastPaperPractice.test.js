import {
    describe,
    it,
    expect,
    beforeAll,
    afterAll,
    beforeEach,
} from 'vitest';

import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, cleanupTestUsers } from '../helpers/testUsers.js';
import { mockAiService } from '../helpers/aiMock.js';

describe('Past-paper practice: list questions', () => {
    let user;
    let course;
    let ai;
    let reply;

    beforeAll(async () => {
        user = await createTestUser({ label: 'past-paper-practice' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(user.accessToken))
            .send({ title: 'Past Paper Practice Course' });

        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService(() => reply);
    });

    afterAll(async () => {
        ai?.restore();
        await cleanupTestUsers();
    });

    beforeEach(() => {
        ai?.reset();
        reply = { status: 200, body: { questions: [], total: 0 } };
    });

    it('forwards validated query params (limit and optional topic_id) to the AI service', async () => {
        const topicId = randomUUID();
        const aiResponse = {
            questions: [
                {
                    id: randomUUID(),
                    question_text: 'Explain A* search.',
                },
            ],
            total: 1,
        };
        reply = { status: 200, body: aiResponse };

        const res = await api
            .get(`${BASE}/courses/${course.id}/ai/practice/past-paper/questions?limit=100&topic_id=${topicId}`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toEqual(aiResponse);

        expect(ai.calls).toHaveLength(1);
        const call = ai.calls[0];
        expect(call.method).toBe('POST');
        expect(String(call.url)).toContain(
            `/internal/courses/${course.id}/practice/past-paper/questions`
        );
        expect(call.body).toEqual({
            user_id: user.id,
            topic_id: topicId,
            limit: 100,
        });
    });

    it('defaults topic_id to null and limit to 20 when omitted', async () => {
        const res = await api
            .get(`${BASE}/courses/${course.id}/ai/practice/past-paper/questions`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(ai.calls).toHaveLength(1);
        expect(ai.calls[0].body).toEqual({
            user_id: user.id,
            topic_id: null,
            limit: 20,
        });
    });

    it('starts a past-paper practice session with validated body', async () => {
        const qId = randomUUID();
        const sessionId = randomUUID();
        reply = {
            status: 200,
            body: {
                session_id: sessionId,
                practice_type: 'past_paper',
                total_questions: 1,
                questions: [{ id: qId }],
            },
        };

        const res = await api
            .post(`${BASE}/courses/${course.id}/ai/practice/past-paper/sessions`)
            .set(authHeader(user.accessToken))
            .send({ question_ids: [qId] });

        expect(res.status).toBe(201);
        expect(res.body.data.session_id).toBe(sessionId);
        expect(ai.calls).toHaveLength(1);
        expect(ai.calls[0].body).toEqual({
            user_id: user.id,
            topic_id: null,
            question_ids: [qId],
        });
    });

    it('submits a written past-paper answer with validated body and params', async () => {
        const qId = randomUUID();
        const sessionId = randomUUID();
        const attemptId = randomUUID();
        reply = {
            status: 200,
            body: {
                attempt_id: attemptId,
                saved: true,
            },
        };

        const res = await api
            .post(`${BASE}/courses/${course.id}/ai/practice/past-paper/sessions/${sessionId}/attempts`)
            .set(authHeader(user.accessToken))
            .send({
                question_id: qId,
                response_text: 'A* uses f(n) = g(n) + h(n).',
                response_time_seconds: 12,
            });

        expect(res.status).toBe(201);
        expect(res.body.data.attempt_id).toBe(attemptId);
        expect(ai.calls).toHaveLength(1);
        expect(ai.calls[0].body).toEqual({
            user_id: user.id,
            question_id: qId,
            response_text: 'A* uses f(n) = g(n) + h(n).',
            response_time_seconds: 12,
        });
    });
});
