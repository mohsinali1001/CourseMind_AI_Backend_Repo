
import { z } from 'zod';

const uuid = z.string().uuid();

export const pastPaperQuestionListSchema = z.object({
    topic_id: uuid.nullable().optional(),

    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();


export const startPastPaperPracticeSchema = z.object({
    topic_id: uuid.nullable().optional(),

    question_ids: z.array(uuid).min(1).max(50),
}).strict().refine(
    (data) => new Set(data.question_ids).size === data.question_ids.length,
    {
        message: 'Duplicate past-paper questions are not allowed',
    }
);


export const submitPastPaperAnswerSchema = z.object({
    question_id: uuid,

    response_text: z.string().trim().min(1).max(20000),

    response_time_seconds: z.number().int().nonnegative().nullable().optional(),
}).strict();
