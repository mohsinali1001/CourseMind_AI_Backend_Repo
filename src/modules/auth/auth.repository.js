import { DatabaseError } from '../../shared/errors/index.js';
import { supabaseAdmin } from '../../config/supabase.js';
const PROFILE_COLUMNS =
    'id, full_name, role, avatar_url, program, semester, preferred_language, account_status, created_at, updated_at';

export const authRepository = {
    async findProfileById(db, id) {
        const { data, error } = await db
            .from('profiles')
            .select(PROFILE_COLUMNS)
            .eq('id', id)
            .maybeSingle();

        if (error) throw new DatabaseError(error);
        return data;
    },

    async updateProfile(db, id, changes) {
        const { data, error } = await db
            .from('profiles')
            .update(changes)
            .eq('id', id)
            .select(PROFILE_COLUMNS)
            .maybeSingle();

        if (error) throw new DatabaseError(error);
        return data;
    },
    async getUserDocumentPaths(userId) {
    const { data, error } = await supabaseAdmin
        .from('documents')
        .select('storage_bucket, storage_path')
        .eq('user_id', userId);

    if (error) throw new DatabaseError(error);

    return data || [];
},
};