import { adminService } from './admin.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

export const adminController = {
    async stats(req, res) {
        const stats = await adminService.getStats(req.db);
        return sendSuccess(res, stats);
    },

    async users(req, res) {
        const { users, meta } = await adminService.listUsers(req.db, req.validated.query);
        return sendSuccess(res, users, { meta });
    },

    async courses(req, res) {
        const { courses, meta } = await adminService.listCourses(req.db, req.validated.query);
        return sendSuccess(res, courses, { meta });
    },
    async suspendUser(req, res) {
        const data = await adminService.suspendUser(
            req.user,
            req.validated.params.id,
            req.validated.body
        );
        return sendSuccess(res, data);
    },

    async restoreUser(req, res) {
        const data = await adminService.restoreUser(
            req.user,
            req.validated.params.id
        );
        return sendSuccess(res, data);
    },

    async processingMonitor(req, res) {
    const data = await adminService.getProcessingMonitor();
    return sendSuccess(res, data);
},
};