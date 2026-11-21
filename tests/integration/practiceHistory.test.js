import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { supabaseAdmin } from '../../src/config/supabase.js';

const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();

async function insert(table, row) {
    const { data, error } = await supabaseAdmin
        .from(table)
        .insert(row)
        .select('*')
        .single();

    if (error) throw new Error(`seed ${table}: ${error.message}`);
    return data;
}

const createCourse = async (token, title) => {
    const res = await api
        .post(`${BASE}/courses`)
        .set(authHeader(token))
        .send({ title });

    expect(res.status).toBe(201);
    return res.body.data;
};

/** One question with four options; option 1 is the correct one. */
async function seedQuestion({ userId, courseId, topicId, text }) {
    const question = await insert('generated_questions', {
        user_id: userId,
        course_id: courseId,
        topic_id: topicId,
        question_text: text,
        explanation: `Because ${text}`,
        difficulty: 'medium',
    });

    const options = [];
    for (let order = 1; order <= 4; order += 1) {
        options.push(
            await insert('question_options', {
                question_id: question.id,
                option_text: `${text} option ${order}`,
                option_order: order,
                is_correct: order === 1,
            })
        );
    }

    return { question, options };
}

describe('Practice history: authentication and validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'history-validation' });
    });

    it.each(['attempts', 'incorrect'])('GET /practice/%s requires a token', async (path) => {
        const res = await api.get(`${BASE}/courses/${randomUUID()}/practice/${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it.each(['attempts', 'incorrect'])('GET /practice/%s rejects an invalid course id', async (path) => {
        const res = await api
            .get(`${BASE}/courses/not-a-uuid/practice/${path}`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it.each([
        [{ page: 0 }],
        [{ limit: 0 }],
        [{ limit: 101 }],
        [{ page: 'x' }],
        [{ unknown: 1 }],
    ])('rejects bad query %j', async (query) => {
        const res = await api
            .get(`${BASE}/courses/${randomUUID()}/practice/attempts`)
            .query(query)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 for a course that does not exist', async () => {
        const res = await api
            .get(`${BASE}/courses/${randomUUID()}/practice/attempts`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
    });
});

describe('Practice history: attempts and incorrect questions', () => {
    let owner;
    let stranger;
    let course;
    let secondCourse;
    let topic;
    let q1; // answered correctly (older)
    let q2; // answered wrongly (newer)

    beforeAll(async () => {
        owner = await createTestUser({ label: 'history-owner' });
        stranger = await createTestUser({ label: 'history-stranger' });

        course = await createCourse(owner.accessToken, `History ${runId}`);
        secondCourse = await createCourse(owner.accessToken, `Empty ${runId}`);

        topic = await insert('syllabus_topics', {
            user_id: owner.id,
            course_id: course.id,
            title: `Trees ${runId}`,
        });

        q1 = await seedQuestion({
            userId: owner.id,
            courseId: course.id,
            topicId: topic.id,
            text: `Q1 ${runId}`,
        });
        q2 = await seedQuestion({
            userId: owner.id,
            courseId: course.id,
            topicId: topic.id,
            text: `Q2 ${runId}`,
        });

        const session = await insert('practice_sessions', {
            user_id: owner.id,
            course_id: course.id,
            topic_id: topic.id,
            status: 'completed',
            total_questions: 2,
            correct_answers: 1,
            accuracy_percentage: 50,
            started_at: minutesAgo(20),
            completed_at: minutesAgo(5),
        });

        await insert('practice_attempts', {
            session_id: session.id,
            user_id: owner.id,
            question_id: q1.question.id,
            selected_option_id: q1.options[0].id, // correct option
            is_correct: true,
            response_time_seconds: 12,
            answered_at: minutesAgo(15),
        });

        await insert('practice_attempts', {
            session_id: session.id,
            user_id: owner.id,
            question_id: q2.question.id,
            selected_option_id: q2.options[1].id, // wrong option
            is_correct: false,
            response_time_seconds: 31,
            answered_at: minutesAgo(10),
        });
    });

    it('lists every attempt, newest first, with question, topic and answers', async () => {
        const res = await api
            .get(`${BASE}/courses/${course.id}/practice/attempts`)
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const { records, meta } = res.body.data;

        expect(records.map((r) => r.question.id)).toEqual([
            q2.question.id,
            q1.question.id,
        ]);

        expect(records[0]).toEqual(
            expect.objectContaining({
                question: expect.objectContaining({
                    id: q2.question.id,
                    question_text: `Q2 ${runId}`,
                    difficulty: 'medium',
                }),
                topic: { id: topic.id, title: `Trees ${runId}` },
                response_time_seconds: 31,
                session: expect.objectContaining({ status: 'completed' }),
            })
        );

        expect(records[0].answer.is_correct).toBe(false);
        expect(records[0].answer.selected_option.option_text).toBe(`Q2 ${runId} option 2`);
        expect(records[0].answer.correct_option.option_text).toBe(`Q2 ${runId} option 1`);

        expect(records[1].answer.is_correct).toBe(true);
        expect(records[1].answer.selected_option.id).toBe(
            records[1].answer.correct_option.id
        );

        expect(meta).toEqual({ page: 1, limit: 20, total: 2, total_pages: 1 });
    });

    it('lists only wrongly answered questions in /incorrect', async () => {
        const res = await api
            .get(`${BASE}/courses/${course.id}/practice/incorrect`)
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(200);

        const { records, meta } = res.body.data;

        expect(records).toHaveLength(1);
        expect(records[0].question.id).toBe(q2.question.id);
        expect(records[0].answer.is_correct).toBe(false);
        expect(records[0].question.explanation).toBe(`Because Q2 ${runId}`);
        expect(meta.total).toBe(1);
    });

    it('paginates attempts', async () => {
        const first = await api
            .get(`${BASE}/courses/${course.id}/practice/attempts`)
            .query({ page: 1, limit: 1 })
            .set(authHeader(owner.accessToken));

        const second = await api
            .get(`${BASE}/courses/${course.id}/practice/attempts`)
            .query({ page: 2, limit: 1 })
            .set(authHeader(owner.accessToken));

        const beyond = await api
            .get(`${BASE}/courses/${course.id}/practice/attempts`)
            .query({ page: 3, limit: 1 })
            .set(authHeader(owner.accessToken));

        expect(first.body.data.records.map((r) => r.question.id)).toEqual([q2.question.id]);
        expect(first.body.data.meta).toEqual({ page: 1, limit: 1, total: 2, total_pages: 2 });

        expect(second.body.data.records.map((r) => r.question.id)).toEqual([q1.question.id]);

        expect(beyond.status).toBe(200);
        expect(beyond.body.data.records).toEqual([]);
        expect(beyond.body.data.meta.total).toBe(2);
    });

    it('returns empty lists for a course with no practice yet', async () => {
        for (const path of ['attempts', 'incorrect']) {
            const res = await api
                .get(`${BASE}/courses/${secondCourse.id}/practice/${path}`)
                .set(authHeader(owner.accessToken));

            expect(res.status).toBe(200);
            expect(res.body.data.records).toEqual([]);
            expect(res.body.data.meta.total).toBe(0);
        }
    });

    it('keeps attempts of one course out of another course', async () => {
        const res = await api
            .get(`${BASE}/courses/${secondCourse.id}/practice/attempts`)
            .set(authHeader(owner.accessToken));

        expect(JSON.stringify(res.body)).not.toContain(`Q1 ${runId}`);
        expect(JSON.stringify(res.body)).not.toContain(`Q2 ${runId}`);
    });

    it.each(['attempts', 'incorrect'])(
        'another user cannot read /%s of my course',
        async (path) => {
            const res = await api
                .get(`${BASE}/courses/${course.id}/practice/${path}`)
                .set(authHeader(stranger.accessToken));

            expect(res.status).toBe(404);
            expect(res.body.error.code).toBe('NOT_FOUND');
            expect(JSON.stringify(res.body)).not.toContain(`Q2 ${runId}`);
        }
    );
});
