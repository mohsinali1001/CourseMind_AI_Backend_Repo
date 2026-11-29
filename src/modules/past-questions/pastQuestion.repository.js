import { mapDbError } from '../../shared/utils/dbErrors.js';
import { runPaginatedQuery, buildSearchPattern } from '../../shared/utils/pagination.js';

const QUESTION_COLUMNS =
    'id, course_id, user_id, document_id, question_number, question_text, question_type, ' +
    'marks, paper_year, page_number, review_status, extraction_confidence, ' +
    'predicted_difficulty, difficulty_confidence, difficulty_model_version, created_at, updated_at';

const MAPPING_COLUMNS =
    'id, past_paper_question_id, topic_id, mapping_method, confidence, created_at';

/**
 * All reads/writes run as the logged-in user (`db` = per-request user client),
 * so Row Level Security from the schema applies:
 *   past_paper_questions        -> SELECT, INSERT, UPDATE, DELETE
 *   question_topic_mappings     -> SELECT, INSERT, DELETE
 *   documents                   -> SELECT
 * The service layer checks ownership before calling these methods.
 */
export const pastQuestionRepository = {
    async findManyByCourse(
        db,
        userId,
        courseId,
        filters
    ) {
        const { from, to, search, reviewStatus, paperYear, documentId } = filters;
        const pattern = buildSearchPattern(search);

        const buildQuery = () => {
            let query = db
                .from('past_paper_questions')
                .select(QUESTION_COLUMNS, { count: 'exact' })
                .eq('user_id', userId)
                .eq('course_id', courseId);

            if (pattern) query = query.ilike('question_text', pattern);
            if (reviewStatus) query = query.eq('review_status', reviewStatus);
            if (paperYear) query = query.eq('paper_year', paperYear);
            if (documentId) query = query.eq('document_id', documentId);
            if (filters.predicted_difficulty) {
                query = query.eq('predicted_difficulty', filters.predicted_difficulty);
            }

            // The id tiebreaker keeps pagination stable when sort values are equal.
            return query
                .order('paper_year', { ascending: false, nullsFirst: false })
                .order('page_number', { ascending: true, nullsFirst: false })
                .order('created_at', { ascending: false })
                .order('id', { ascending: true });
        };

        return runPaginatedQuery(buildQuery, { from, to });
    },

    async findById(db, id) {
        const { data, error } = await db
            .from('past_paper_questions')
            .select(QUESTION_COLUMNS)
            .eq('id', id)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    // Used by the service to confirm the document is a past paper in this course.
    async findDocumentById(db, id) {
        const { data, error } = await db
            .from('documents')
            .select('id, user_id, course_id, document_type, academic_year')
            .eq('id', id)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async create(db, payload) {
        const { data, error } = await db
            .from('past_paper_questions')
            .insert(payload)
            .select(QUESTION_COLUMNS)
            .single();
        if (error) throw mapDbError(error);
        return data;
    },

    async update(db, id, changes) {
        const { data, error } = await db
            .from('past_paper_questions')
            .update(changes)
            .eq('id', id)
            .select(QUESTION_COLUMNS)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async remove(db, id) {
        const { data, error } = await db
            .from('past_paper_questions')
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    // ---- question <-> topic mappings ----
    async findMappings(db, questionIds) {
        if (!questionIds || questionIds.length === 0) return [];
        const { data, error } = await db
            .from('question_topic_mappings')
            .select(MAPPING_COLUMNS)
            .in('past_paper_question_id', questionIds);
        if (error) throw mapDbError(error);
        return data ?? [];
    },

    async findMapping(db, questionId, topicId, userId) {
        const { data, error } = await db
            .from('question_topic_mappings')
            .select(`${MAPPING_COLUMNS}, user_id`)
            .eq('past_paper_question_id', questionId)
            .eq('topic_id', topicId)
            .eq('user_id', userId)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async createMapping(db, payload) {
        const { data, error } = await db
            .from('question_topic_mappings')
            .insert(payload)
            .select(MAPPING_COLUMNS)
            .single();
        if (error) throw mapDbError(error);
        return data;
    },

    async removeMappingById(db, id) {
        const { data, error } = await db
            .from('question_topic_mappings')
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async removeMapping(db, questionId, topicId) {
        const { data, error } = await db
            .from('question_topic_mappings')
            .delete()
            .eq('past_paper_question_id', questionId)
            .eq('topic_id', topicId)
            .select('id')
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },
};