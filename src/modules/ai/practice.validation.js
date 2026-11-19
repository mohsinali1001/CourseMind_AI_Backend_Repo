import { z } from 'zod';

const uuid = z.string().uuid();

export const generateQuestionsSchema = z.object({
    topic_id: uuid,
    document_id: uuid,
    number_of_questions: z.number().int().min(1).max(20).default(5),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
}).strict();

export const startPracticeSchema = z.object({
    topic_id: uuid.nullable().optional(),
    question_ids: z.array(uuid).min(1).max(50),
}).strict().refine(
    (data) => new Set(data.question_ids).size === data.question_ids.length,
    { message: 'Duplicate question IDs are not allowed' }
);

export const submitAttemptSchema = z.object({
    question_id: uuid,
    selected_option_id: uuid,
    response_time_seconds: z.number().int().nonnegative().nullable().optional(),
}).strict();

export const questionListSchema = z.object({
    topic_id: uuid.nullable().optional(),
    limit: z.number().int().min(1).max(100).default(20),
}).strict();