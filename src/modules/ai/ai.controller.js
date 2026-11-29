
import { aiService } from './ai.service.js';
import { sendSuccess } from '../../shared/utils/response.js';
import { resolveIdempotencyKey } from './idempotency.js';


export const aiController = {

    // ==========================================
    // Topic Statistics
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
            req.validated.params.id
        );

        return sendSuccess(res, data);
    },


    async getChatSession(req, res) {
        const data = await aiService.getChatSession(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.sessionId
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Practice Questions and Sessions
    // ==========================================

    async generateQuestions(req, res) {
        const courseId = req.validated.params.id;

        // Always send a key to the AI service so a retry after a timeout
        // is replayed instead of generating duplicate questions.
        const idempotencyKey = resolveIdempotencyKey({
            userId: req.user.id,
            courseId,
            payload: req.validated.body,
            headerValue: req.get('Idempotency-Key'),
        });

        const data = await aiService.generateQuestions(
            { db: req.db, user: req.user },
            courseId,
            { ...req.validated.body, idempotency_key: idempotencyKey }
        );

        // Lets the client reuse the key if it has to retry.
        res.setHeader('Idempotency-Key', idempotencyKey);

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


    // ==========================================
    // Branch-Based Practice
    // ==========================================

    async startBranchPractice(req, res) {
        const data = await aiService.startBranchPractice(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.topicId,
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
    // Practice Session Report
    // ==========================================

    async practiceSessionReport(req, res) {
        const data = await aiService.getPracticeSessionReport(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.sessionId
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Step 7: Format-Based Practice
    // ==========================================

    async generateFormatQuestions(req, res) {
        const courseId = req.validated.params.id;

        // Always forward an idempotency key so retries replay instead of duplicating questions.
        const idempotencyKey = resolveIdempotencyKey({
            userId: req.user.id,
            courseId,
            payload: req.validated.body,
            headerValue: req.get('Idempotency-Key'),
        });

        const data = await aiService.generateFormatQuestions(
            { db: req.db, user: req.user },
            courseId,
            { ...req.validated.body, idempotency_key: idempotencyKey }
        );

        res.setHeader('Idempotency-Key', idempotencyKey);

        return sendSuccess(res, data, { status: 201 });
    },


    async startFormatPractice(req, res) {
        const data = await aiService.startFormatPractice(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },

async submitFormatAttempt(req, res) {
    const data = await aiService.submitFormatAttempt(
        { db: req.db, user: req.user },
        req.validated.params.id,
        req.validated.params.sessionId,
        req.validated.body
    );

    return sendSuccess(res, data);
},
    // ==========================================
    // Intelligent Agents and Search Algorithms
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
    // Goal-Based Study Plan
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


    async updateStudyPlanItem(req, res) {
        const data = await aiService.updateStudyPlanItem(
            { db: req.db, user: req.user },
            req.validated.params.id,
            req.validated.params.itemId,
            req.validated.body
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

    async courseDashboard(req, res) {
    const data = await aiService.getCourseDashboard(
        { db: req.db, user: req.user },
        req.validated.params.id
    );

    return sendSuccess(res, data);
},
async activityHistory(req, res) {
    const data = await aiService.getActivityHistory(
        { db: req.db, user: req.user },
        req.validated.params.id,
        req.validated.query.limit
    );

    return sendSuccess(res, data);
},
};
