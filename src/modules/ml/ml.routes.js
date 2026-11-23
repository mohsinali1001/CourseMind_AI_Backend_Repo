import { Router } from 'express';

import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { mlController as c } from './ml.controller.js';
import {
    mlCourseParamsSchema,
    trainTopicClassifierSchema,
    classifyQuestionsSchema,
    trainDifficultySchema,
    predictDifficultySchema,
    trainPerformanceSchema,
    trainPatternsSchema,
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

// Difficulty model: train and compare algorithms.
router.post(
    '/courses/:courseId/ml/difficulty/train',
    authenticate,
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

export default router;


/* Performance readiness: pooled global model, student-specific predictions. */
router.post(
    '/ml/performance/train',
    authenticate,
    validateRequest({ body: trainPerformanceSchema }),
    c.trainPerformance
);

router.get(
    '/ml/performance/status',
    authenticate,
    c.performanceStatus
);

router.get(
    '/courses/:courseId/ml/performance/readiness',
    authenticate,
    validateRequest({ params: mlCourseParamsSchema }),
    c.performanceReadiness
);


// Learning-pattern clustering (global anonymised model).
router.post(
    '/ml/patterns/train',
    authenticate,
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
