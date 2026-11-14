import { z } from 'zod';
import { listQuerySchema, nullableText } from '../../shared/validators/common.js';

const courseFields = {
    title: z
        .string()
        .trim()
        .min(1, 'Title is required')
        .max(200, 'Title must be at most 200 characters'),
    course_code: nullableText('Course code', 50),
    semester: nullableText('Semester', 50),
    description: nullableText('Description', 2000),
};

export const createCourseSchema = z.object(courseFields).strict();

export const updateCourseSchema = z
    .object(courseFields)
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, {
        message: 'Provide at least one field to update',
    });

export const listCoursesQuerySchema = listQuerySchema.extend({
    sort_by: z.enum(['created_at', 'updated_at', 'title']).default('created_at'),
    order: z.enum(['asc', 'desc']).default('desc'),
});