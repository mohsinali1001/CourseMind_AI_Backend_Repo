
import { Router } from 'express';
import { authController } from './auth.controller.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import { authLimiter, registerLimiter } from '../../middleware/rateLimiter.js';
import {
    registerSchema,
    loginSchema,
    refreshSchema,
    updateProfileSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
} from './auth.validation.js';

const router = Router();

router.post(
    '/register',
    registerLimiter,
    validateRequest({ body: registerSchema }),
    authController.register
);

router.post(
    '/login',
    authLimiter,
    validateRequest({ body: loginSchema }),
    authController.login
);

router.post(
    '/refresh',
    authLimiter,
    validateRequest({ body: refreshSchema }),
    authController.refresh
);

router.post(
    '/forgot-password',
    authLimiter,
    validateRequest({ body: forgotPasswordSchema }),
    authController.forgotPassword
);

router.post(
    '/reset-password',
    authLimiter,
    validateRequest({ body: resetPasswordSchema }),
    authController.resetPassword
);

router.post('/logout', authenticate, authController.logout);

router.get('/me', authenticate, authController.me);

router.patch(
    '/me',
    authenticate,
    validateRequest({ body: updateProfileSchema }),
    authController.updateMe
);
router.delete(
    '/me',
    authenticate,
    authController.deleteMe
);
export default router;
