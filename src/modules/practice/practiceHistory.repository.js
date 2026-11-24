
import { supabaseAdmin } from '../../config/supabase.js';
import { DatabaseError } from '../../shared/errors/index.js';


function throwIfError(error) {
    if (error) throw new DatabaseError(error);
}


export const practiceHistoryRepository = {

    // ==========================================
    // Get sessions belonging to a user/course
    // ==========================================

    async findSessionsByCourse(db, userId, courseId) {
        const { data, error } = await db
            .from('practice_sessions')
            .select(
                'id, course_id, user_id, topic_id, status, total_questions, ' +
                'correct_answers, accuracy_percentage, started_at, completed_at'
            )
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .order('started_at', { ascending: false });

        throwIfError(error);

        return data || [];
    },


    // ==========================================
    // Get attempts for selected sessions
    // ==========================================

    async findAttempts(db, userId, sessionIds, {
        incorrectOnly = false,
        from = 0,
        to = 19,
    } = {}) {
        if (!sessionIds.length) {
            return {
                rows: [],
                total: 0,
            };
        }

        let query = db
            .from('practice_attempts')
            .select(
                'id, session_id, question_id, selected_option_id, user_id, ' +
                'is_correct, response_time_seconds, answered_at',
                { count: 'exact' }
            )
            .eq('user_id', userId)
            .in('session_id', sessionIds);

        if (incorrectOnly) {
            query = query.eq('is_correct', false);
        }

        const { data, error, count } = await query
            .order('answered_at', { ascending: false })
            .range(from, to);

        throwIfError(error);

        return {
            rows: data || [],
            total: count || 0,
        };
    },


    // ==========================================
    // Get question information
    // ==========================================

    async findQuestion(db, questionId, userId, courseId) {
        const { data, error } = await db
            .from('generated_questions')
            .select(
                'id, course_id, user_id, topic_id, source_document_id, ' +
                'question_text, explanation, difficulty, created_at'
            )
            .eq('id', questionId)
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .maybeSingle();

        throwIfError(error);

        return data;
    },


    // ==========================================
    // Get topic title
    // ==========================================

    async findTopic(db, topicId, userId, courseId) {
        if (!topicId) return null;

        const { data, error } = await db
            .from('syllabus_topics')
            .select('id, title')
            .eq('id', topicId)
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .maybeSingle();

        throwIfError(error);

        return data;
    },


    // ==========================================
    // Get selected answer
    // ==========================================

    async findSelectedOption(db, optionId, questionId) {
        if (!optionId) return null;

        const client = supabaseAdmin || db;
        const { data, error } = await client
            .from('question_options')
            .select('id, question_id, option_text')
            .eq('id', optionId)
            .eq('question_id', questionId)
            .maybeSingle();

        throwIfError(error);

        return data;
    },


    // ==========================================
    // Get correct answer
    // ==========================================

    async findCorrectOption(db, questionId) {
        // Students (authenticated role) do not have SELECT privilege on is_correct.
        // Use supabaseAdmin (trusted service_role) to retrieve the correct option.
        const client = supabaseAdmin || db;
        const { data, error } = await client
            .from('question_options')
            .select('id, question_id, option_text')
            .eq('question_id', questionId)
            .eq('is_correct', true)
            .limit(1)
            .maybeSingle();

        throwIfError(error);

        return data;
    },

};
