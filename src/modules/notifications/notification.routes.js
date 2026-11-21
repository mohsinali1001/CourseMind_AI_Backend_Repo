import { Router } from 'express';

import { notificationController } from './notification.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';

import { idParamSchema } from '../../shared/validators/common.js';
import { notificationQuerySchema } from './notification.validation.js';

const router = Router();

router.use(authenticate);

router.get(
    '/',
    validateRequest({
        query: notificationQuerySchema,
    }),
    notificationController.list
);

router.patch(
    '/:id/read',
    validateRequest({
        params: idParamSchema,
    }),
    notificationController.markRead
);

export default router;