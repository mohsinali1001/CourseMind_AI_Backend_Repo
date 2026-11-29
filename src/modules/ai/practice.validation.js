
import { z } from 'zod';

const uuid = z.string().uuid();

export const generateQuestionsSchema = z.object({
    topic_id: uuid,
    document_id: uuid,
    idempotency_key: uuid.optional(),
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

// New question-format schemas

export const generateFormatQuestionsSchema = z.object({
    topic_id: uuid,
    document_id: uuid,
    idempotency_key: uuid.optional(),
    question_type: z.enum([
        'mcq',
        'true_false',
        'short_answer',
        'long_answer',
    ]),
    number_of_questions: z.number().int().min(1).max(20).default(5),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
}).strict();

export const startFormatPracticeSchema = startPracticeSchema;

export const submitFormatAttemptSchema = z.object({
    question_id: uuid,
    selected_option_id: uuid.optional(),
    response_text: z.string().max(20000).nullable().optional(),
    response_time_seconds: z.number().int().nonnegative().nullable().optional(),
}).strict().refine(
    (data) => {
        const hasOption = Boolean(data.selected_option_id);
        const hasText = Boolean(data.response_text?.trim());

        // Exactly one answer form must be supplied.
        return hasOption !== hasText;
    },
    {
        message: 'Provide either selected_option_id or response_text, not both',
    }
);
