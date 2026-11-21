
import { z } from 'zod';

export const topicParamsSchema = z.object({
    id: z.string().uuid(),
    topicId: z.string().uuid(),
});

export const dashboardSchema = z.object({});

export const completePlanItemSchema = z.object({
    item_id: z.string().uuid(),
});

export const startDuelSchema = z.object({
    topic_id: z.string().uuid(),
});

export const submitDuelAnswerSchema = z.object({
    game_id: z.string().uuid(),
    question_id: z.string().uuid(),
    selected_option_id: z.string().uuid(),
    position: z.number().int().min(0).max(8),
});
export const branchPracticeSchema = z.object({
    max_questions_per_topic: z.number().int().min(1).max(20).default(5),
    max_total_questions: z.number().int().min(1).max(50).default(50),
}).strict();

export const updatePlanItemSchema = z.object({
    status: z.enum([
        'pending',
        'done',
        'skipped',
        'rescheduled',
    ]),

    planned_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
        .optional(),
}).strict().refine(
    (value) =>
        value.status !== 'rescheduled' ||
        Boolean(value.planned_date),
    {
        message: 'A new date is required when rescheduling.',
        path: ['planned_date'],
    }
);