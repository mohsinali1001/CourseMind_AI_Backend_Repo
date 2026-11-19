
import { Router } from 'express';

import { aiController } from './ai.controller.js';

import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';

import { idParamSchema } from '../../shared/validators/common.js';

import {
    generateQuestionsSchema,
    startPracticeSchema,
    submitAttemptSchema,
    questionListSchema,
} from './practice.validation.js';

import {
    dashboardSchema,
    topicParamsSchema,
    completePlanItemSchema,
    startDuelSchema,
    submitDuelAnswerSchema,
} from './agents.validation.js';

const router = Router({ mergeParams: true });

router.use(authenticate);

// ==========================================
// Topic Statistics
// ==========================================

router.get(
    '/topic-stats',
    validateRequest({ params: idParamSchema }),
    aiController.topicStats
);

// ==========================================
// Practice Questions and Sessions
// ==========================================

router.post(
    '/practice/generate',
    validateRequest({
        params: idParamSchema,
        body: generateQuestionsSchema,
    }),
    aiController.generateQuestions
);

router.post(
    '/practice/questions',
    validateRequest({
        params: idParamSchema,
        body: questionListSchema,
    }),
    aiController.listQuestions
);

router.post(
    '/practice/sessions',
    validateRequest({
        params: idParamSchema,
        body: startPracticeSchema,
    }),
    aiController.startPractice
);

router.post(
    '/practice/sessions/:sessionId/attempts',
    validateRequest({
        params: idParamSchema.extend({
            sessionId: idParamSchema.shape.id,
        }),
        body: submitAttemptSchema,
    }),
    aiController.submitAttempt
);

// ==========================================
// Stage 6: Intelligent Agents
// ==========================================

router.post(
    '/agents/dashboard',
    validateRequest({
        params: idParamSchema,
        body: dashboardSchema,
    }),
    aiController.agentDashboard
);

// ==========================================
// Stage 6: Search Algorithms
// ==========================================

router.post(
    '/agents/prerequisites/:topicId',
    validateRequest({
        params: topicParamsSchema,
    }),
    aiController.prerequisitePath
);

router.post(
    '/agents/syllabus/:topicId/subtree',
    validateRequest({
        params: topicParamsSchema,
    }),
    aiController.syllabusSubtree
);

// ==========================================
// Stage 6: Goal-Based Study Plan
// ==========================================

router.post(
    '/agents/study-plan/generate',
    validateRequest({
        params: idParamSchema,
    }),
    aiController.generateStudyPlan
);

router.post(
    '/agents/study-plan/current',
    validateRequest({
        params: idParamSchema,
    }),
    aiController.currentStudyPlan
);

router.post(
    '/agents/study-plan/complete',
    validateRequest({
        params: idParamSchema,
        body: completePlanItemSchema,
    }),
    aiController.completeStudyPlanItem
);

// ==========================================
// Quiz Duel
// ==========================================

router.post(
    '/quiz-duel/start',
    validateRequest({
        params: idParamSchema,
        body: startDuelSchema,
    }),
    aiController.startQuizDuel
);

router.post(
    '/quiz-duel/answer',
    validateRequest({
        params: idParamSchema,
        body: submitDuelAnswerSchema,
    }),
    aiController.submitQuizDuelAnswer
);

export default router;
