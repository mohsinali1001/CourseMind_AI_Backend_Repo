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

    async readiness(req, res) {
        const data = await mlService.getReadiness(
            context(req),
            req.validated.params.courseId,
            req.validated.query
        );

        return sendSuccess(res, data);
    },

    async trainPerformance(req, res) {
        const data = await mlService.trainPerformance(req.validated.body);

        return sendSuccess(res, data, { status: 201 });
    },

    async performanceStatus(req, res) {
        const data = await mlService.getPerformanceStatus();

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
