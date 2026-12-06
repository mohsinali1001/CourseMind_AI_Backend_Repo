import { describe, it, expect, vi, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

const { getOwned, aiGet, aiPost } = vi.hoisted(() => ({
    getOwned: vi.fn(),
    aiGet: vi.fn(),
    aiPost: vi.fn(),
}));

vi.mock('../../src/modules/courses/course.service.js', () => ({
    courseService: { getOwned, getById: getOwned },
}));
vi.mock('../../src/modules/ai/ai.client.js', () => ({
    aiClient: { get: aiGet, post: aiPost },
}));

import { analyticsService } from '../../src/modules/analytics/analytics.service.js';
import { aiService } from '../../src/modules/ai/ai.service.js';
import analyticsRoutes from '../../src/modules/analytics/analytics.routes.js';
import { knowledgeMapDetailQuerySchema } from '../../src/modules/analytics/analytics.validation.js';
import { chatSchema } from '../../src/modules/ai/ai.validation.js';
import { NotFoundError } from '../../src/shared/errors/index.js';

const USER = randomUUID();
const COURSE = randomUUID();
const TOPIC = randomUUID();
const ctx = { db: {}, user: { id: USER } };

beforeEach(() => {
    getOwned.mockReset().mockResolvedValue({ id: COURSE });
    aiGet.mockReset().mockResolvedValue({ ok: true });
    aiPost.mockReset().mockResolvedValue({ ok: true });
});

describe('K-03 paper insights service', () => {
    it('checks ownership, then asks the AI service for the course', async () => {
        const result = await analyticsService.getPaperInsights(ctx, COURSE);

        expect(getOwned).toHaveBeenCalledWith(ctx, COURSE);
        expect(aiGet).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/paper-insights`,
            { user_id: USER }
        );
        expect(result).toEqual({ ok: true });
    });

    it('never calls the AI service for a course the user does not own', async () => {
        getOwned.mockRejectedValue(new NotFoundError('Course not found'));

        await expect(analyticsService.getPaperInsights(ctx, COURSE)).rejects.toThrow(NotFoundError);
        expect(aiGet).not.toHaveBeenCalled();
    });
});

describe('S-01 knowledge map service', () => {
    it('loads the whole map for an owned course', async () => {
        await analyticsService.getKnowledgeMap(ctx, COURSE);

        expect(aiGet).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/knowledge-map`,
            { user_id: USER }
        );
    });

    it('loads one topic with the limit, defaulting to 20', async () => {
        await analyticsService.getTopicKnowledge(ctx, COURSE, TOPIC, { limit: 5 });
        await analyticsService.getTopicKnowledge(ctx, COURSE, TOPIC);

        expect(aiGet).toHaveBeenNthCalledWith(
            1,
            `/internal/courses/${COURSE}/knowledge-map/topics/${TOPIC}`,
            { user_id: USER, limit: 5 }
        );
        expect(aiGet.mock.calls[1][1].limit).toBe(20);
    });

    it('never calls the AI service for a course the user does not own', async () => {
        getOwned.mockRejectedValue(new NotFoundError('Course not found'));

        await expect(analyticsService.getKnowledgeMap(ctx, COURSE)).rejects.toThrow(NotFoundError);
        await expect(analyticsService.getTopicKnowledge(ctx, COURSE, TOPIC)).rejects.toThrow(NotFoundError);
        expect(aiGet).not.toHaveBeenCalled();
    });

    it('validates the detail limit', () => {
        expect(knowledgeMapDetailQuerySchema.parse({})).toEqual({ limit: 20 });
        expect(knowledgeMapDetailQuerySchema.parse({ limit: '5' })).toEqual({ limit: 5 });

        for (const bad of [{ limit: 0 }, { limit: 101 }, { limit: 'x' }, { other: 1 }]) {
            expect(knowledgeMapDetailQuerySchema.safeParse(bad).success).toBe(false);
        }
    });
});

describe('analytics routes (K-03, S-01)', () => {
    const find = (path) =>
        analyticsRoutes.stack.find((l) => l.route?.path === path && l.route.methods.get);

    it.each([
        '/courses/:courseId/paper-insights',
        '/courses/:courseId/knowledge-map',
        '/courses/:courseId/knowledge-map/topics/:topicId',
    ])('GET %s is registered and requires authentication first', (path) => {
        const layer = find(path);

        expect(layer).toBeTruthy();
        expect(layer.route.stack[0].name).toBe('authenticate');
    });
});

describe('F-05 chat options', () => {
    it('are off by default', () => {
        const parsed = chatSchema.parse({ question: 'What is a tree?' });

        expect(parsed.simplify).toBe(false);
        expect(parsed.include_examples).toBe(false);
    });

    it('accept true/false only', () => {
        expect(chatSchema.parse({ question: 'What is a tree?', simplify: true, include_examples: true }))
            .toMatchObject({ simplify: true, include_examples: true });

        expect(chatSchema.safeParse({ question: 'What is a tree?', simplify: 'yes' }).success).toBe(false);
        expect(chatSchema.safeParse({ question: 'What is a tree?', include_examples: 1 }).success).toBe(false);
    });

    it('are forwarded to the AI service', async () => {
        await aiService.chat(ctx, COURSE, {
            question: 'What is a tree?',
            depth: 'short',
            simplify: true,
            include_examples: true,
        });

        expect(aiPost).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/chat`,
            {
                user_id: USER,
                question: 'What is a tree?',
                session_id: null,
                depth: 'short',
                simplify: true,
                include_examples: true,
            }
        );
    });

    it('default to false when a caller omits them', async () => {
        await aiService.chat(ctx, COURSE, { question: 'What is a tree?' });

        const sent = aiPost.mock.calls[0][1];
        expect(sent.simplify).toBe(false);
        expect(sent.include_examples).toBe(false);
        expect(sent.depth).toBe('detailed');
    });
});

describe('analyticsService.createMaterialLink', () => {
    it('passes user_id in { query } and forwards payload without user_id', async () => {
        const payload = {
            chunk_id: randomUUID(),
            method: 'ai',
            similarity: 0.6627,
        };

        await analyticsService.createMaterialLink(ctx, COURSE, TOPIC, payload);

        expect(getOwned).toHaveBeenCalledWith(ctx, COURSE);
        expect(aiPost).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/topics/${TOPIC}/material`,
            payload,
            { query: { user_id: USER } }
        );
        expect(aiPost.mock.calls[0][1]).not.toHaveProperty('user_id');
    });
});
