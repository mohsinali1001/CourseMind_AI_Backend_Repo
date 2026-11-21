
import { DatabaseError } from '../../shared/errors/index.js';
import { runPaginatedQuery, buildSearchPattern } from '../../shared/utils/pagination.js';

const TABLE = 'courses';

const COLUMNS =
    'id, user_id, title, course_code, description, semester, exam_date, hours_per_day, created_at, updated_at';

export const courseRepository = {
    async findManyByUser(db, userId, { from, to, search, sortBy, order }) {
        const pattern = buildSearchPattern(search);

        const buildQuery = () => {
            let query = db
                .from(TABLE)
                .select(COLUMNS, { count: 'exact' })
                .eq('user_id', userId);

            if (pattern) {
                query = query.or(`title.ilike.${pattern},course_code.ilike.${pattern}`);
            }

            // The id tiebreaker keeps pagination stable when sort values are equal.
            return query
                .order(sortBy, { ascending: order === 'asc' })
                .order('id', { ascending: true });
        };

        return runPaginatedQuery(buildQuery, { from, to });
    },

    async findById(db, id) {
        const { data, error } = await db
            .from(TABLE)
            .select(COLUMNS)
            .eq('id', id)
            .maybeSingle();

        if (error) throw new DatabaseError(error);
        return data;
    },

    async create(db, payload) {
        const { data, error } = await db
            .from(TABLE)
            .insert(payload)
            .select(COLUMNS)
            .single();

        if (error) throw new DatabaseError(error);
        return data;
    },

    async update(db, id, changes) {
        const { data, error } = await db
            .from(TABLE)
            .update(changes)
            .eq('id', id)
            .select(COLUMNS)
            .maybeSingle();

        if (error) throw new DatabaseError(error);
        return data;
    },

    async remove(db, id) {
        const { data, error } = await db
            .from(TABLE)
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();

        if (error) throw new DatabaseError(error);
        return data;
    },
};
