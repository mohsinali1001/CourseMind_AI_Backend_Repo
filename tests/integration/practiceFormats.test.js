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

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('Practice formats: idempotency and proxy routes', () => {
    let user;
    let course;
    let ai;
    let reply;

    beforeAll(async () => {
        user = await createTestUser({ label: 'practice-formats' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(user.accessToken))
            .send({ title: 'Practice Formats Course' });

        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService((call) => reply(call));
    });

    afterAll(async () => {
        ai?.restore();
        await cleanupTestUsers();
    });

    beforeEach(() => {
        ai?.reset();
        reply = () => ({ status: 200, body: {} });
    });

    describe('POST /practice/formats/generate idempotency', () => {
        const makePayload = (overrides = {}) => ({
            topic_id: randomUUID(),
            document_id: randomUUID(),
            question_type: 'short_answer',
            number_of_questions: 3,
            difficulty: 'medium',
            ...overrides,
        });

        it('derives a 120s window key, echoes Idempotency-Key header, and replays stored response on retry', async () => {
            const payload = makePayload();
            const storedResponse = {
                topic_id: payload.topic_id,
                document_id: payload.document_id,
                question_type: 'short_answer',
                difficulty: 'medium',
                requested_count: 3,
                generated_count: 3,
                question_ids: [randomUUID(), randomUUID(), randomUUID()],
            };

            const seenByAi = new Map();
            reply = (call) => {
                const key = call.body.idempotency_key;
                if (seenByAi.has(key)) {
                    return { status: 200, body: seenByAi.get(key) };
                }
                seenByAi.set(key, storedResponse);
                return { status: 200, body: storedResponse };
            };

            const first = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
                .set(authHeader(user.accessToken))
                .send(payload);

            const retry = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
                .set(authHeader(user.accessToken))
                .send(payload);

            expect(first.status).toBe(201);
            expect(retry.status).toBe(201);

            const firstKey = first.headers['idempotency-key'];
            const retryKey = retry.headers['idempotency-key'];
            expect(firstKey).toMatch(UUID_RE);
            expect(retryKey).toBe(firstKey);
            expect(first.body.data).toEqual(storedResponse);
            expect(retry.body.data).toEqual(storedResponse);

            expect(ai.calls).toHaveLength(2);
            expect(ai.calls[0].body.idempotency_key).toBe(firstKey);
            expect(ai.calls[1].body.idempotency_key).toBe(firstKey);
        });

        it('forwards explicit body idempotency_key and falls back to Idempotency-Key header', async () => {
            const bodyKey = randomUUID();
            const headerKey = randomUUID();
            reply = () => ({ status: 200, body: { generated_count: 2 } });

            const withBody = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
                .set(authHeader(user.accessToken))
                .set('Idempotency-Key', headerKey)
                .send(makePayload({ idempotency_key: bodyKey }));

            expect(withBody.status).toBe(201);
            expect(withBody.headers['idempotency-key']).toBe(bodyKey);
            expect(ai.calls[0].body.idempotency_key).toBe(bodyKey);

            const withHeader = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
                .set(authHeader(user.accessToken))
                .set('Idempotency-Key', headerKey)
                .send(makePayload());

            expect(withHeader.status).toBe(201);
            expect(withHeader.headers['idempotency-key']).toBe(headerKey);
            expect(ai.calls[1].body.idempotency_key).toBe(headerKey);
        });

        it('returns 409 when the AI service rejects a simultaneous duplicate', async () => {
            const key = randomUUID();
            reply = () => ({
                status: 409,
                body: { detail: 'This question generation request is already processing' },
            });

            const res = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
                .set(authHeader(user.accessToken))
                .send(makePayload({ idempotency_key: key }));

            expect(res.status).toBe(409);
            expect(res.body.error.code).toBe('AI_SERVICE_409');
            expect(res.body.error.message).toContain('already processing');
        });

        it('rejects invalid idempotency_key in body and header before calling AI', async () => {
            const badBody = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
                .set(authHeader(user.accessToken))
                .send(makePayload({ idempotency_key: 'not-a-uuid' }));

            expect(badBody.status).toBe(400);
            expect(badBody.body.error.code).toBe('VALIDATION_ERROR');

            const badHeader = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/generate`)
                .set(authHeader(user.accessToken))
                .set('Idempotency-Key', 'not-a-uuid')
                .send(makePayload());

            expect(badHeader.status).toBe(400);
            expect(ai.calls).toHaveLength(0);
        });
    });

    describe('POST /practice/formats/sessions proxy', () => {
        it('forwards validated session payload to AI service and returns 201', async () => {
            const qId = randomUUID();
            const sessionId = randomUUID();
            const aiBody = {
                session_id: sessionId,
                total_questions: 1,
                questions: [{ id: qId, question_type: 'true_false' }],
            };
            reply = () => ({ status: 200, body: aiBody });

            const res = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/sessions`)
                .set(authHeader(user.accessToken))
                .send({ question_ids: [qId] });

            expect(res.status).toBe(201);
            expect(res.body.success).toBe(true);
            expect(res.body.data).toEqual(aiBody);

            expect(ai.calls).toHaveLength(1);
            expect(String(ai.calls[0].url)).toContain(
                `/internal/courses/${course.id}/practice/formats/sessions`
            );
            expect(ai.calls[0].body).toEqual({
                user_id: user.id,
                question_ids: [qId],
            });
        });

        it('passes through 4xx errors from the AI service', async () => {
            reply = () => ({
                status: 400,
                body: { detail: 'A selected question is unavailable' },
            });

            const res = await api
                .post(`${BASE}/courses/${course.id}/ai/practice/formats/sessions`)
                .set(authHeader(user.accessToken))
                .send({ question_ids: [randomUUID()] });

            expect(res.status).toBe(400);
            expect(res.body.error.code).toBe('AI_SERVICE_400');
            expect(res.body.error.message).toBe('A selected question is unavailable');
        });
    });

    describe('POST /practice/formats/sessions/:sessionId/attempts proxy', () => {
        it('forwards validated written attempt payload to AI service and returns 200', async () => {
            const sessionId = randomUUID();
            const questionId = randomUUID();
            const aiBody = {
                attempt_id: randomUUID(),
                question_type: 'short_answer',
                grading_status: 'pending_review',
                expected_answer: 'Model answer',
                answer_rubric: 'Rubric',
                max_marks: 4,
            };
            reply = () => ({ status: 200, body: aiBody });

            const res = await api
                .post(
                    `${BASE}/courses/${course.id}/ai/practice/formats/sessions/${sessionId}/attempts`
                )
                .set(authHeader(user.accessToken))
                .send({
                    question_id: questionId,
                    response_text: 'Student response',
                    response_time_seconds: 18,
                });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.data).toEqual(aiBody);

            expect(ai.calls).toHaveLength(1);
            expect(String(ai.calls[0].url)).toContain(
                `/internal/courses/${course.id}/practice/formats/sessions/${sessionId}/attempts`
            );
            expect(ai.calls[0].body).toEqual({
                user_id: user.id,
                question_id: questionId,
                response_text: 'Student response',
                response_time_seconds: 18,
            });
        });

        it('passes through 4xx errors from the AI service', async () => {
            const sessionId = randomUUID();
            const questionId = randomUUID();
            reply = () => ({
                status: 400,
                body: { detail: 'This question has already been answered' },
            });

            const res = await api
                .post(
                    `${BASE}/courses/${course.id}/ai/practice/formats/sessions/${sessionId}/attempts`
                )
                .set(authHeader(user.accessToken))
                .send({
                    question_id: questionId,
                    selected_option_id: randomUUID(),
                });

            expect(res.status).toBe(400);
            expect(res.body.error.code).toBe('AI_SERVICE_400');
            expect(res.body.error.message).toBe('This question has already been answered');
        });
    });
});
