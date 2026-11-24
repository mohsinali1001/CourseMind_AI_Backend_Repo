import { z } from 'zod';

import { uuidSchema } from '../../shared/validators/common.js';

export const mlCourseParamsSchema = z.object({
    courseId: uuidSchema,
});

// Train the topic classifier.
export const trainTopicClassifierSchema = z.object({
    // Also learn from passages the AI linked to topics (default: only
    // hand-made links, so the model never learns from its own guesses).
    include_ai_links: z.boolean().default(false),

    // Activate the new version even if it scores lower than the current one.
    force: z.boolean().default(false),
}).strict();

// Suggest topics for past-paper questions.
export const classifyQuestionsSchema = z.object({
    question_ids: z.array(uuidSchema).min(1).max(200).optional(),
    save: z.boolean().default(false),
    min_confidence: z.number().min(0).max(1).optional(),
    limit: z.number().int().min(1).max(200).optional(),
}).strict();

// Train the difficulty model.
export const trainDifficultySchema = z.object({
    // Activate the new version even if it scores lower than the current one.
    force: z.boolean().default(false),
}).strict();

// Predict difficulty for past-paper questions.
export const predictDifficultySchema = z.object({
    // Specific questions; by default those without a prediction yet.
    question_ids: z.array(uuidSchema).min(1).max(200).optional(),
    // Save confident predictions on the questions.
    save: z.boolean().default(false),
    min_confidence: z.number().min(0).max(1).optional(),
    limit: z.number().int().min(1).max(200).optional(),
}).strict();

// Train the shared, anonymised performance model.
export const trainPerformanceSchema = z.object({
    force: z.boolean().default(false),
}).strict();

// Student performance readiness query.
export const readinessQuerySchema = z.object({
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
}).strict();


// Train the shared, anonymised K-Means learning-pattern model.
export const trainPatternsSchema = z.object({
    force: z.boolean().default(false),
}).strict();
