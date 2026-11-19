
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
