import { describe, it, expect, vi, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

vi.mock('../../src/config/env.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        env: {
            ...actual.env,
            ai: {
                ...actual.env.ai,
                internalKey: actual.env.ai.internalKey || 'test-internal-key',
                serviceUrl: actual.env.ai.serviceUrl || 'http://127.0.0.1:8000',
            },
        },
    };
});

import { env } from '../../src/config/env.js';
import { logger } from '../../src/config/logger.js';
import { ServiceUnavailableError } from '../../src/shared/errors/index.js';
import { aiService } from '../../src/modules/ai/ai.service.js';
import { courseService } from '../../src/modules/courses/course.service.js';
import { aiClient } from '../../src/modules/ai/ai.client.js';

describe('aiService.generateFormatQuestions', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('calls aiClient.post with timeoutMs equal to env.ai.mcqTimeoutMs', async () => {
        const courseId = randomUUID();
        const userId = randomUUID();
        const topicId = randomUUID();
        const documentId = randomUUID();

        const getOwnedSpy = vi
            .spyOn(courseService, 'getOwned')
            .mockResolvedValue({ id: courseId, user_id: userId });

        const mockResponse = { questions: [{ id: randomUUID(), question_type: 'short_answer' }] };
        const postSpy = vi.spyOn(aiClient, 'post').mockResolvedValue(mockResponse);

        const ctx = { db: {}, user: { id: userId, role: 'user' } };
        const payload = {
            topic_id: topicId,
            document_id: documentId,
            question_type: 'short_answer',
            number_of_questions: 5,
            difficulty: 'medium',
        };

        const result = await aiService.generateFormatQuestions(ctx, courseId, payload);

        expect(result).toEqual(mockResponse);
        expect(getOwnedSpy).toHaveBeenCalledWith(ctx, courseId);
        expect(postSpy).toHaveBeenCalledWith(
            `/internal/courses/${courseId}/practice/formats/generate`,
            {
                user_id: userId,
                ...payload,
            },
            {
                timeoutMs: env.ai.mcqTimeoutMs,
            }
        );
    });
});

describe('aiClient timeout logging', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('logs path and timeoutMs on TimeoutError while throwing ServiceUnavailableError', async () => {
        const timeoutErr = new Error('The operation was aborted due to timeout');
        timeoutErr.name = 'TimeoutError';

        vi.spyOn(globalThis, 'fetch').mockRejectedValue(timeoutErr);
        const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});

        await expect(
            aiClient.post(
                '/internal/courses/123/practice/formats/generate',
                { user_id: 'u1' },
                { timeoutMs: 45000 }
            )
        ).rejects.toThrow(ServiceUnavailableError);

        expect(logSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                path: '/internal/courses/123/practice/formats/generate',
                timeoutMs: 45000,
            }),
            'AI service request timed out'
        );
    });
});
