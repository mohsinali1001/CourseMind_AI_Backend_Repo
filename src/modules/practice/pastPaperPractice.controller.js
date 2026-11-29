
import { sendSuccess } from '../../shared/utils/response.js';

import {
    pastPaperPracticeService,
} from './pastPaperPractice.service.js';


export const pastPaperPracticeController = {

    async listQuestions(req, res) {
        const data = await pastPaperPracticeService.listQuestions(
            {
                db: req.db,
                user: req.user,
            },
            req.validated.params.id,
            req.validated.query
        );

        return sendSuccess(res, data);
    },


    async startSession(req, res) {
        const data = await pastPaperPracticeService.startSession(
            {
                db: req.db,
                user: req.user,
            },
            req.validated.params.id,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },


    async submitAnswer(req, res) {
        const data = await pastPaperPracticeService.submitAnswer(
            {
                db: req.db,
                user: req.user,
            },
            req.validated.params.id,
            req.validated.params.sessionId,
            req.validated.body
        );

        return sendSuccess(res, data, { status: 201 });
    },

};
