
import { courseService } from '../courses/course.service.js';
import { aiClient } from './ai.client.js';


export const aiService = {

    // ==========================================
    // Topic statistics
    // ==========================================

    async getTopicStats(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/topic-stats`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Phase 4: Course Q&A
    // ==========================================

    async chat(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/chat`,
            {
                user_id: ctx.user.id,
                question: payload.question,
                session_id: payload.session_id ?? null,
                depth_mode: payload.depth_mode ?? 'detailed',
            }
        );
    },


    // ==========================================
    // Phase 4: Chat history
    // ==========================================

    async listChatSessions(ctx, courseId, limit = 30) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/chat/sessions`,
            {
                user_id: ctx.user.id,
                limit,
            }
        );
    },

    async getChatMessages(ctx, courseId, sessionId, limit = 100) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/chat/sessions/${sessionId}/messages`,
            {
                user_id: ctx.user.id,
                limit,
            }
        );
    },


    // ==========================================
    // Existing MCQ generation
    // ==========================================

    async generateQuestions(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        // Generation can take longer than ordinary AI requests.
        return aiClient.post(
            `/internal/courses/${course.id}/practice/generate`,
            {
                user_id: ctx.user.id,
                ...payload,
            },
            {
                timeoutMs: 120000,
            }
        );
    },


    // ==========================================
    // Phase 4: Other question formats
    // ==========================================

    async generateTypedQuestions(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/generate-typed`,
            {
                user_id: ctx.user.id,
                ...payload,
            },
            {
                timeoutMs: 120000,
            }
        );
    },


    async listQuestions(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/questions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async startPractice(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async submitAttempt(ctx, courseId, sessionId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/attempts`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async submitTextAnswer(ctx, courseId, sessionId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/text-answers`,
            {
                user_id: ctx.user.id,
                ...payload,
            },
            {
                timeoutMs: 120000,
            }
        );
    },


    // ==========================================
    // Phase 4: Attempt history and incorrect list
    // ==========================================

    async getPracticeAttempts(ctx, courseId, limit = 50) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/practice/attempts`,
            {
                user_id: ctx.user.id,
                limit,
            }
        );
    },


    async getIncorrectQuestions(ctx, courseId, limit = 100) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/practice/incorrect`,
            {
                user_id: ctx.user.id,
                limit,
            }
        );
    },


    // ==========================================
    // Phase 4: Reviewed past-paper practice
    // ==========================================

    async startPastPaperPractice(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/past-paper/sessions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async submitPastPaperAnswer(
        ctx,
        courseId,
        sessionId,
        payload
    ) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/past-paper-answers`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Phase 4: Session performance report
    // ==========================================

    async getPracticeReport(ctx, courseId, sessionId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/report`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Stage 6: Intelligent Agents and Search
    // ==========================================

    async getAgentDashboard(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/dashboard`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async getPrerequisitePath(ctx, courseId, topicId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/prerequisites/${topicId}`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async getSyllabusSubtree(ctx, courseId, topicId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/syllabus/${topicId}/subtree`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Stage 6: Study plan
    // ==========================================

    async generateStudyPlan(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/study-plan/generate`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async getCurrentStudyPlan(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/study-plan/current`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    async completeStudyPlanItem(ctx, courseId, itemId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/agents/study-plan/complete`,
            {
                user_id: ctx.user.id,
                item_id: itemId,
            }
        );
    },


    // ==========================================
    // Quiz Duel
    // ==========================================

    async startQuizDuel(ctx, courseId, topicId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/quiz-duel/start`,
            {
                user_id: ctx.user.id,
                topic_id: topicId,
            }
        );
    },


    async submitQuizDuelAnswer(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/quiz-duel/${payload.game_id}/answer`,
            {
                user_id: ctx.user.id,
                question_id: payload.question_id,
                selected_option_id: payload.selected_option_id,
                position: payload.position,
            }
        );
    },
};
