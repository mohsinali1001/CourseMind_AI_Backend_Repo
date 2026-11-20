
import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';

import {
    courseParamsSchema,
    courseTopicParamsSchema,
    priorityWeightsSchema,
    materialLinkSchema,
    materialSuggestionsQuerySchema,
} from '../../src/modules/analytics/analytics.validation.js';


describe('Phase 3 analytics validation', () => {

    const courseId = randomUUID();
    const topicId = randomUUID();


    it('accepts valid course parameters', () => {

        expect(
            courseParamsSchema.safeParse({
                courseId
            }).success
        ).toBe(true);

    });


    it('accepts valid course and topic parameters', () => {

        expect(
            courseTopicParamsSchema.safeParse({
                courseId,
                topicId
            }).success
        ).toBe(true);

    });


    it('rejects invalid topic ids', () => {

        expect(
            courseTopicParamsSchema.safeParse({
                courseId,
                topicId: 'invalid-id'
            }).success
        ).toBe(false);

    });


    it('accepts valid priority weights', () => {

        expect(
            priorityWeightsSchema.safeParse({
                frequency: 0.35,
                marks: 0.25,
                syllabus_weight: 0.20,
                mastery: 0.20
            }).success
        ).toBe(true);

    });


    it('rejects priority weights outside zero to one', () => {

        expect(
            priorityWeightsSchema.safeParse({
                frequency: 1.5,
                marks: 0.25,
                syllabus_weight: 0.20,
                mastery: 0.20
            }).success
        ).toBe(false);

    });


    it('rejects missing priority factors', () => {

        expect(
            priorityWeightsSchema.safeParse({
                frequency: 0.5,
                marks: 0.5
            }).success
        ).toBe(false);

    });


    it('accepts a manual chunk mapping', () => {

        expect(
            materialLinkSchema.safeParse({
                chunk_id: randomUUID(),
                method: 'manual'
            }).success
        ).toBe(true);

    });


    it('accepts an AI-suggested chunk mapping', () => {

        expect(
            materialLinkSchema.safeParse({
                chunk_id: randomUUID(),
                method: 'ai',
                similarity: 0.91
            }).success
        ).toBe(true);

    });


    it('rejects an invalid mapping method', () => {

        expect(
            materialLinkSchema.safeParse({
                chunk_id: randomUUID(),
                method: 'automatic'
            }).success
        ).toBe(false);

    });


    it('applies the default material suggestion limit', () => {

        expect(
            materialSuggestionsQuerySchema.parse({})
        ).toEqual({
            limit: 10
        });

    });


    it('rejects a suggestion limit above 50', () => {

        expect(
            materialSuggestionsQuerySchema.safeParse({
                limit: '100'
            }).success
        ).toBe(false);

    });

});
