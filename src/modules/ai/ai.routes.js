
import { Router } from 'express';

import { aiController } from './ai.controller.js';

import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';

import { idParamSchema } from '../../shared/validators/common.js';

import { chatSchema } from './ai.validation.js';

import {
    generateQuestionsSchema,
    generateTypedQuestionsSchema,
    startPracticeSchema,
    submitAttemptSchema,
    submitTextAnswerSchema,
    questionListSchema,
    pastPaperPracticeSchema,
    pastPaperAnswerSchema,
} from './practice.validation.js';

import {
    dashboardSchema,
    topicParamsSchema,
    completePlanItemSchema,
    startDuelSchema,
    submitDuelAnswerSchema,
} from './agents.validation.js';

import { z } from 'zod';


const router = Router({ mergeParams: true });

router.use(authenticate);

const sessionParamsSchema = idParamSchema.extend({
    sessionId: idParamSchema.shape.id,
});

const chatHistoryQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(30),
});

const messageHistoryQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(200).default(100),
});

const attemptsQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
});

const incorrectQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(200).default(100),
});

const reportQuerySchema = z.object({
    // The authenticated user is taken from req.user.
}).strict();


// ==========================================
// Phase 4: Course Q&A and chat history
// ==========================================

router.post(
    '/chat',
    validateRequest({
        params: idParamSchema,
        body: chatSchema,
    }),
    aiController.chat
);

router.get(
    '/chat/sessions',
    validateRequest({
        params: idParamSchema,
        query: chatHistoryQuerySchema,
    }),
    aiController.listChatSessions
);

router.get(
    '/chat/sessions/:sessionId/messages',
    validateRequest({
        params: sessionParamsSchema,
        query: messageHistoryQuerySchema,
    }),
    aiController.getChatMessages
);


// ==========================================
// Topic Statistics
// ==========================================

router.get(
    '/topic-stats',
    validateRequest({ params: idParamSchema }),
    aiController.topicStats
);


// ==========================================
// Practice question generation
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
    '/practice/generate-typed',
    validateRequest({
        params: idParamSchema,
        body: generateTypedQuestionsSchema,
    }),
    aiController.generateTypedQuestions
);

router.post(
    '/practice/questions',
    validateRequest({
        params: idParamSchema,
        body: questionListSchema,
    }),
    aiController.listQuestions
);


// ==========================================
// Practice sessions and answers
// ==========================================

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
        params: sessionParamsSchema,
        body: submitAttemptSchema,
    }),
    aiController.submitAttempt
);

router.post(
    '/practice/sessions/:sessionId/text-answers',
    validateRequest({
        params: sessionParamsSchema,
        body: submitTextAnswerSchema,
    }),
    aiController.submitTextAnswer
);


// ==========================================
// Phase 4: Past-paper practice
// ==========================================

router.post(
    '/practice/past-paper/sessions',
    validateRequest({
        params: idParamSchema,
        body: pastPaperPracticeSchema,
    }),
    aiController.startPastPaperPractice
);

router.post(
    '/practice/sessions/:sessionId/past-paper-answers',
    validateRequest({
        params: sessionParamsSchema,
        body: pastPaperAnswerSchema,
    }),
    aiController.submitPastPaperAnswer
);


// ==========================================
// Phase 4: Attempt history, mistakes, reports
// ==========================================

router.get(
    '/practice/attempts',
    validateRequest({
        params: idParamSchema,
        query: attemptsQuerySchema,
    }),
    aiController.practiceAttempts
);

router.get(
    '/practice/incorrect',
    validateRequest({
        params: idParamSchema,
        query: incorrectQuerySchema,
    }),
    aiController.incorrectQuestions
);

router.get(
    '/practice/sessions/:sessionId/report',
    validateRequest({
        params: sessionParamsSchema,
    }),
    aiController.practiceReport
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
