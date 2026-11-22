
import { z } from 'zod';

export const chatSchema = z.object({
    question: z.string().trim().min(3).max(4000),

    session_id: z.string().uuid().nullable().optional(),

    depth: z.enum([
        'short',
        'detailed',
        'step_by_step',
    ]).default('detailed'),

    // F-05: explain in simpler language.
    simplify: z.boolean().default(false),

    // F-05: allow examples. Any example the AI writes itself is labelled
    // in the answer as "not from your course material".
    include_examples: z.boolean().default(false),
}).strict();

export const activityHistoryQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(30),
}).strict();