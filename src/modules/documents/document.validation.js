import { z } from 'zod';
import { listQuerySchema } from '../../shared/validators/common.js';

export const uploadBodySchema = z
    .object({
        document_type: z.enum(['syllabus', 'lecture_material', 'past_paper']),
        title: z.string().trim().min(1).max(200).optional(),
        academic_year: z.coerce.number().int().min(1900).max(2200).optional(),
    })
    .strict();

export const listDocumentsQuerySchema = listQuerySchema.extend({
    document_type: z.enum(['syllabus', 'lecture_material', 'past_paper']).optional(),
    status: z.enum(['queued', 'processing', 'ready', 'failed']).optional(),
});