import { z } from 'zod';
import { nullableText, uuidSchema } from '../../shared/validators/common.js';

const topicFields = {
    title: z.string().trim().min(1, 'Title is required').max(250),
    description: nullableText('Description', 2000),
    parent_topic_id: uuidSchema.nullish(),
    position: z.number().int().min(0).max(100000).optional(),
    reviewed: z.boolean().optional(),
};

export const createTopicSchema = z.object(topicFields).strict();

export const updateTopicSchema = z
    .object(topicFields)
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, {
        message: 'Provide at least one field to update',
    });

export const createPrerequisiteSchema = z
    .object({ topic_id: uuidSchema, prerequisite_topic_id: uuidSchema })
    .strict()
    .refine((value) => value.topic_id !== value.prerequisite_topic_id, {
        message: 'A topic cannot be its own prerequisite',
    });