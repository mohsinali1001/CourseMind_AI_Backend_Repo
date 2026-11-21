import { notificationRepository } from './notification.repository.js';
import { NotFoundError } from '../../shared/errors/index.js';

export const notificationService = {
    async list(ctx, limit = 30) {
        const notifications = await notificationRepository.findMany(
            ctx.db,
            ctx.user.id,
            limit
        );

        return {
            notifications,
            unread_count: notifications.filter(
                item => !item.is_read
            ).length,
        };
    },

    async markRead(ctx, notificationId) {
        const notification = await notificationRepository.markRead(
            ctx.db,
            ctx.user.id,
            notificationId
        );

        if (!notification) {
            throw new NotFoundError('Notification not found');
        }

        return notification;
    },
};