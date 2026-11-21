import { notificationService } from './notification.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

export const notificationController = {
    async list(req, res) {
        const data = await notificationService.list(
            { db: req.db, user: req.user },
            req.validated.query.limit
        );

        return sendSuccess(res, data);
    },

    async markRead(req, res) {
        const data = await notificationService.markRead(
            { db: req.db, user: req.user },
            req.validated.params.id
        );

        return sendSuccess(res, data);
    },
};