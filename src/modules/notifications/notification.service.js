import { notificationRepository } from './notification.repository.js';
import { NotFoundError } from '../../shared/errors/index.js';

export const notificationService = {
    async list(ctx, limit = 30) {
        const [notifications, unreadCount] = await Promise.all([
            notificationRepository.findMany(ctx.db, ctx.user.id, limit),
            // Count all unread items, not only the ones on this page.
            notificationRepository.countUnread(ctx.db, ctx.user.id),
        ]);

        return {
            notifications,
            unread_count: unreadCount,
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