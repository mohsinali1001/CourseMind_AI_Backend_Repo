import { Router } from 'express';
import { courseController } from './course.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { idParamSchema } from '../../shared/validators/common.js';
import {
    createCourseSchema,
    updateCourseSchema,
    listCoursesQuerySchema,
} from './course.validation.js';

const router = Router();

router.use(authenticate);

router.get('/', validateRequest({ query: listCoursesQuerySchema }), courseController.list);

router.post('/', validateRequest({ body: createCourseSchema }), courseController.create);

router.get('/:id', validateRequest({ params: idParamSchema }), courseController.getById);

router.patch(
    '/:id',
    validateRequest({ params: idParamSchema, body: updateCourseSchema }),
    courseController.update
);

router.delete('/:id', validateRequest({ params: idParamSchema }), courseController.remove);

export default router;