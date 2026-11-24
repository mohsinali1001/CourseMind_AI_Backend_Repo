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

import { mlService } from '../../src/modules/ml/ml.service.js';
import { mlController } from '../../src/modules/ml/ml.controller.js';
import mlRoutes from '../../src/modules/ml/ml.routes.js';
import {
    trainTopicClassifierSchema,
    classifyQuestionsSchema,
    mlCourseParamsSchema,
} from '../../src/modules/ml/ml.validation.js';
import { env } from '../../src/config/env.js';
import { NotFoundError } from '../../src/shared/errors/index.js';

const USER = randomUUID();
const COURSE = randomUUID();
const ctx = { db: {}, user: { id: USER } };

beforeEach(() => {
    getOwned.mockReset().mockResolvedValue({ id: COURSE });
    aiGet.mockReset().mockResolvedValue({ ok: true });
    aiPost.mockReset().mockResolvedValue({ ok: true });
});

describe('ml validation', () => {
    it('train options default to false and accept booleans only', () => {
        expect(trainTopicClassifierSchema.parse({})).toEqual({ include_ai_links: false, force: false });
        expect(trainTopicClassifierSchema.parse({ force: true }).force).toBe(true);

        for (const bad of [{ force: 'yes' }, { include_ai_links: 1 }, { other: true }]) {
            expect(trainTopicClassifierSchema.safeParse(bad).success).toBe(false);
        }
    });

    it('classify body is validated', () => {
        expect(classifyQuestionsSchema.parse({})).toEqual({ save: false });
        expect(classifyQuestionsSchema.parse({
            question_ids: [randomUUID()], save: true, min_confidence: 0.7, limit: 10,
        })).toMatchObject({ save: true, min_confidence: 0.7, limit: 10 });

        const bad = [
            { question_ids: [] },
            { question_ids: ['nope'] },
            { question_ids: Array.from({ length: 201 }, () => randomUUID()) },
            { min_confidence: 1.5 },
            { min_confidence: -0.1 },
            { limit: 0 },
            { limit: 201 },
            { limit: 1.5 },
            { save: 'true' },
            { unknown: 1 },
        ];

        for (const body of bad) {
            expect(classifyQuestionsSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
        }
    });

    it('course id must be a UUID', () => {
        expect(mlCourseParamsSchema.safeParse({ courseId: 'x' }).success).toBe(false);
        expect(mlCourseParamsSchema.safeParse({ courseId: COURSE }).success).toBe(true);
    });
});

describe('ml service', () => {
    it('train: checks ownership, then calls the AI service with the longer ML timeout', async () => {
        await mlService.trainTopicClassifier(ctx, COURSE, { include_ai_links: true });

        expect(getOwned).toHaveBeenCalledWith(ctx, COURSE);
        expect(aiPost).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/ml/topic-classifier/train`,
            { user_id: USER, include_ai_links: true, force: false },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
        expect(env.ai.mlTimeoutMs).toBeGreaterThan(20000);
    });

    it('status: loads the model card for the owner', async () => {
        await mlService.getStatus(ctx, COURSE);

        expect(aiGet).toHaveBeenCalledWith(`/internal/courses/${COURSE}/ml/status`, { user_id: USER });
    });

    it('classify: forwards the options and the user id', async () => {
        const ids = [randomUUID()];

        await mlService.classifyQuestions(ctx, COURSE, { question_ids: ids, save: true, min_confidence: 0.6, limit: 5 });

        expect(aiPost).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/ml/classify-questions`,
            { user_id: USER, question_ids: ids, save: true, min_confidence: 0.6, limit: 5 }
        );
    });

    it('classify: save defaults to false', async () => {
        await mlService.classifyQuestions(ctx, COURSE, {});

        expect(aiPost.mock.calls[0][1].save).toBe(false);
    });

    it('never calls the AI service for a course the user does not own', async () => {
        getOwned.mockRejectedValue(new NotFoundError('Course not found'));

        await expect(mlService.trainTopicClassifier(ctx, COURSE, {})).rejects.toThrow(NotFoundError);
        await expect(mlService.getStatus(ctx, COURSE)).rejects.toThrow(NotFoundError);
        await expect(mlService.classifyQuestions(ctx, COURSE, {})).rejects.toThrow(NotFoundError);
        expect(aiGet).not.toHaveBeenCalled();
        expect(aiPost).not.toHaveBeenCalled();
    });
});

describe('ml controller', () => {
    const makeRes = () => {
        const res = { statusCode: undefined, body: undefined };
        res.status = vi.fn((c) => { res.statusCode = c; return res; });
        res.json = vi.fn((b) => { res.body = b; return res; });
        return res;
    };
    const req = (body) => ({
        db: {}, user: { id: USER },
        validated: { params: { courseId: COURSE }, body },
    });

    it('train answers 201 (a new model version is created)', async () => {
        aiPost.mockResolvedValue({ version: 1 });
        const res = makeRes();

        await mlController.train(req({}), res);

        expect(res.statusCode).toBe(201);
        expect(res.body.data).toEqual({ version: 1 });
    });

    it('status and classify answer 200', async () => {
        const a = makeRes();
        const b = makeRes();

        await mlController.status(req(), a);
        await mlController.classify(req({}), b);

        expect(a.statusCode ?? 200).toBe(200);
        expect(b.statusCode ?? 200).toBe(200);
    });
});

describe('ml routes', () => {
    it.each([
        ['post', '/courses/:courseId/ml/topic-classifier/train'],
        ['get', '/courses/:courseId/ml/status'],
        ['post', '/courses/:courseId/ml/classify-questions'],
    ])('%s %s is registered and requires authentication first', (method, path) => {
        const layer = mlRoutes.stack.find((l) => l.route?.path === path && l.route.methods[method]);

        expect(layer).toBeTruthy();
        expect(layer.route.stack[0].name).toBe('authenticate');
    });

    it('ML routes do not use up the Gemini quota (no AI provider call)', () => {
        for (const layer of mlRoutes.stack.filter((l) => l.route)) {
            expect(layer.route.stack.map((h) => h.name)).not.toContain('aiUsageQuota');
        }
    });
});
