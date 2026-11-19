import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid id format');

export const idParamSchema = z.object({ id: uuidSchema });

export const courseIdParamSchema = z.object({ courseId: uuidSchema });

export const paginationQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
});

/** page + limit + optional search. Reused by courses and the admin lists. */
export const listQuerySchema = paginationQuerySchema.extend({
    search: z.string().trim().max(100).optional(),
});

/**
 * Optional text field. Blank input becomes null, so users can clear a field
 * by sending an empty string or null.
 */
export const nullableText = (label, max) =>
    z
        .string()
        .trim()
        .max(max, `${label} must be at most ${max} characters`)
        .transform((value) => (value === '' ? null : value))
        .nullish();