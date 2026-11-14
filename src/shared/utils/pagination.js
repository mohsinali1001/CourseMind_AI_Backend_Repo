import { DatabaseError } from '../errors/index.js';

/** Converts page/limit into the inclusive range Supabase's .range() expects. */
export function getPagination({ page, limit }) {
    const from = (page - 1) * limit;
    return { page, limit, from, to: from + limit - 1 };
}

export function buildPaginationMeta({ page, limit, total }) {
    const totalPages = Math.ceil(total / limit);
    return {
        page,
        limit,
        total,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1,
    };
}

/**
 * Runs a paginated, counted query.
 * `buildQuery` must return a fresh query that already has select(..., { count: 'exact' }).
 * If the requested page is beyond the last row, PostgREST answers with an error
 * (PGRST103); we turn that into an empty page with the correct total instead.
 */
export async function runPaginatedQuery(buildQuery, { from, to }) {
    const { data, error, count } = await buildQuery().range(from, to);

    if (!error) {
        return { rows: data ?? [], total: count ?? 0 };
    }

    if (error.code === 'PGRST103') {
        const fallback = await buildQuery().range(0, 0);
        if (fallback.error) throw new DatabaseError(fallback.error);
        return { rows: [], total: fallback.count ?? 0 };
    }

    throw new DatabaseError(error);
}

/**
 * Turns a user search term into an ILIKE pattern for PostgREST filters.
 * Characters that have special meaning inside a PostgREST filter string
 * (commas, parentheses, quotes, wildcards) are removed so a search term can
 * never alter the structure of the filter.
 */
export function buildSearchPattern(term) {
    if (!term) return null;
    const cleaned = term
        .replace(/[%,()"'\\*:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned ? `%${cleaned}%` : null;
}