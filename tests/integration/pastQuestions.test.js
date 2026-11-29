
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, cleanupTestUsers } from '../helpers/testUsers.js';
import { supabaseAdmin } from '../../src/config/supabase.js';

describe('Past questions: authentication', () => {
    it.each([
        ['GET', `/courses/${randomUUID()}/past-questions`],
        ['POST', `/courses/${randomUUID()}/past-questions`],
        ['PATCH', `/past-questions/${randomUUID()}`],
        ['DELETE', `/past-questions/${randomUUID()}`],
        ['POST', `/past-questions/${randomUUID()}/topics`],
        ['POST', `/past-questions/${randomUUID()}/topics/${randomUUID()}/confirm`],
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

    it('rejects an invalid predicted_difficulty filter', async () => {
        const res = await api
            .get(`${BASE}/courses/${randomUUID()}/past-questions?predicted_difficulty=extreme`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid topic ID when confirming mapping', async () => {
        const res = await api
            .post(`${BASE}/past-questions/${randomUUID()}/topics/invalid-id/confirm`)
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

describe('Past questions: ML difficulty & topic confirmation', () => {
    let user;
    let otherUser;
    let course;
    let topic;
    let unsetQuestion;
    let mediumQuestion;
    let hardQuestion;

    beforeAll(async () => {
        user = await createTestUser({ label: 'past-questions-ml' });
        otherUser = await createTestUser({ label: 'past-questions-other' });

        const courseRes = await api
            .post(`${BASE}/courses`)
            .set(authHeader(user.accessToken))
            .send({ title: 'ML Past Questions Course' });
        expect(courseRes.status).toBe(201);
        course = courseRes.body.data;

        const topicRes = await api
            .post(`${BASE}/courses/${course.id}/topics`)
            .set(authHeader(user.accessToken))
            .send({ title: 'Dynamic Programming' });
        expect(topicRes.status).toBe(201);
        topic = topicRes.body.data;

        const { data: doc, error: docError } = await supabaseAdmin
            .from('documents')
            .insert({
                course_id: course.id,
                user_id: user.id,
                document_type: 'past_paper',
                title: 'Midterm 2025',
                original_filename: 'midterm-2025.pdf',
                storage_path: `${user.id}/${course.id}/midterm-2025.pdf`,
                mime_type: 'application/pdf',
                file_size_bytes: 1024,
            })
            .select('id')
            .single();
        if (docError) throw new Error(`Failed to create test document: ${docError.message}`);

        const q1Res = await api
            .post(`${BASE}/courses/${course.id}/past-questions`)
            .set(authHeader(user.accessToken))
            .send({
                document_id: doc.id,
                question_text: 'Define memoization.',
                question_type: 'short',
            });
        expect(q1Res.status).toBe(201);
        unsetQuestion = q1Res.body.data;

        const { data: seededQuestions, error: qError } = await supabaseAdmin
            .from('past_paper_questions')
            .insert([
                {
                    course_id: course.id,
                    user_id: user.id,
                    document_id: doc.id,
                    question_text: 'Solve 0/1 knapsack using DP.',
                    question_type: 'long',
                    predicted_difficulty: 'medium',
                    difficulty_confidence: 0.87,
                    difficulty_model_version: 1,
                },
                {
                    course_id: course.id,
                    user_id: user.id,
                    document_id: doc.id,
                    question_text: 'Prove NP-completeness of SAT.',
                    question_type: 'long',
                    predicted_difficulty: 'hard',
                    difficulty_confidence: 0.92,
                    difficulty_model_version: 1,
                },
            ])
            .select('id, predicted_difficulty');
        if (qError) throw new Error(`Failed to seed ML questions: ${qError.message}`);

        mediumQuestion = seededQuestions.find((q) => q.predicted_difficulty === 'medium');
        hardQuestion = seededQuestions.find((q) => q.predicted_difficulty === 'hard');

        const { error: mapError } = await supabaseAdmin
            .from('question_topic_mappings')
            .insert({
                past_paper_question_id: unsetQuestion.id,
                topic_id: topic.id,
                user_id: user.id,
                mapping_method: 'ai_suggested',
                confidence: 0.84,
            });
        if (mapError) throw new Error(`Failed to seed ai_suggested mapping: ${mapError.message}`);
    });

    afterAll(async () => {
        await cleanupTestUsers();
    });

    it('includes predicted_difficulty, difficulty_confidence, and difficulty_model_version (null when unset)', async () => {
        const res = await api
            .get(`${BASE}/courses/${course.id}/past-questions`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        const qUnset = res.body.data.find((q) => q.id === unsetQuestion.id);
        const qMed = res.body.data.find((q) => q.id === mediumQuestion.id);

        expect(qUnset).toBeDefined();
        expect(qUnset.predicted_difficulty).toBeNull();
        expect(qUnset.difficulty_confidence).toBeNull();
        expect(qUnset.difficulty_model_version).toBeNull();

        expect(qMed).toBeDefined();
        expect(qMed.predicted_difficulty).toBe('medium');
        expect(qMed.difficulty_confidence).toBe(0.87);
        expect(qMed.difficulty_model_version).toBe(1);
    });

    it('filters questions by predicted_difficulty=medium and excludes other difficulties', async () => {
        const res = await api
            .get(`${BASE}/courses/${course.id}/past-questions?predicted_difficulty=medium`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].id).toBe(mediumQuestion.id);
        expect(res.body.data[0].predicted_difficulty).toBe('medium');
        expect(res.body.data.some((q) => q.id === hardQuestion.id)).toBe(false);
    });

    it('converts an ai_suggested mapping into manual with confidence null', async () => {
        const res = await api
            .post(`${BASE}/past-questions/${unsetQuestion.id}/topics/${topic.id}/confirm`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.past_paper_question_id).toBe(unsetQuestion.id);
        expect(res.body.data.topic_id).toBe(topic.id);
        expect(res.body.data.mapping_method).toBe('manual');
        expect(res.body.data.confidence).toBeNull();
    });

    it('is idempotent when confirming an already-manual mapping', async () => {
        const beforeRes = await api
            .get(`${BASE}/courses/${course.id}/past-questions`)
            .set(authHeader(user.accessToken));
        const beforeTopic = beforeRes.body.data
            .find((q) => q.id === unsetQuestion.id)
            .topics.find((t) => t.topic_id === topic.id);
        expect(beforeTopic.mapping_method).toBe('manual');

        const res = await api
            .post(`${BASE}/past-questions/${unsetQuestion.id}/topics/${topic.id}/confirm`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.mapping_method).toBe('manual');
        expect(res.body.data.confidence).toBeNull();
    });

    it('returns 404 when the mapping does not exist or belongs to another user', async () => {
        const missingRes = await api
            .post(`${BASE}/past-questions/${unsetQuestion.id}/topics/${randomUUID()}/confirm`)
            .set(authHeader(user.accessToken));

        expect(missingRes.status).toBe(404);
        expect(missingRes.body.error.code).toBe('NOT_FOUND');

        const otherUserRes = await api
            .post(`${BASE}/past-questions/${unsetQuestion.id}/topics/${topic.id}/confirm`)
            .set(authHeader(otherUser.accessToken));

        expect(otherUserRes.status).toBe(404);
        expect(otherUserRes.body.error.code).toBe('NOT_FOUND');
    });
});
