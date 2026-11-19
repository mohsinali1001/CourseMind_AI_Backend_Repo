import { z } from 'zod';

export const chatSchema = z.object({
    question: z.string().trim().min(3).max(4000),
    session_id: z.string().uuid().nullable().optional(),
}).strict();