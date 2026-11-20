
import { aiService } from './ai.service.js';
import { sendSuccess } from '../../shared/utils/response.js';


export const aiController = {

    // ==========================================
    // Topic statistics
    // ==========================================

    async topicStats(req, res) {
        const data = await aiService.getTopicStats(
            { db: req.db, user: req.user },
            req.validated.params.id
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Phase 4: Chat
    // ==========================================

    async chat(req, res) {
        const data = await aiService.chat(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data);
    },


    async listChatSessions(req, res) {
        const data = await aiService.listChatSessions(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.query.limit
        );

        return sendSuccess(res, data);
    },


    async getChatMessages(req, res) {
        const data = await aiService.getChatMessages(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.sessionId,
            req.validated.query.limit
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Existing MCQ practice
    // ==========================================

    async generateQuestions(req, res) {
        const data = await aiService.generateQuestions(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },


    async listQuestions(req, res) {
        const data = await aiService.listQuestions(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data);
    },


    async startPractice(req, res) {
        const data = await aiService.startPractice(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },


    async submitAttempt(req, res) {
        const data = await aiService.submitAttempt(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.sessionId,
            req.validated.body
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Phase 4: Other question formats
    // ==========================================

    async generateTypedQuestions(req, res) {
        const data = await aiService.generateTypedQuestions(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },


    async submitTextAnswer(req, res) {
        const data = await aiService.submitTextAnswer(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.sessionId,
            req.validated.body
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Phase 4: Past-paper practice
    // ==========================================

    async startPastPaperPractice(req, res) {
        const data = await aiService.startPastPaperPractice(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },


    async submitPastPaperAnswer(req, res) {
        const data = await aiService.submitPastPaperAnswer(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.sessionId,
            req.validated.body
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Phase 4: History, incorrect questions, reports
    // ==========================================

    async practiceAttempts(req, res) {
        const data = await aiService.getPracticeAttempts(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.query.limit
        );

        return sendSuccess(res, data);
    },


    async incorrectQuestions(req, res) {
        const data = await aiService.getIncorrectQuestions(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.query.limit
        );

        return sendSuccess(res, data);
    },


    async practiceReport(req, res) {
        const data = await aiService.getPracticeReport(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.sessionId
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Stage 6: Intelligent Agents
    // ==========================================

    async agentDashboard(req, res) {
        const data = await aiService.getAgentDashboard(
            { db: req.db, user: req.user },
            req.validated.params.id
        );

        return sendSuccess(res, data);
    },


    async prerequisitePath(req, res) {
        const data = await aiService.getPrerequisitePath(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.topicId
        );

        return sendSuccess(res, data);
    },


    async syllabusSubtree(req, res) {
        const data = await aiService.getSyllabusSubtree(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.topicId
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Stage 6: Study Plan
    // ==========================================

    async generateStudyPlan(req, res) {
        const data = await aiService.generateStudyPlan(
            { db: req.db, user: req.user },
            req.validated.params.id
        );

        return sendSuccess(res, data, { status: 201 });
    },


    async currentStudyPlan(req, res) {
        const data = await aiService.getCurrentStudyPlan(
            { db: req.db, user: req.user },
            req.validated.params.id
        );

        return sendSuccess(res, data);
    },


    async completeStudyPlanItem(req, res) {
        const data = await aiService.completeStudyPlanItem(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body.item_id
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Quiz Duel
    // ==========================================

    async startQuizDuel(req, res) {
        const data = await aiService.startQuizDuel(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body.topic_id
        );

        return sendSuccess(res, data, { status: 201 });
    },


    async submitQuizDuelAnswer(req, res) {
        const data = await aiService.submitQuizDuelAnswer(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data);
    },
};
