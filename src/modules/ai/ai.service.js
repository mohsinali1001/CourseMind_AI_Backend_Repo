
import { courseService } from '../courses/course.service.js';
import { aiClient } from './ai.client.js';


export const aiService = {

    // ==========================================
    // Topic Statistics
    // ==========================================

    async getTopicStats(ctx, courseId) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/topic-stats`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Phase 4: Chat
    // ==========================================

    async chat(ctx, courseId, payload) {
        // Verify that the authenticated user owns the course.
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/chat`,
            {
                user_id: ctx.user.id,
                question: payload.question,
                session_id: payload.session_id ?? null,
                depth: payload.depth ?? 'detailed',
            }
        );
    },


    async listChatSessions(ctx, courseId) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/chat/sessions`,
            {
                user_id: ctx.user.id,
                limit: 30,
            }
        );
    },


    async getChatSession(ctx, courseId, sessionId) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/chat/sessions/${sessionId}`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Practice Questions and Sessions
    // ==========================================

    async generateQuestions(ctx, courseId, payload) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/generate`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async listQuestions(ctx, courseId, payload) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/questions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async startPractice(ctx, courseId, payload) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Branch-Based Practice
    // ==========================================

    async startBranchPractice(ctx, courseId, topicId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/topics/${topicId}/branch-session`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async submitAttempt(ctx, courseId, sessionId, payload) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/attempts`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Step 5: Practice Session Report
    // ==========================================

    async getPracticeSessionReport(ctx, courseId, sessionId) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/sessions/${sessionId}/report`,
            {
                user_id: ctx.user.id,
            }
        );
    },


    // ==========================================
    // Step 6: Format-Based Practice
    // ==========================================

    async generateFormatQuestions(ctx, courseId, payload) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/formats/generate`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async startFormatPractice(ctx, courseId, payload) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/formats/sessions`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    async submitFormatAttempt(ctx, courseId, sessionId, payload) {
        const course = await courseService.getById(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/practice/formats/sessions/${sessionId}/attempts`,
            {
                user_id: ctx.user.id,
                ...payload,
            }
        );
    },


    // ==========================================
    // Intelligent Agents and Search Algorithms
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
    // Study Plan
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


    async updateStudyPlanItem(ctx, courseId, itemId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.patch(
            `/internal/courses/${course.id}/agents/study-plan/items/${itemId}`,
            {
                user_id: ctx.user.id,
                ...payload,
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
