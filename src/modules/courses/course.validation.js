
import { z } from 'zod';
import { listQuerySchema, nullableText } from '../../shared/validators/common.js';

const examDate = z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine(
        (value) => {
            const date = new Date(`${value}T00:00:00Z`);
            return !Number.isNaN(date.getTime()) &&
                date.toISOString().startsWith(value);
        },
        {
            message: 'Not a real calendar date',
        }
    )
    .nullish();

const courseFields = {
    title: z
        .string()
        .trim()
        .min(1, 'Title is required')
        .max(200, 'Title must be at most 200 characters'),
  hours_per_day: z
    .number()
    .min(0.5, 'Daily study time must be at least 30 minutes')
    .max(12, 'Daily study time cannot exceed 12 hours')
    .optional(),

    course_code: nullableText('Course code', 50),
    semester: nullableText('Semester', 50),
    description: nullableText('Description', 2000),
    exam_date: examDate,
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
