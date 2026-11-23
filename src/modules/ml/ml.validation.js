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

// Student readiness: chance of answering the next question correctly.
export const readinessQuerySchema = z.object({
    // How hard the next question is assumed to be.
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
}).strict();

// Admin: train the pooled performance model.
export const trainPerformanceSchema = z.object({
    // Activate the new version even if it scores lower than the current one.
    force: z.boolean().default(false),
}).strict();
