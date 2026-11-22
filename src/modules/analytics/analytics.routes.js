
import { Router } from 'express';

import { analyticsController as c }
    from './analytics.controller.js';

import { authenticate }
    from '../../middleware/authenticate.js';

import { validateRequest }
    from '../../middleware/validateRequest.js';

import {
    courseParamsSchema,
    courseTopicParamsSchema,
    priorityWeightsSchema,
    materialLinkSchema,
    materialSuggestionsQuerySchema,
    knowledgeMapDetailQuerySchema,
} from './analytics.validation.js';


const router = Router();


// 6.1: Evidence behind topic frequency.
router.get(
    '/courses/:courseId/topics/:topicId/evidence',
    authenticate,
    validateRequest({
        params: courseTopicParamsSchema
    }),
    c.evidence
);


// 7.1: Topic priority ranking and factor breakdown.
router.get(
    '/courses/:courseId/priority',
    authenticate,
    validateRequest({
        params: courseParamsSchema
    }),
    c.priority
);


// 7.2: Read adjustable priority weights.
router.get(
    '/courses/:courseId/priority/weights',
    authenticate,
    validateRequest({
        params: courseParamsSchema
    }),
    c.getWeights
);


// 7.2: Update adjustable priority weights.
router.put(
    '/courses/:courseId/priority/weights',
    authenticate,
    validateRequest({
        params: courseParamsSchema,
        body: priorityWeightsSchema
    }),
    c.updateWeights
);


// 8.2: Get lecture-to-topic mapping suggestions.
router.get(
    '/courses/:courseId/topics/:topicId/material/suggestions',
    authenticate,
    validateRequest({
        params: courseTopicParamsSchema,
        query: materialSuggestionsQuerySchema
    }),
    c.materialSuggestions
);


// 8.2: Accept or manually create a topic-to-chunk link.
router.post(
    '/courses/:courseId/topics/:topicId/material',
    authenticate,
    validateRequest({
        params: courseTopicParamsSchema,
        body: materialLinkSchema
    }),
    c.createMaterialLink
);


// 8.3: Topic coverage.
router.get(
    '/courses/:courseId/coverage',
    authenticate,
    validateRequest({
        params: courseParamsSchema
    }),
    c.coverage
);


// 9.2: Preparation gaps with reasons.
router.get(
    '/courses/:courseId/gaps',
    authenticate,
    validateRequest({
        params: courseParamsSchema
    }),
    c.gaps
);


// K-03: Paper insights (frequency and marks, only when reliable).
router.get(
    '/courses/:courseId/paper-insights',
    authenticate,
    validateRequest({
        params: courseParamsSchema
    }),
    c.paperInsights
);


// S-01: Knowledge map for the whole course.
router.get(
    '/courses/:courseId/knowledge-map',
    authenticate,
    validateRequest({
        params: courseParamsSchema
    }),
    c.knowledgeMap
);


// S-01: Knowledge map detail for one topic.
router.get(
    '/courses/:courseId/knowledge-map/topics/:topicId',
    authenticate,
    validateRequest({
        params: courseTopicParamsSchema,
        query: knowledgeMapDetailQuerySchema
    }),
    c.topicKnowledge
);


export default router;
