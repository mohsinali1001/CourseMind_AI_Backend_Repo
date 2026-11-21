import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { supabaseAdmin } from '../../src/config/supabase.js';

const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();

async function seedNotification(userId, over = {}) {
    const { data, error } = await supabaseAdmin
        .from('notifications')
        .insert({
            user_id: userId,
            notification_type: 'document_ready',
            title: `Ready ${runId}`,
            message: 'Your document has been processed.',
            ...over,
        })
        .select('*')
        .single();

    if (error) throw new Error(`seedNotification: ${error.message}`);
    return data;
}

const readRow = async (id) => {
    const { data } = await supabaseAdmin
        .from('notifications')
        .select('is_read, read_at')
        .eq('id', id)
        .single();
    return data;
};

describe('Notifications: authentication', () => {
    it('GET /notifications requires a token', async () => {
        const res = await api.get(`${BASE}/notifications`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('PATCH /notifications/:id/read requires a token', async () => {
        const res = await api.patch(`${BASE}/notifications/${randomUUID()}/read`);

        expect(res.status).toBe(401);
    });
});

describe('Notifications: validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'notif-validation' });
    });

    it.each([['0'], ['101'], ['abc'], ['-5'], ['1.5']])(
        'rejects limit=%s',
        async (limit) => {
            const res = await api
                .get(`${BASE}/notifications`)
                .query({ limit })
                .set(authHeader(user.accessToken));

            expect(res.status).toBe(400);
            expect(res.body.error.code).toBe('VALIDATION_ERROR');
        }
    );

    it('rejects unknown query parameters', async () => {
        const res = await api
            .get(`${BASE}/notifications`)
            .query({ foo: 'bar' })
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects a notification id that is not a UUID', async () => {
        const res = await api
            .patch(`${BASE}/notifications/not-a-uuid/read`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('Notifications: list and mark as read', () => {
    let owner;
    let other;
    let oldest;
    let middle;
    let newest;
    let othersNotification;

    beforeAll(async () => {
        owner = await createTestUser({ label: 'notif-owner' });
        other = await createTestUser({ label: 'notif-other' });

        oldest = await seedNotification(owner.id, {
            title: `Oldest ${runId}`,
            created_at: minutesAgo(30),
        });
        middle = await seedNotification(owner.id, {
            title: `Middle ${runId}`,
            notification_type: 'document_failed',
            message: 'Processing failed.',
            created_at: minutesAgo(20),
            is_read: true,
            read_at: minutesAgo(10),
        });
        newest = await seedNotification(owner.id, {
            title: `Newest ${runId}`,
            created_at: minutesAgo(5),
        });

        othersNotification = await seedNotification(other.id, {
            title: `Secret ${runId}`,
        });
    });

    it('returns only my notifications, newest first, with the expected fields', async () => {
        const res = await api
            .get(`${BASE}/notifications`)
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const { notifications } = res.body.data;

        expect(notifications.map((n) => n.id)).toEqual([
            newest.id,
            middle.id,
            oldest.id,
        ]);

        expect(notifications[0]).toEqual(
            expect.objectContaining({
                id: newest.id,
                notification_type: 'document_ready',
                title: `Newest ${runId}`,
                is_read: false,
                read_at: null,
            })
        );
        expect(notifications[1].notification_type).toBe('document_failed');
        expect(notifications[1].is_read).toBe(true);
    });

    it('never shows another user\'s notifications', async () => {
        const res = await api
            .get(`${BASE}/notifications`)
            .set(authHeader(owner.accessToken));

        expect(JSON.stringify(res.body)).not.toContain(`Secret ${runId}`);

        const theirs = await api
            .get(`${BASE}/notifications`)
            .set(authHeader(other.accessToken));

        expect(theirs.body.data.notifications).toHaveLength(1);
        expect(theirs.body.data.notifications[0].id).toBe(othersNotification.id);
    });

    it('counts unread notifications', async () => {
        const res = await api
            .get(`${BASE}/notifications`)
            .set(authHeader(owner.accessToken));

        expect(res.body.data.unread_count).toBe(2);
    });

    it('respects limit but still reports the total unread count', async () => {
        const res = await api
            .get(`${BASE}/notifications`)
            .query({ limit: 1 })
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.notifications).toHaveLength(1);
        expect(res.body.data.notifications[0].id).toBe(newest.id);
        // two unread exist, even though only one is on this page
        expect(res.body.data.unread_count).toBe(2);
    });

    it('returns an empty list for a user with no notifications', async () => {
        const fresh = await createTestUser({ label: 'notif-empty' });

        const res = await api
            .get(`${BASE}/notifications`)
            .set(authHeader(fresh.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ notifications: [], unread_count: 0 });
    });

    it('cannot mark someone else\'s notification as read', async () => {
        const res = await api
            .patch(`${BASE}/notifications/${othersNotification.id}/read`)
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');

        const row = await readRow(othersNotification.id);
        expect(row.is_read).toBe(false);
        expect(row.read_at).toBeNull();
    });

    it('returns 404 for a notification that does not exist', async () => {
        const res = await api
            .patch(`${BASE}/notifications/${randomUUID()}/read`)
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('marks a notification as read and lowers the unread count', async () => {
        const res = await api
            .patch(`${BASE}/notifications/${oldest.id}/read`)
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.id).toBe(oldest.id);
        expect(res.body.data.is_read).toBe(true);
        expect(res.body.data.read_at).toBeTruthy();

        const row = await readRow(oldest.id);
        expect(row.is_read).toBe(true);
        expect(row.read_at).toBeTruthy();

        const list = await api
            .get(`${BASE}/notifications`)
            .set(authHeader(owner.accessToken));

        expect(list.body.data.unread_count).toBe(1);
    });

    it('marking an already-read notification again is harmless', async () => {
        const res = await api
            .patch(`${BASE}/notifications/${oldest.id}/read`)
            .set(authHeader(owner.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.is_read).toBe(true);
    });

    it('does not touch my other notifications when one is marked read', async () => {
        const row = await readRow(newest.id);

        expect(row.is_read).toBe(false);
    });
});
