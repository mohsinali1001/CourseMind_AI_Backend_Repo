
import { Router } from 'express';

import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';

import { idParamSchema } from '../../shared/validators/common.js';

import {
    practiceHistoryQuerySchema,
} from './practiceHistory.validation.js';

import {
    practiceHistoryController,
} from './practiceHistory.controller.js';


const router = Router({
    mergeParams: true,
});

router.use(authenticate);


// ==========================================
// Task 11.1: Attempt History
// GET /courses/:id/practice/attempts
// ==========================================

router.get(
    '/attempts',
    validateRequest({
        params: idParamSchema,
        query: practiceHistoryQuerySchema,
    }),
    practiceHistoryController.getAttemptHistory
);


// ==========================================
// Task 11.2: Incorrect Questions
// GET /courses/:id/practice/incorrect
// ==========================================

router.get(
    '/incorrect',
    validateRequest({
        params: idParamSchema,
        query: practiceHistoryQuerySchema,
    }),
    practiceHistoryController.getIncorrectQuestions
);


export default router;
