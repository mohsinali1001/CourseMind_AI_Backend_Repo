
import { DatabaseError } from '../../shared/errors/index.js';

export const aiActivityRepository = {
    async getPracticeSessions(db, userId, courseId, limit) {
        const { data, error } = await db
            .from('practice_sessions')
            .select(`
                id,
                topic_id,
                status,
                total_questions,
                correct_answers,
                accuracy_percentage,
                started_at,
                completed_at
            `)
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .order('started_at', { ascending: false })
            .limit(limit);

        if (error) throw new DatabaseError(error);

        return data || [];
    },

    async getCompletedTasks(db, userId, courseId, limit) {
        const { data, error } = await db
            .from('study_plan_items')
            .select(`
                id,
                topic_id,
                planned_date,
                task_type,
                estimated_minutes,
                status,
                done_at,
                created_at
            `)
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .eq('status', 'done')
            .order('done_at', { ascending: false })
            .limit(limit);

        if (error) throw new DatabaseError(error);

        return data || [];
    },

    async getTopicNames(db, userId, courseId, topicIds) {
        if (!topicIds.length) return [];

        const { data, error } = await db
            .from('syllabus_topics')
            .select('id, title')
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .in('id', topicIds);

        if (error) throw new DatabaseError(error);

        return data || [];
    },
};
