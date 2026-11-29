import { describe, it, expect, vi, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { chatSchema } from '../../src/modules/ai/ai.validation.js';
import { aiService } from '../../src/modules/ai/ai.service.js';
import { courseService } from '../../src/modules/courses/course.service.js';
import { aiClient } from '../../src/modules/ai/ai.client.js';
import aiRoutes from '../../src/modules/ai/ai.routes.js';

describe('chatSchema validation', () => {
    it('accepts a valid question', () => {
        const result = chatSchema.safeParse({
            question: 'What is a binary search tree?',
        });
        expect(result.success).toBe(true);
        expect(result.data.question).toBe('What is a binary search tree?');
        expect(result.data.session_id).toBeUndefined();
    });

    it('accepts a valid question with session_id', () => {
        const sessionId = randomUUID();
        const result = chatSchema.safeParse({
            question: 'Tell me more about traversal.',
            session_id: sessionId,
        });
        expect(result.success).toBe(true);
        expect(result.data.session_id).toBe(sessionId);
    });

    it('accepts session_id as null', () => {
        const result = chatSchema.safeParse({
            question: 'Tell me more about traversal.',
            session_id: null,
        });
        expect(result.success).toBe(true);
        expect(result.data.session_id).toBeNull();
    });

    it('trims whitespace from question', () => {
        const result = chatSchema.safeParse({
            question: '   What is recursion?   ',
        });
        expect(result.success).toBe(true);
        expect(result.data.question).toBe('What is recursion?');
    });

    it('rejects question shorter than 3 characters', () => {
        const result = chatSchema.safeParse({
            question: 'hi',
        });
        expect(result.success).toBe(false);
    });

    it('rejects question longer than 4000 characters', () => {
        const result = chatSchema.safeParse({
            question: 'a'.repeat(4001),
        });
        expect(result.success).toBe(false);
    });

    it('rejects an invalid session_id that is not a UUID', () => {
        const result = chatSchema.safeParse({
            question: 'Valid question text here',
            session_id: 'not-a-uuid',
        });
        expect(result.success).toBe(false);
    });

    it('rejects unexpected unknown fields due to strict schema', () => {
        const result = chatSchema.safeParse({
            question: 'Valid question text here',
            document_filter: 'unsupported',
        });
        expect(result.success).toBe(false);
    });
});

describe('aiService.chat', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('authorizes the course and proxies request to aiClient', async () => {
        const courseId = randomUUID();
        const userId = randomUUID();
        const sessionId = randomUUID();
        const mockCourse = { id: courseId, title: 'Data Structures', user_id: userId };

        const getOwnedSpy = vi.spyOn(courseService, 'getOwned').mockResolvedValue(mockCourse);
        const postSpy = vi.spyOn(aiClient, 'post').mockResolvedValue({
            session_id: sessionId,
            message_id: randomUUID(),
            answer: 'Binary search tree is a node-based data structure.',
            insufficient_evidence: false,
            sources: [
                {
                    rank: 1,
                    document_id: randomUUID(),
                    document_title: 'Lecture 1.pdf',
                    page_start: 3,
                    page_end: 4,
                    similarity: 0.88,
                    excerpt: 'A binary search tree has left children smaller...',
                },
            ],
        });

        const ctx = {
            db: {},
            user: { id: userId, role: 'user' },
        };

        const payload = {
            question: 'What is a binary search tree?',
            session_id: sessionId,
        };

        const res = await aiService.chat(ctx, courseId, payload);

        expect(getOwnedSpy).toHaveBeenCalledWith(ctx, courseId);
        expect(postSpy).toHaveBeenCalledWith(`/internal/courses/${courseId}/chat`, {
            user_id: userId,
            question: 'What is a binary search tree?',
            session_id: sessionId,
            depth: 'detailed',
            simplify: false,
            include_examples: false,
        });
        expect(res.answer).toContain('Binary search tree');
        expect(res.sources).toHaveLength(1);
    });
});

describe('AI Routes Registration', () => {
    it('has POST /chat registered on the router', () => {
        const chatRoute = aiRoutes.stack.find(
            (layer) => layer.route && layer.route.path === '/chat' && layer.route.methods.post
        );
        expect(chatRoute).toBeDefined();
        expect(chatRoute.route.path).toBe('/chat');
        expect(chatRoute.route.methods.post).toBe(true);
    });
});
