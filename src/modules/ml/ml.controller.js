import { mlService } from './ml.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

const context = (req) => ({
    db: req.db,
    user: req.user,
});

export const mlController = {
    async train(req, res) {
        const data = await mlService.trainTopicClassifier(
            context(req),
            req.validated.params.courseId,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },

    async status(req, res) {
        const data = await mlService.getStatus(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },

    async trainDifficulty(req, res) {
        const data = await mlService.trainDifficulty(
            context(req),
            req.validated.params.courseId,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },

    async difficultyStatus(req, res) {
        const data = await mlService.getDifficultyStatus(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },

    async predictDifficulty(req, res) {
        const data = await mlService.predictDifficulty(
            context(req),
            req.validated.params.courseId,
            req.validated.body
        );

        return sendSuccess(res, data);
    },

    async classify(req, res) {
        const data = await mlService.classifyQuestions(
            context(req),
            req.validated.params.courseId,
            req.validated.body
        );

        return sendSuccess(res, data);
    },
};
