import { Router } from 'express';

import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { mlController as c } from './ml.controller.js';
import {
    mlCourseParamsSchema,
    trainTopicClassifierSchema,
    classifyQuestionsSchema,
} from './ml.validation.js';

const router = Router();

// Train and compare topic-classification models for a course.
router.post(
    '/courses/:courseId/ml/topic-classifier/train',
    authenticate,
    validateRequest({
        params: mlCourseParamsSchema,
        body: trainTopicClassifierSchema,
    }),
    c.train
);

// Active model, metrics, algorithm comparison and data readiness.
router.get(
    '/courses/:courseId/ml/status',
    authenticate,
    validateRequest({ params: mlCourseParamsSchema }),
    c.status
);

// Suggest topics for past-paper questions.
router.post(
    '/courses/:courseId/ml/classify-questions',
    authenticate,
    validateRequest({
        params: mlCourseParamsSchema,
        body: classifyQuestionsSchema,
    }),
    c.classify
);

export default router;
