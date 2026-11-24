import { Router } from 'express';

import authRoutes from '../modules/auth/auth.routes.js';
import courseRoutes from '../modules/courses/course.routes.js';
import adminRoutes from '../modules/admin/admin.routes.js';
import aiRoutes from '../modules/ai/ai.routes.js';
import topicRoutes from '../modules/topics/topic.routes.js';
import pastQuestionRoutes from '../modules/past-questions/pastQuestion.routes.js';
import documentRoutes from '../modules/documents/document.routes.js';
import notificationRoutes from '../modules/notifications/notification.routes.js';
import analyticsRoutes from '../modules/analytics/analytics.routes.js';
import mlRoutes from '../modules/ml/ml.routes.js';
import mlAdminRoutes from '../modules/ml/ml.admin.routes.js';
import practiceHistoryRoutes from '../modules/practice/practiceHistory.routes.js';
import pastPaperPracticeRoutes from '../modules/practice/pastPaperPractice.routes.js';
import { healthController } from '../modules/admin/health.controller.js';
const router = Router();

router.get('/health', (_req, res) => {
    res.json({
        success: true,
        data: {
            status: 'ok',
            uptime_seconds: Math.round(process.uptime()),
            timestamp: new Date().toISOString(),
        },
    });
});

router.use('/auth', authRoutes);
router.use('/courses/:id/ai', aiRoutes);

// Batch 2: practice attempt history and incorrect questions
router.use('/courses/:id/practice', practiceHistoryRoutes);

// Batch 3: real past-paper practice
router.use('/courses/:id/ai/practice/past-paper', pastPaperPracticeRoutes);

router.use(topicRoutes);
router.use(pastQuestionRoutes);
router.use(documentRoutes);
router.use(analyticsRoutes);
router.use(mlRoutes);
router.use('/courses', courseRoutes);
// Admin ML routes first, so they are matched before the general admin router.
router.use('/admin/ml', mlAdminRoutes);
router.use('/admin', adminRoutes);
router.get('/health/full', healthController.full);
router.use('/notifications', notificationRoutes);

export default router;