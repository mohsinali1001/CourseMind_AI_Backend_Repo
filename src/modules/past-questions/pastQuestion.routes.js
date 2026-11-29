import { Router } from 'express';
import { pastQuestionController as c } from './pastQuestion.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { idParamSchema, courseIdParamSchema } from '../../shared/validators/common.js';
import {
    createQuestionSchema,
    updateQuestionSchema,
    listQuestionsQuerySchema,
    mapTopicSchema,
    unmapParamSchema,
} from './pastQuestion.validation.js';

const router = Router();

router.get(
    '/courses/:courseId/past-questions',
    authenticate,
    validateRequest({ params: courseIdParamSchema, query: listQuestionsQuerySchema }),
    c.list
);
router.post(
    '/courses/:courseId/past-questions',
    authenticate,
    validateRequest({ params: courseIdParamSchema, body: createQuestionSchema }),
    c.create
);
router.patch(
    '/past-questions/:id',
    authenticate,
    validateRequest({ params: idParamSchema, body: updateQuestionSchema }),
    c.update
);
router.delete('/past-questions/:id', authenticate, validateRequest({ params: idParamSchema }), c.remove);

router.post(
    '/past-questions/:id/topics',
    authenticate,
    validateRequest({ params: idParamSchema, body: mapTopicSchema }),
    c.mapTopic
);
router.post(
    '/past-questions/:id/topics/:topicId/confirm',
    authenticate,
    validateRequest({ params: unmapParamSchema }),
    c.confirmTopicMapping
);
router.delete(
    '/past-questions/:id/topics/:topicId',
    authenticate,
    validateRequest({ params: unmapParamSchema }),
    c.unmapTopic
);

export default router;