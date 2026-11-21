
import { DatabaseError } from '../../shared/errors/index.js';

export const notificationRepository = {
    async findMany(db, userId, limit = 30) {
        const { data, error } = await db
            .from('notifications')
            .select(`
                id,
                document_id,
                notification_type,
                title,
                message,
                is_read,
                read_at,
                metadata,
                created_at
            `)
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) throw new DatabaseError(error);

        return data || [];
    },

    async countUnread(db, userId) {
        const { count, error } = await db
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('is_read', false);

        if (error) throw new DatabaseError(error);

        return count || 0;
    },

    async markRead(db, userId, notificationId) {
        const { data, error } = await db
            .from('notifications')
            .update({
                is_read: true,
                read_at: new Date().toISOString(),
            })
            .eq('id', notificationId)
            .eq('user_id', userId)
            .select('*')
            .maybeSingle();

        if (error) throw new DatabaseError(error);

        return data;
    },
};
