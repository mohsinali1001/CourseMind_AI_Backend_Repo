import { courseService } from '../courses/course.service.js';
import { aiClient } from '../ai/ai.client.js';
import { env } from '../../config/env.js';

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
};
