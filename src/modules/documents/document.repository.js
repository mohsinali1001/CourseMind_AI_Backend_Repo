import { supabaseAdmin } from '../../config/supabase.js';
import { mapDbError } from '../../shared/utils/dbErrors.js';
import { runPaginatedQuery } from '../../shared/utils/pagination.js';

const BUCKET = 'course-documents';
const PUBLIC_COLUMNS =
    'id, course_id, user_id, title, original_filename, document_type, file_size_bytes, ' +
    'academic_year, page_count, status, processing_error, uploaded_at, processed_at, created_at';

export const documentRepository = {
    // ---- reads: run as the user (RLS applies) ----
    async findManyByCourse(db, userId, courseId, { from, to, search, documentType, status }) {
        const buildQuery = () => {
            let q = db
                .from('documents')
                .select(PUBLIC_COLUMNS, { count: 'exact' })
                .eq('user_id', userId)
                .eq('course_id', courseId);
            if (search) q = q.ilike('title', search);
            if (documentType) q = q.eq('document_type', documentType);
            if (status) q = q.eq('status', status);
            return q.order('created_at', { ascending: false }).order('id', { ascending: true });
        };
        return runPaginatedQuery(buildQuery, { from, to });
    },

    // storage_path is included for internal use; the service strips it before responding.
    async findById(db, id) {
        const { data, error } = await db
            .from('documents')
            .select(`${PUBLIC_COLUMNS}, storage_path`)
            .eq('id', id)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async findByHash(db, userId, courseId, hash) {
        const { data, error } = await db
            .from('documents')
            .select('id')
            .eq('user_id', userId)
            .eq('course_id', courseId)
            .eq('file_hash', hash)
            .limit(1)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    // ---- writes: service role. The service MUST check ownership first. ----
    async insert(payload) {
        const { data, error } = await supabaseAdmin
            .from('documents')
            .insert(payload)
            .select(PUBLIC_COLUMNS)
            .single();
        if (error) throw mapDbError(error);
        return data;
    },

    async update(id, changes) {
        const { data, error } = await supabaseAdmin
            .from('documents')
            .update(changes)
            .eq('id', id)
            .select(PUBLIC_COLUMNS)
            .maybeSingle();
        if (error) throw mapDbError(error);
        return data;
    },

    async remove(id) {
        const { error } = await supabaseAdmin.from('documents').delete().eq('id', id);
        if (error) throw mapDbError(error);
    },

    async insertJob(payload) {
        const { error } = await supabaseAdmin.from('processing_jobs').insert(payload);
        if (error) throw mapDbError(error);
    },

    // ---- storage ----
    async uploadFile(path, buffer) {
        const { error } = await supabaseAdmin.storage
            .from(BUCKET)
            .upload(path, buffer, { contentType: 'application/pdf', upsert: false });
        if (error) throw error;
    },

    async removeFile(path) {
        const { error } = await supabaseAdmin.storage.from(BUCKET).remove([path]);
        if (error) throw error;
    },

    async signedUrl(path, filename, seconds = 60) {
        const { data, error } = await supabaseAdmin.storage
            .from(BUCKET)
            .createSignedUrl(path, seconds, { download: filename });
        if (error) throw error;
        return data.signedUrl;
    },
};