
import { z } from 'zod';

export const chatSchema = z.object({
    question: z.string().trim().min(3).max(4000),

    session_id: z.string().uuid().nullable().optional(),

    depth: z.enum([
        'short',
        'detailed',
        'step_by_step',
    ]).default('detailed'),
}).strict();

export const activityHistoryQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(30),
}).strict();