import { supabaseAdmin } from '../../config/supabase.js';
import { logger } from '../../config/logger.js';
import { DatabaseError } from '../../shared/errors/index.js';
import { runPaginatedQuery, buildSearchPattern } from '../../shared/utils/pagination.js';

const PROFILE_COLUMNS =
    'id, full_name, role, avatar_url, created_at, account_status, suspended_at, suspended_reason';
const ADMIN_PROFILE_COLUMNS = `${PROFILE_COLUMNS}, suspended_by`;
const COURSE_COLUMNS =
    'id, user_id, title, course_code, description, semester, created_at, updated_at';

export const adminRepository = {
    async countProfiles(db, { role, since } = {}) {
        let query = db.from('profiles').select('id', { count: 'exact', head: true });
        if (role) query = query.eq('role', role);
        if (since) query = query.gte('created_at', since);

        const { count, error } = await query;
        if (error) throw new DatabaseError(error);
        return count ?? 0;
    },

    async countCourses(db, { since } = {}) {
        let query = db.from('courses').select('id', { count: 'exact', head: true });
        if (since) query = query.gte('created_at', since);

        const { count, error } = await query;
        if (error) throw new DatabaseError(error);
        return count ?? 0;
    },

    async countByCourseIds(table, courseIds) {
        if (!courseIds.length) return new Map();

        const counts = await Promise.all(
            courseIds.map(async (courseId) => {
                const { count, error } = await supabaseAdmin
                    .from(table)
                    .select('id', { count: 'exact', head: true })
                    .eq('course_id', courseId);
                if (error) throw new DatabaseError(error);
                return [courseId, count ?? 0];
            })
        );

        return new Map(counts);
    },

    async findProfiles(db, { from, to, search }) {
        const pattern = buildSearchPattern(search);

        const buildQuery = () => {
            let query = db.from('profiles').select(PROFILE_COLUMNS, { count: 'exact' });
            if (pattern) query = query.ilike('full_name', pattern);
            return query.order('created_at', { ascending: false }).order('id', { ascending: true });
        };

        return runPaginatedQuery(buildQuery, { from, to });
    },

    async findProfilesByIds(db, ids) {
        const { data, error } = await db
            .from('profiles')
            .select('id, full_name')
            .in('id', ids);

        if (error) throw new DatabaseError(error);
        return data ?? [];
    },

    async findCourses(db, { from, to, search }) {
        const pattern = buildSearchPattern(search);

        const buildQuery = () => {
            let query = db.from('courses').select(COURSE_COLUMNS, { count: 'exact' });
            if (pattern) {
                query = query.or(`title.ilike.${pattern},course_code.ilike.${pattern}`);
            }
            return query.order('created_at', { ascending: false }).order('id', { ascending: true });
        };

        return runPaginatedQuery(buildQuery, { from, to });
    },

    /**
     * Emails live in auth.users, which only the Auth Admin API can read.
     * Returns null instead of throwing so one failed lookup cannot break a whole list.
     */
    /** One profile, read with the service role (admins act on other users). */
    async findProfileById(userId) {
        const { data, error } = await supabaseAdmin
            .from('profiles')
            .select(ADMIN_PROFILE_COLUMNS)
            .eq('id', userId)
            .maybeSingle();

        if (error) throw new DatabaseError(error);
        return data;
    },

    /** N-01: write the suspension fields (service role only). */
    async setAccountStatus(userId, changes) {
        const { data, error } = await supabaseAdmin
            .from('profiles')
            .update(changes)
            .eq('id', userId)
            .select(ADMIN_PROFILE_COLUMNS)
            .maybeSingle();

        if (error) throw new DatabaseError(error);
        return data;
    },

    /**
     * N-01: block (or allow) new sign-ins and token refreshes in Supabase Auth.
     * The profile flag blocks existing access tokens; this blocks new ones.
     */
    async setAuthBan(userId, banned) {
        const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
            ban_duration: banned ? '876000h' : 'none',
        });

        if (error) throw error;
    },

    async findAuthUserById(userId) {
        const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
        if (error) {
            logger.warn({ userId, message: error.message }, 'Could not load auth user');
            return null;
        }
        return data?.user ?? null;
    },
};