import { describe, it, expect, vi } from 'vitest';
import {
    getPagination,
    buildPaginationMeta,
    buildSearchPattern,
    runPaginatedQuery,
} from '../../src/shared/utils/pagination.js';
import { DatabaseError } from '../../src/shared/errors/index.js';

describe('getPagination', () => {
    it('computes the inclusive range for page 1', () => {
        expect(getPagination({ page: 1, limit: 10 })).toEqual({ page: 1, limit: 10, from: 0, to: 9 });
    });

    it('computes the inclusive range for later pages', () => {
        expect(getPagination({ page: 3, limit: 5 })).toEqual({ page: 3, limit: 5, from: 10, to: 14 });
    });
});

describe('buildPaginationMeta', () => {
    it('describes a middle page', () => {
        expect(buildPaginationMeta({ page: 2, limit: 10, total: 25 })).toEqual({
            page: 2,
            limit: 10,
            total: 25,
            total_pages: 3,
            has_next: true,
            has_prev: true,
        });
    });

    it('describes the last page', () => {
        const meta = buildPaginationMeta({ page: 3, limit: 10, total: 25 });
        expect(meta.has_next).toBe(false);
        expect(meta.has_prev).toBe(true);
    });

    it('handles zero results', () => {
        const meta = buildPaginationMeta({ page: 1, limit: 10, total: 0 });
        expect(meta.total_pages).toBe(0);
        expect(meta.has_next).toBe(false);
        expect(meta.has_prev).toBe(false);
    });
});

describe('buildSearchPattern', () => {
    it('returns null for empty input', () => {
        expect(buildSearchPattern(undefined)).toBeNull();
        expect(buildSearchPattern('')).toBeNull();
        expect(buildSearchPattern('   ')).toBeNull();
    });

    it('wraps a plain term in wildcards', () => {
        expect(buildSearchPattern('algo')).toBe('%algo%');
    });

    it('removes characters that could change the filter structure', () => {
        expect(buildSearchPattern('a,b(c)')).toBe('%a b c%');
        expect(buildSearchPattern('x"y\'z')).toBe('%x y z%');
    });

    it('returns null when only special characters remain', () => {
        expect(buildSearchPattern('%%,,()')).toBeNull();
    });
});

describe('runPaginatedQuery', () => {
    it('returns rows and total on success', async () => {
        const range = vi.fn().mockResolvedValue({ data: [{ id: 1 }], error: null, count: 7 });
        const result = await runPaginatedQuery(() => ({ range }), { from: 0, to: 9 });

        expect(range).toHaveBeenCalledWith(0, 9);
        expect(result).toEqual({ rows: [{ id: 1 }], total: 7 });
    });

    it('returns an empty page with the real total when the page is out of range', async () => {
        const range = vi
            .fn()
            .mockResolvedValueOnce({ data: null, error: { code: 'PGRST103', message: 'range' }, count: null })
            .mockResolvedValueOnce({ data: [{ id: 1 }], error: null, count: 3 });

        const result = await runPaginatedQuery(() => ({ range }), { from: 990, to: 999 });

        expect(result).toEqual({ rows: [], total: 3 });
        expect(range).toHaveBeenCalledTimes(2);
    });

    it('throws DatabaseError on any other error', async () => {
        const range = vi.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'denied' } });
        await expect(runPaginatedQuery(() => ({ range }), { from: 0, to: 9 })).rejects.toBeInstanceOf(
            DatabaseError
        );
    });
});