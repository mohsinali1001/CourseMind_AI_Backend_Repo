import { Router } from 'express';
import { adminController } from './admin.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { listQuerySchema, idParamSchema } from '../../shared/validators/common.js';
import { suspendUserSchema } from './admin.validation.js';
import { ROLES } from '../../shared/constants/roles.js';

const router = Router();

// Every admin route requires a valid login AND the admin role.
router.use(authenticate, authorize(ROLES.ADMIN));

router.get('/stats', adminController.stats);
router.get('/users', validateRequest({ query: listQuerySchema }), adminController.users);
router.get('/courses', validateRequest({ query: listQuerySchema }), adminController.courses);
router.get('/jobs', adminController.processingMonitor);

// N-01: account restrictions.
router.post(
    '/users/:id/suspend',
    validateRequest({ params: idParamSchema, body: suspendUserSchema }),
    adminController.suspendUser
);
router.post(
    '/users/:id/restore',
    validateRequest({ params: idParamSchema }),
    adminController.restoreUser
);

export default router;