
import { analyticsService } from './analytics.service.js';
import { sendSuccess } from '../../shared/utils/response.js';


const context = (req) => ({
    db: req.db,
    user: req.user
});


export const analyticsController = {

    async paperInsights(req, res) {

        const data = await analyticsService.getPaperInsights(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },


    async knowledgeMap(req, res) {

        const data = await analyticsService.getKnowledgeMap(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },


    async topicKnowledge(req, res) {

        const data = await analyticsService.getTopicKnowledge(
            context(req),
            req.validated.params.courseId,
            req.validated.params.topicId,
            req.validated.query
        );

        return sendSuccess(res, data);
    },


    async evidence(req, res) {

        const data = await analyticsService.getEvidence(
            context(req),
            req.validated.params.courseId,
            req.validated.params.topicId
        );

        return sendSuccess(res, data);
    },


    async priority(req, res) {

        const data = await analyticsService.getPriority(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },


    async getWeights(req, res) {

        const data = await analyticsService.getWeights(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },


    async updateWeights(req, res) {

        const data = await analyticsService.updateWeights(
            context(req),
            req.validated.params.courseId,
            req.validated.body
        );

        return sendSuccess(res, data);
    },


    async materialSuggestions(req, res) {

        const data = await analyticsService.getMaterialSuggestions(
            context(req),
            req.validated.params.courseId,
            req.validated.params.topicId,
            req.validated.query.limit
        );

        return sendSuccess(res, data);
    },


    async createMaterialLink(req, res) {

        const data = await analyticsService.createMaterialLink(
            context(req),
            req.validated.params.courseId,
            req.validated.params.topicId,
            req.validated.body
        );

        return sendSuccess(
            res,
            data,
            { status: 201 }
        );
    },


    async coverage(req, res) {

        const data = await analyticsService.getCoverage(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },


    async gaps(req, res) {

        const data = await analyticsService.getGaps(
            context(req),
            req.validated.params.courseId
        );

        return sendSuccess(res, data);
    },

};
