import { topicRepository, prerequisiteRepository } from './topic.repository.js';
import { courseService } from '../courses/course.service.js';
import { NotFoundError } from '../../shared/errors/index.js';

async function getOwnedTopic({ db, user }, id) {
    const topic = await topicRepository.findById(db, id);
    if (!topic || topic.user_id !== user.id) throw new NotFoundError('Topic not found');
    return topic;
}

export const topicService = {
    async list(ctx, courseId) {
        await courseService.getOwned(ctx, courseId);
        return topicRepository.findManyByCourse(ctx.db, ctx.user.id, courseId);
    },

    async create(ctx, courseId, data) {
        await courseService.getOwned(ctx, courseId);
        return topicRepository.create(ctx.db, {
            ...data,
            course_id: courseId,
            user_id: ctx.user.id,
            origin: 'manual',
        });
    },

    // Cycles and cross-course parents are rejected by the DB guard trigger (-> 400).
    async update(ctx, id, changes) {
        await getOwnedTopic(ctx, id);
        const updated = await topicRepository.update(ctx.db, id, changes);
        if (!updated) throw new NotFoundError('Topic not found');
        return updated;
    },

    // Children of a deleted topic become root topics (ON DELETE SET NULL).
    async remove(ctx, id) {
        await getOwnedTopic(ctx, id);
        const removed = await topicRepository.remove(ctx.db, id);
        if (!removed) throw new NotFoundError('Topic not found');
        return { id: removed.id };
    },

    async listPrerequisites(ctx, courseId) {
        await courseService.getOwned(ctx, courseId);
        return prerequisiteRepository.findManyByCourse(ctx.db, ctx.user.id, courseId);
    },

    // Both topics must be in this course: enforced by composite foreign keys.
    async addPrerequisite(ctx, courseId, data) {
        await courseService.getOwned(ctx, courseId);
        return prerequisiteRepository.create(ctx.db, {
            ...data,
            course_id: courseId,
            user_id: ctx.user.id,
        });
    },

    async removePrerequisite(ctx, id) {
        const edge = await prerequisiteRepository.findById(ctx.db, id);
        if (!edge || edge.user_id !== ctx.user.id) throw new NotFoundError('Prerequisite not found');
        const removed = await prerequisiteRepository.remove(ctx.db, id);
        if (!removed) throw new NotFoundError('Prerequisite not found');
        return { id: removed.id };
    },
};