
import { courseService } from '../courses/course.service.js';
import { aiClient } from '../ai/ai.client.js';


export const pastPaperPracticeService = {

    // ==========================================
    // List reviewed past-paper questions
    // ==========================================

    async listQuestions(ctx, courseId, payload = {}) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/past-paper/questions`,
            {
                user_id: ctx.user.id,
                topic_id: payload.topic_id ?? null,
                limit: payload.limit ?? 20,
            }
        );
    },


    // ==========================================
    // Start a past-paper practice session
    // ==========================================

    async startSession(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/past-paper/sessions`,
            {
                user_id: ctx.user.id,
                topic_id: payload.topic_id ?? null,
                question_ids: payload.question_ids,
            }
        );
    },


    // ==========================================
    // Submit a written answer
    // ==========================================

    async submitAnswer(ctx, courseId, sessionId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/past-paper-attempts`,
            {
                user_id: ctx.user.id,
                question_id: payload.question_id,
                response_text: payload.response_text,
                response_time_seconds:
                    payload.response_time_seconds ?? null,
            }
        );
    },

};
