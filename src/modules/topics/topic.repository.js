import { mapDbError } from '../../shared/utils/dbErrors.js';

const TOPIC_COLUMNS =
    'id, course_id, user_id, source_document_id, parent_topic_id, title, description, ' +
    'position, source_page_start, source_page_end, origin, reviewed, created_at, updated_at';
const PREREQ_COLUMNS = 'id, course_id, topic_id, prerequisite_topic_id, created_at';

export const topicRepository = {
    async findManyByCourse(db, userId, courseId) {
        const { data, error } = await db
            .from('syllabus_topics')
            .select(TOPIC_COLUMNS)
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .order('position', { ascending: true })
            .order('created_at', { ascending: true })
            .limit(1000);
        if (error) throw mapDbError(error);
        return data;
    },

    async findById(db, id) {
        const { data, error } = await db
            .from('syllabus_topics')
            .select(TOPIC_COLUMNS)
            .eq('id', id)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async create(db, payload) {
        const { data, error } = await db
            .from('syllabus_topics')
            .insert(payload)
            .select(TOPIC_COLUMNS)
            .single();
        if (error) throw mapDbError(error);
        return data;
    },

    async update(db, id, changes) {
        const { data, error } = await db
            .from('syllabus_topics')
            .update(changes)
            .eq('id', id)
            .select(TOPIC_COLUMNS)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async remove(db, id) {
        const { data, error } = await db
            .from('syllabus_topics')
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },
};

export const prerequisiteRepository = {
    async findManyByCourse(db, userId, courseId) {
        const { data, error } = await db
            .from('topic_prerequisites')
            .select(PREREQ_COLUMNS)
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .limit(5000);
        if (error) throw mapDbError(error);
        return data;
    },

    async findById(db, id) {
        const { data, error } = await db
            .from('topic_prerequisites')
            .select(`${PREREQ_COLUMNS}, user_id`)
            .eq('id', id)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async create(db, payload) {
        const { data, error } = await db
            .from('topic_prerequisites')
            .insert(payload)
            .select(PREREQ_COLUMNS)
            .single();
        if (error) throw mapDbError(error);
        return data;
    },

    async remove(db, id) {
        const { data, error } = await db
            .from('topic_prerequisites')
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },
};