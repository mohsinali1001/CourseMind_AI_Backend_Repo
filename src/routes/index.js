
import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes.js';
import courseRoutes from '../modules/courses/course.routes.js';
import adminRoutes from '../modules/admin/admin.routes.js';
import aiRoutes from '../modules/ai/ai.routes.js';
import topicRoutes from '../modules/topics/topic.routes.js';
import pastQuestionRoutes from '../modules/past-questions/pastQuestion.routes.js';
import documentRoutes from '../modules/documents/document.routes.js';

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
router.use(topicRoutes);          // Must come BEFORE /courses
router.use(pastQuestionRoutes); 
router.use(documentRoutes);  // Must come BEFORE /courses
router.use('/courses', courseRoutes);
router.use('/admin', adminRoutes);

export default router;
