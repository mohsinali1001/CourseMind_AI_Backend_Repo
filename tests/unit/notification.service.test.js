import { describe, it, expect, vi, beforeEach } from 'vitest';

const repo = vi.hoisted(() => ({
    findMany: vi.fn(),
    countUnread: vi.fn(),
    markRead: vi.fn(),
}));

vi.mock('../../src/modules/notifications/notification.repository.js', () => ({
    notificationRepository: repo,
}));

import { notificationService } from '../../src/modules/notifications/notification.service.js';
import { NotFoundError } from '../../src/shared/errors/index.js';

const ctx = { db: { tag: 'db' }, user: { id: 'user-1' } };

describe('notificationService', () => {
    beforeEach(() => {
        repo.findMany.mockReset();
        repo.countUnread.mockReset();
        repo.markRead.mockReset();
    });

    it('returns the page of notifications and the TOTAL unread count', async () => {
        repo.findMany.mockResolvedValue([{ id: 'a', is_read: true }]);
        repo.countUnread.mockResolvedValue(7); // more unread exist than fit on the page

        const result = await notificationService.list(ctx, 1);

        expect(result).toEqual({
            notifications: [{ id: 'a', is_read: true }],
            unread_count: 7,
        });
        expect(repo.findMany).toHaveBeenCalledWith(ctx.db, 'user-1', 1);
        expect(repo.countUnread).toHaveBeenCalledWith(ctx.db, 'user-1');
    });

    it('defaults the page size to 30', async () => {
        repo.findMany.mockResolvedValue([]);
        repo.countUnread.mockResolvedValue(0);

        await notificationService.list(ctx);

        expect(repo.findMany).toHaveBeenCalledWith(ctx.db, 'user-1', 30);
    });

    it('marks a notification as read for the current user only', async () => {
        repo.markRead.mockResolvedValue({ id: 'n1', is_read: true });

        const result = await notificationService.markRead(ctx, 'n1');

        expect(result).toEqual({ id: 'n1', is_read: true });
        expect(repo.markRead).toHaveBeenCalledWith(ctx.db, 'user-1', 'n1');
    });

    it('throws NotFound when the notification is missing or belongs to someone else', async () => {
        repo.markRead.mockResolvedValue(null);

        await expect(notificationService.markRead(ctx, 'n1')).rejects.toThrow(NotFoundError);
    });
});
