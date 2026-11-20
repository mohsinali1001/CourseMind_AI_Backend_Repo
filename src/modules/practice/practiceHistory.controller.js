
import { sendSuccess } from '../../shared/utils/response.js';

import {
    practiceHistoryService,
} from './practiceHistory.service.js';


export const practiceHistoryController = {

    // ==========================================
    // Task 11.1: Attempt History
    // ==========================================

    async getAttemptHistory(req, res) {
        const data = await practiceHistoryService.getAttemptHistory(
            {
                db: req.db,
                user: req.user,
            },
            req.validated.params.id,
            req.validated.query
        );

        return sendSuccess(res, data);
    },


    // ==========================================
    // Task 11.2: Incorrect Questions
    // ==========================================

    async getIncorrectQuestions(req, res) {
        const data = await practiceHistoryService.getIncorrectQuestions(
            {
                db: req.db,
                user: req.user,
            },
            req.validated.params.id,
            req.validated.query
        );

        return sendSuccess(res, data);
    },

};
