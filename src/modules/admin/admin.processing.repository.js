
import { supabaseAdmin } from '../../config/supabase.js';
import { DatabaseError } from '../../shared/errors/index.js';

export const adminProcessingRepository = {
    async getJobCounts() {
        const statuses = [
            'queued',
            'processing',
            'completed',
            'failed',
        ];

        const results = {};

        for (const status of statuses) {
            const { count, error } = await supabaseAdmin
                .from('processing_jobs')
                .select('id', { count: 'exact', head: true })
                .eq('status', status);

            if (error) throw new DatabaseError(error);

            results[status] = count || 0;
        }

        return results;
    },

    async getRecentFailures(limit = 20) {
        const { data, error } = await supabaseAdmin
            .from('processing_jobs')
            .select(`
                id,
                document_id,
                course_id,
                user_id,
                job_type,
                status,
                attempts,
                max_attempts,
                last_error,
                created_at,
                updated_at
            `)
            .eq('status', 'failed')
            .order('updated_at', { ascending: false })
            .limit(limit);

        if (error) throw new DatabaseError(error);

        return data || [];
    },

    async getOldestQueuedJob() {
        const { data, error } = await supabaseAdmin
            .from('processing_jobs')
            .select('created_at')
            .eq('status', 'queued')
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

        if (error) throw new DatabaseError(error);

        return data?.created_at || null;
    },
};
