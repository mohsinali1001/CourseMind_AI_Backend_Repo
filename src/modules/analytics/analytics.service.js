
import { courseService } from '../courses/course.service.js';
import { aiClient } from '../ai/ai.client.js';


export const analyticsService = {

    async getEvidence(ctx, courseId, topicId) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.get(
            `/internal/courses/${course.id}/topics/${topicId}/evidence`,
            {
                user_id: ctx.user.id
            }
        );
    },


    async getPriority(ctx, courseId) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.get(
            `/internal/courses/${course.id}/priority`,
            {
                user_id: ctx.user.id
            }
        );
    },


    async getWeights(ctx, courseId) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.get(
            `/internal/courses/${course.id}/priority/weights`,
            {
                user_id: ctx.user.id
            }
        );
    },


    async updateWeights(ctx, courseId, weights) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.put(
            `/internal/courses/${course.id}/priority/weights`,
            weights,
            {
                user_id: ctx.user.id
            }
        );
    },


    async getMaterialSuggestions(
        ctx,
        courseId,
        topicId,
        limit
    ) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.get(
            `/internal/courses/${course.id}/topics/${topicId}/material/suggestions`,
            {
                user_id: ctx.user.id,
                limit
            }
        );
    },


    async createMaterialLink(
        ctx,
        courseId,
        topicId,
        payload
    ) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.post(
            `/internal/courses/${course.id}/topics/${topicId}/material`,
            payload,
            {
                user_id: ctx.user.id
            }
        );
    },


    async getCoverage(ctx, courseId) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.get(
            `/internal/courses/${course.id}/coverage`,
            {
                user_id: ctx.user.id
            }
        );
    },


    async getGaps(ctx, courseId) {

        const course = await courseService.getOwned(
            ctx,
            courseId
        );

        return aiClient.get(
            `/internal/courses/${course.id}/gaps`,
            {
                user_id: ctx.user.id
            }
        );
    },

};
