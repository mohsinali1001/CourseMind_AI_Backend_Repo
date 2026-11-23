import { authService } from './auth.service.js';
import { sendSuccess } from '../../shared/utils/response.js';

export const authController = {
    async register(req, res) {
        const result = await authService.register(req.validated.body);
        return sendSuccess(res, result, { status: 201 });
    },

    async login(req, res) {
        const result = await authService.login(req.validated.body);
        return sendSuccess(res, result);
    },

    async refresh(req, res) {
        const result = await authService.refresh(req.validated.body);
        return sendSuccess(res, result);
    },

    async logout(req, res) {
        await authService.logout(req.accessToken);
        return sendSuccess(res, { message: 'Logged out successfully' });
    },

    async me(req, res) {
        const user = authService.getCurrentUser(req.user);
        return sendSuccess(res, { user });
    },

    async updateMe(req, res) {
        const user = await authService.updateProfile(
            { db: req.db, user: req.user },
            req.validated.body
        );
        return sendSuccess(res, { user });
    },

    async forgotPassword(req, res) {
        const result = await authService.forgotPassword(req.validated.body);
        return sendSuccess(res, result);
    },

    async resetPassword(req, res) {
        const result = await authService.resetPassword(req.validated.body);
        return sendSuccess(res, result);
    },

async deleteMe(req, res) {
    const result = await authService.deleteAccount({
        db: req.db,
        user: req.user,
    });

    return sendSuccess(res, result);
},
};

