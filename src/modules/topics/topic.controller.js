import { topicService } from './topic.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

const context = (req) => ({ db: req.db, user: req.user });

export const topicController = {
    async list(req, res) {
        return sendSuccess(res, await topicService.list(context(req), req.validated.params.courseId));
    },
    async create(req, res) {
        const topic = await topicService.create(
            context(req), req.validated.params.courseId, req.validated.body
        );
        return sendSuccess(res, topic, { status: 201 });
    },
    async update(req, res) {
        return sendSuccess(
            res,
            await topicService.update(context(req), req.validated.params.id, req.validated.body)
        );
    },
    async remove(req, res) {
        return sendSuccess(res, await topicService.remove(context(req), req.validated.params.id));
    },

    async listPrerequisites(req, res) {
        return sendSuccess(
            res,
            await topicService.listPrerequisites(context(req), req.validated.params.courseId)
        );
    },
    async addPrerequisite(req, res) {
        const edge = await topicService.addPrerequisite(
            context(req), req.validated.params.courseId, req.validated.body
        );
        return sendSuccess(res, edge, { status: 201 });
    },
    async removePrerequisite(req, res) {
        return sendSuccess(
            res,
            await topicService.removePrerequisite(context(req), req.validated.params.id)
        );
    },
};