import { courseService } from './course.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

const context = (req) => ({ db: req.db, user: req.user });

export const courseController = {
    async list(req, res) {
        const { courses, meta } = await courseService.list(context(req), req.validated.query);
        return sendSuccess(res, courses, { meta });
    },

    async getById(req, res) {
        const course = await courseService.getOwned(context(req), req.validated.params.id);
        return sendSuccess(res, course);
    },

    async create(req, res) {
        const course = await courseService.create(context(req), req.validated.body);
        return sendSuccess(res, course, { status: 201 });
    },

    async update(req, res) {
        const course = await courseService.update(
            context(req),
            req.validated.params.id,
            req.validated.body
        );
        return sendSuccess(res, course);
    },

    async remove(req, res) {
        const result = await courseService.remove(context(req), req.validated.params.id);
        return sendSuccess(res, result);
    },
};