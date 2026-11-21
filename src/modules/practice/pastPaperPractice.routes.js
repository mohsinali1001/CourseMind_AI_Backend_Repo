
import { Router } from 'express';

import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';

import { idParamSchema } from '../../shared/validators/common.js';

import {
    pastPaperQuestionListSchema,
    startPastPaperPracticeSchema,
    submitPastPaperAnswerSchema,
} from './pastPaperPractice.validation.js';

import {
    pastPaperPracticeController,
} from './pastPaperPractice.controller.js';

const router = Router({
    mergeParams: true,
});

router.use(authenticate);

// List past-paper questions
router.get(
    '/questions',
    validateRequest({
        params: idParamSchema,
        query: pastPaperQuestionListSchema,
    }),
    pastPaperPracticeController.listQuestions
);

// Start a past-paper practice session
router.post(
    '/sessions',
    validateRequest({
        params: idParamSchema,
        body: startPastPaperPracticeSchema,
    }),
    pastPaperPracticeController.startSession
);

// Submit a written answer
router.post(
    '/sessions/:sessionId/attempts',
    validateRequest({
        params: idParamSchema.extend({
            sessionId: idParamSchema.shape.id,
        }),
        body: submitPastPaperAnswerSchema,
    }),
    pastPaperPracticeController.submitAnswer
);

export default router;
