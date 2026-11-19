import { Router } from 'express';
import { topicController } from './topic.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { idParamSchema, courseIdParamSchema } from '../../shared/validators/common.js';
import {
    createTopicSchema,
    updateTopicSchema,
    createPrerequisiteSchema,
} from './topic.validation.js';

const router = Router();
const course = { params: courseIdParamSchema };

router.get('/courses/:courseId/topics', authenticate, validateRequest(course), topicController.list);
router.post(
    '/courses/:courseId/topics',
    authenticate,
    validateRequest({ ...course, body: createTopicSchema }),
    topicController.create
);
router.patch(
    '/topics/:id',
    authenticate,
    validateRequest({ params: idParamSchema, body: updateTopicSchema }),
    topicController.update
);
router.delete('/topics/:id', authenticate, validateRequest({ params: idParamSchema }), topicController.remove);

router.get(
    '/courses/:courseId/prerequisites',
    authenticate,
    validateRequest(course),
    topicController.listPrerequisites
);
router.post(
    '/courses/:courseId/prerequisites',
    authenticate,
    validateRequest({ ...course, body: createPrerequisiteSchema }),
    topicController.addPrerequisite
);
router.delete(
    '/prerequisites/:id',
    authenticate,
    validateRequest({ params: idParamSchema }),
    topicController.removePrerequisite
);

export default router;