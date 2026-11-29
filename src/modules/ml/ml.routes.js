import { Router } from 'express';

import { authenticate } from '../../middleware/authenticate.js';
import { mlTrainLimiter } from '../../middleware/rateLimiter.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { mlController as c } from './ml.controller.js';
import {
    mlCourseParamsSchema,
    trainTopicClassifierSchema,
    classifyQuestionsSchema,
    trainDifficultySchema,
    predictDifficultySchema,
    trainPatternsSchema,
    readinessQuerySchema,
} from './ml.validation.js';

const router = Router();

// Train and compare topic-classification models for a course.
router.post(
    '/courses/:courseId/ml/topic-classifier/train',
    authenticate,
    mlTrainLimiter,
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

// Difficulty model: train and compare algorithms.
router.post(
    '/courses/:courseId/ml/difficulty/train',
    authenticate,
    mlTrainLimiter,
    validateRequest({
        params: mlCourseParamsSchema,
        body: trainDifficultySchema,
    }),
    c.trainDifficulty
);

// Difficulty model: active model, metrics and data readiness.
router.get(
    '/courses/:courseId/ml/difficulty/status',
    authenticate,
    validateRequest({ params: mlCourseParamsSchema }),
    c.difficultyStatus
);

// Predict difficulty for past-paper questions.
router.post(
    '/courses/:courseId/ml/difficulty/predict',
    authenticate,
    validateRequest({
        params: mlCourseParamsSchema,
        body: predictDifficultySchema,
    }),
    c.predictDifficulty
);

// Student performance readiness prediction for a course.
router.get(
    '/courses/:courseId/ml/readiness',
    authenticate,
    validateRequest({
        params: mlCourseParamsSchema,
        query: readinessQuerySchema,
    }),
    c.readiness
);


// Learning-pattern clustering (global anonymised model).
router.post(
    '/ml/patterns/train',
    authenticate,
    mlTrainLimiter,
    validateRequest({ body: trainPatternsSchema }),
    c.trainPatterns
);

router.get('/ml/patterns/status', authenticate, c.patternsStatus);

router.get(
    '/courses/:courseId/ml/learning-patterns',
    authenticate,
    validateRequest({ params: mlCourseParamsSchema }),
    c.learningPatterns
);

export default router;
