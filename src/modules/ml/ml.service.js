import { courseService } from '../courses/course.service.js';
import { aiClient } from '../ai/ai.client.js';
import { env } from '../../config/env.js';
import { ROLES } from '../../shared/constants/roles.js';
import { ForbiddenError } from '../../shared/errors/index.js';

export const mlService = {
    // Compare several algorithms with cross-validation and store the best.
    // Slower than a normal call, so it gets its own timeout.
    async trainTopicClassifier(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/ml/topic-classifier/train`,
            {
                user_id: ctx.user.id,
                include_ai_links: payload.include_ai_links ?? false,
                force: payload.force ?? false,
            },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
    },

    // Active model, its metrics and comparison, and whether there is
    // enough labelled data to train.
    async getStatus(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/ml/status`,
            { user_id: ctx.user.id }
        );
    },

    // Difficulty model: compare algorithms and store the best.
    async trainDifficulty(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/ml/difficulty/train`,
            {
                user_id: ctx.user.id,
                force: payload.force ?? false,
            },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
    },

    async getDifficultyStatus(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/ml/difficulty/status`,
            { user_id: ctx.user.id }
        );
    },

    // Predict easy / medium / hard for past-paper questions.
    async predictDifficulty(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/ml/difficulty/predict`,
            {
                user_id: ctx.user.id,
                question_ids: payload.question_ids,
                save: payload.save ?? false,
                min_confidence: payload.min_confidence,
                limit: payload.limit,
            }
        );
    },

    // Suggest topics for questions that have none yet.
    async classifyQuestions(ctx, courseId, payload) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.post(
            `/internal/courses/${course.id}/ml/classify-questions`,
            {
                user_id: ctx.user.id,
                question_ids: payload.question_ids,
                save: payload.save ?? false,
                min_confidence: payload.min_confidence,
                limit: payload.limit,
            }
        );
    },

    // The pooled model is global and can only be retrained by an administrator.
    async trainPerformance(ctxOrPayload, maybePayload) {
        let payload;
        let ctx;

        if (maybePayload !== undefined) {
            ctx = ctxOrPayload;
            payload = maybePayload;
        } else {
            payload = ctxOrPayload;
        }

        if (ctx?.user?.role && ctx.user.role !== ROLES.ADMIN) {
            throw new ForbiddenError('Only an administrator can train the global performance model');
        }

        return aiClient.post(
            '/internal/ml/performance/train',
            { force: payload?.force ?? false },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
    },

    async getPerformanceStatus() {
        return aiClient.get('/internal/ml/performance/status');
    },

    async getReadiness(ctx, courseId, options = {}) {
        const course = await courseService.getOwned(ctx, courseId);

        return aiClient.get(
            `/internal/courses/${course.id}/ml/readiness`,
            {
                user_id: ctx.user.id,
                difficulty: options?.difficulty ?? 'medium',
            }
        );
    },

    async getPerformanceReadiness(ctx, courseId, options) {
        return this.getReadiness(ctx, courseId, options);
    },

    // Only administrators can retrain the pooled global clustering model.
    async trainPatterns(ctx, payload) {
        if (ctx.user.role !== ROLES.ADMIN) {
            throw new ForbiddenError('Only an administrator can train the global learning-pattern model');
        }
        return aiClient.post(
            '/internal/ml/patterns/train',
            { force: payload.force ?? false },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
    },

    async getPatternsStatus() {
        return aiClient.get('/internal/ml/patterns/status');
    },

    async getLearningPatterns(ctx, courseId) {
        const course = await courseService.getOwned(ctx, courseId);
        return aiClient.get(
            `/internal/courses/${course.id}/ml/learning-patterns`,
            { user_id: ctx.user.id }
        );
    },
};

