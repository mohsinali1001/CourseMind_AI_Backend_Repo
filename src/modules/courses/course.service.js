
import { courseRepository } from './course.repository.js';
import { ROLES } from '../../shared/constants/roles.js';
import { NotFoundError } from '../../shared/errors/index.js';
import { getPagination, buildPaginationMeta } from '../../shared/utils/pagination.js';

/**
 * Defence in depth: Row Level Security already hides other users' courses,
 * and this check enforces the same rule in application code.
 * Student data (GET /courses/:id, documents, AI, practice, ML, analytics,
 * topics, past-questions) is strictly owner-only via getOwned(); admins use
 * only /admin/*. A missing course and a foreign course (or non-owner admin
 * request) look identical (404), so ids cannot be probed or forwarded to AI.
 */
async function getAccessibleCourse({ db, user }, courseId) {
    const course = await courseRepository.findById(db, courseId);
    const canAccess = course && (course.user_id === user.id || user.role === ROLES.ADMIN);

    if (!canAccess) throw new NotFoundError('Course not found');
    return course;
}

export const courseService = {
    async list({ db, user }, query) {
        const { page, limit, from, to } = getPagination(query);

        const { rows, total } = await courseRepository.findManyByUser(db, user.id, {
            from,
            to,
            search: query.search,
            sortBy: query.sort_by,
            order: query.order,
        });

        return {
            courses: rows,
            meta: buildPaginationMeta({ page, limit, total }),
        };
    },

    async getById(ctx, courseId) {
        return getAccessibleCourse(ctx, courseId);
    },

    async getOwned(ctx, courseId) {
        const course = await getAccessibleCourse(ctx, courseId);

        if (course.user_id !== ctx.user.id) {
            throw new NotFoundError('Course not found');
        }

        return course;
    },

    async create({ db, user }, data) {
        return courseRepository.create(db, { ...data, user_id: user.id });
    },

    async update(ctx, courseId, changes) {
        await getAccessibleCourse(ctx, courseId);

        const updated = await courseRepository.update(ctx.db, courseId, changes);
        if (!updated) throw new NotFoundError('Course not found');
        return updated;
    },

    async remove(ctx, courseId) {
        await getAccessibleCourse(ctx, courseId);

        const removed = await courseRepository.remove(ctx.db, courseId);
        if (!removed) throw new NotFoundError('Course not found');
        return { id: removed.id };
    },
};
