import { pastQuestionService } from './pastQuestion.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

const context = (req) => ({ db: req.db, user: req.user });

export const pastQuestionController = {
    async list(req, res) {
        const { questions, meta } = await pastQuestionService.list(
            context(req), req.validated.params.courseId, req.validated.query
        );
        return sendSuccess(res, questions, { meta });
    },
    async create(req, res) {
        const question = await pastQuestionService.create(
            context(req), req.validated.params.courseId, req.validated.body
        );
        return sendSuccess(res, question, { status: 201 });
    },
    async update(req, res) {
        return sendSuccess(
            res,
            await pastQuestionService.update(context(req), req.validated.params.id, req.validated.body)
        );
    },
    async remove(req, res) {
        return sendSuccess(res, await pastQuestionService.remove(context(req), req.validated.params.id));
    },
    async mapTopic(req, res) {
        const mapping = await pastQuestionService.mapTopic(
            context(req), req.validated.params.id, req.validated.body.topic_id
        );
        return sendSuccess(res, mapping, { status: 201 });
    },
    async unmapTopic(req, res) {
        const { id, topicId } = req.validated.params;
        return sendSuccess(res, await pastQuestionService.unmapTopic(context(req), id, topicId));
    },
    async confirmTopicMapping(req, res) {
        const { id, topicId } = req.validated.params;
        return sendSuccess(res, await pastQuestionService.confirmTopicMapping(context(req), id, topicId));
    },
};