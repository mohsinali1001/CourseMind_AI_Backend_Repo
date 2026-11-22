
import { z } from 'zod';
import { uuidSchema } from '../../shared/validators/common.js';


export const courseTopicParamsSchema = z.object({
    courseId: uuidSchema,
    topicId: uuidSchema,
});


export const courseParamsSchema = z.object({
    courseId: uuidSchema,
});


export const priorityWeightsSchema = z.object({
    frequency: z.number().min(0).max(1),
    marks: z.number().min(0).max(1),
    syllabus_weight: z.number().min(0).max(1),
    mastery: z.number().min(0).max(1),
}).strict();


export const materialLinkSchema = z.object({
    chunk_id: uuidSchema,
    method: z.enum(['manual', 'ai']).default('manual'),
    similarity: z.number().min(0).max(1).nullable().optional(),
}).strict();


export const materialSuggestionsQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(50).default(10),
});


// S-01: knowledge map detail for one topic.
export const knowledgeMapDetailQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
