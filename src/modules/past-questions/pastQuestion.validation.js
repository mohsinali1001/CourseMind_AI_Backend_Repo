import { z } from 'zod';
import { listQuerySchema, nullableText, uuidSchema } from '../../shared/validators/common.js';

const questionFields = {
    question_number: nullableText('Question number', 40),
    question_text: z.string().trim().min(1, 'Question text is required').max(5000),
    question_type: z.enum(['short', 'long', 'mcq', 'numerical', 'unknown']),
    marks: z.number().min(0).max(1000).nullish(),
    paper_year: z.number().int().min(1900).max(2200).nullish(),
    page_number: z.number().int().min(1).nullish(),
};

export const createQuestionSchema = z
    .object({ ...questionFields, question_type: questionFields.question_type.optional(), document_id: uuidSchema })
    .strict();

export const updateQuestionSchema = z
    .object({
        ...questionFields,
        review_status: z.enum(['pending', 'reviewed', 'rejected']),
    })
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, {
        message: 'Provide at least one field to update',
    });

export const listQuestionsQuerySchema = listQuerySchema
    .extend({
        review_status: z.enum(['pending', 'reviewed', 'rejected']).optional(),
        paper_year: z.coerce.number().int().min(1900).max(2200).optional(),
        document_id: uuidSchema.optional(),
        predicted_difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    })
    .strict();

export const mapTopicSchema = z.object({ topic_id: uuidSchema }).strict();

export const unmapParamSchema = z.object({ id: uuidSchema, topicId: uuidSchema }).strict();