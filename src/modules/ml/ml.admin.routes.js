import { Router } from 'express';

import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { mlTrainLimiter } from '../../middleware/rateLimiter.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { ROLES } from '../../shared/constants/roles.js';
import { mlController as c } from './ml.controller.js';
import { trainPerformanceSchema } from './ml.validation.js';

const router = Router();

// The performance model is trained on every student's pooled answers, so only
// an administrator may train it or see how much data it has.
router.use(authenticate, authorize(ROLES.ADMIN));

router.post(
    '/performance/train',
    mlTrainLimiter,
    validateRequest({ body: trainPerformanceSchema }),
    c.trainPerformance
);

router.get('/performance/status', c.performanceStatus);

export default router;
