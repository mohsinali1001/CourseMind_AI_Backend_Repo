
import { Router } from 'express';

import { aiController } from './ai.controller.js';

import { authenticate } from '../../middleware/authenticate.js';
import { aiUsageQuota } from '../../middleware/aiUsageQuota.js';
import { validateRequest } from '../../middleware/validateRequest.js';

import { idParamSchema } from '../../shared/validators/common.js';

import { chatSchema } from './ai.validation.js';

import {
    generateQuestionsSchema,
    startPracticeSchema,
    submitAttemptSchema,
    questionListSchema,
    generateFormatQuestionsSchema,
    startFormatPracticeSchema,
    submitFormatAttemptSchema,
} from './practice.validation.js';

import {
    dashboardSchema,
    topicParamsSchema,
    completePlanItemSchema,
    updatePlanItemSchema,
    activityHistoryQuerySchema,
    startDuelSchema,
    submitDuelAnswerSchema,
    branchPracticeSchema,
} from './agents.validation.js';


const router = Router({ mergeParams: true });

router.use(authenticate);


// ==========================================
// Topic Statistics
// ==========================================

router.get(
    '/topic-stats',
    validateRequest({
        params: idParamSchema,
    }),
    aiController.topicStats
);


// ==========================================
// Phase 4: Chat
// ==========================================

// Send a chat message.

router.post(
    '/chat',
    validateRequest({
        params: idParamSchema,
        body: chatSchema,
    }),
    aiUsageQuota,
    aiController.chat
);


// Get all chat sessions for the current course.

router.get(
    '/chat/sessions',
    validateRequest({
        params: idParamSchema,
    }),
    aiController.listChatSessions
);


// Get one chat session with its messages.

router.get(
    '/chat/sessions/:sessionId',
    validateRequest({
        params: idParamSchema.extend({
            sessionId: idParamSchema.shape.id,
        }),
    }),
    aiController.getChatSession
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
    aiUsageQuota,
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


// Get the report for a completed practice session.

router.post(
    '/practice/sessions/:sessionId/report',
    validateRequest({
        params: idParamSchema.extend({
            sessionId: idParamSchema.shape.id,
        }),
    }),
    aiController.practiceSessionReport
);


// ==========================================
// Practice Question Formats
// ==========================================

router.post(
    '/practice/formats/generate',
    validateRequest({
        params: idParamSchema,
        body: generateFormatQuestionsSchema,
    }),
    aiUsageQuota,
    aiController.generateFormatQuestions
);


router.post(
    '/practice/formats/sessions',
    validateRequest({
        params: idParamSchema,
        body: startFormatPracticeSchema,
    }),
    aiController.startFormatPractice
);


router.post(
    '/practice/formats/sessions/:sessionId/attempts',
    validateRequest({
        params: idParamSchema.extend({
            sessionId: idParamSchema.shape.id,
        }),
        body: submitFormatAttemptSchema,
    }),
    aiController.submitFormatAttempt
);


// ==========================================
// Branch-Based Practice
// ==========================================

router.post(
    '/practice/topics/:topicId/branch-session',
    validateRequest({
        params: topicParamsSchema,
        body: branchPracticeSchema,
    }),
    aiController.startBranchPractice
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


router.get(
    '/agents/course-dashboard',
    validateRequest({
        params: idParamSchema,
    }),
    aiController.courseDashboard
);


router.get(
    '/activity-history',
    validateRequest({
        params: idParamSchema,
        query: activityHistoryQuerySchema,
    }),
    aiController.activityHistory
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


router.patch(
    '/agents/study-plan/items/:itemId',
    validateRequest({
        params: idParamSchema.extend({
            itemId: idParamSchema.shape.id,
        }),
        body: updatePlanItemSchema,
    }),
    aiController.updateStudyPlanItem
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
