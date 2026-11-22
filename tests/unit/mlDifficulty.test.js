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
    trainDifficultySchema,
    predictDifficultySchema,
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

describe('difficulty validation', () => {
    it('train: force defaults to false, booleans only, nothing else allowed', () => {
        expect(trainDifficultySchema.parse({})).toEqual({ force: false });

        for (const bad of [{ force: 'yes' }, { force: 1 }, { other: true }]) {
            expect(trainDifficultySchema.safeParse(bad).success).toBe(false);
        }
    });

    it('predict: validates ids, confidence and limit', () => {
        expect(predictDifficultySchema.parse({})).toEqual({ save: false });
        expect(
            predictDifficultySchema.parse({ question_ids: [randomUUID()], save: true, min_confidence: 0.7, limit: 5 })
        ).toMatchObject({ save: true, min_confidence: 0.7, limit: 5 });

        const bad = [
            { question_ids: [] },
            { question_ids: ['nope'] },
            { question_ids: Array.from({ length: 201 }, () => randomUUID()) },
            { min_confidence: 1.5 },
            { limit: 0 },
            { limit: 201 },
            { save: 'true' },
            { unknown: 1 },
        ];

        for (const body of bad) {
            expect(predictDifficultySchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
        }
    });
});

describe('difficulty service', () => {
    it('train: checks ownership and uses the longer ML timeout', async () => {
        await mlService.trainDifficulty(ctx, COURSE, { force: true });

        expect(getOwned).toHaveBeenCalledWith(ctx, COURSE);
        expect(aiPost).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/ml/difficulty/train`,
            { user_id: USER, force: true },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
    });

    it('status: loads the model card', async () => {
        await mlService.getDifficultyStatus(ctx, COURSE);

        expect(aiGet).toHaveBeenCalledWith(`/internal/courses/${COURSE}/ml/difficulty/status`, { user_id: USER });
    });

    it('predict: forwards the options and defaults save to false', async () => {
        const ids = [randomUUID()];

        await mlService.predictDifficulty(ctx, COURSE, { question_ids: ids, save: true, min_confidence: 0.6, limit: 5 });
        await mlService.predictDifficulty(ctx, COURSE, {});

        expect(aiPost).toHaveBeenNthCalledWith(
            1,
            `/internal/courses/${COURSE}/ml/difficulty/predict`,
            { user_id: USER, question_ids: ids, save: true, min_confidence: 0.6, limit: 5 }
        );
        expect(aiPost.mock.calls[1][1].save).toBe(false);
    });

    it('never calls the AI service for a course the user does not own', async () => {
        getOwned.mockRejectedValue(new NotFoundError('Course not found'));

        await expect(mlService.trainDifficulty(ctx, COURSE, {})).rejects.toThrow(NotFoundError);
        await expect(mlService.getDifficultyStatus(ctx, COURSE)).rejects.toThrow(NotFoundError);
        await expect(mlService.predictDifficulty(ctx, COURSE, {})).rejects.toThrow(NotFoundError);
        expect(aiGet).not.toHaveBeenCalled();
        expect(aiPost).not.toHaveBeenCalled();
    });
});

describe('difficulty controller and routes', () => {
    const makeRes = () => {
        const res = { statusCode: undefined, body: undefined };
        res.status = vi.fn((c) => { res.statusCode = c; return res; });
        res.json = vi.fn((b) => { res.body = b; return res; });
        return res;
    };
    const req = (body) => ({ db: {}, user: { id: USER }, validated: { params: { courseId: COURSE }, body } });

    it('train answers 201; status and predict answer 200', async () => {
        const a = makeRes(); const b = makeRes(); const c = makeRes();

        await mlController.trainDifficulty(req({}), a);
        await mlController.difficultyStatus(req(), b);
        await mlController.predictDifficulty(req({}), c);

        expect(a.statusCode).toBe(201);
        expect(b.statusCode ?? 200).toBe(200);
        expect(c.statusCode ?? 200).toBe(200);
    });

    it.each([
        ['post', '/courses/:courseId/ml/difficulty/train'],
        ['get', '/courses/:courseId/ml/difficulty/status'],
        ['post', '/courses/:courseId/ml/difficulty/predict'],
    ])('%s %s is registered and requires authentication first', (method, path) => {
        const layer = mlRoutes.stack.find((l) => l.route?.path === path && l.route.methods[method]);

        expect(layer).toBeTruthy();
        expect(layer.route.stack[0].name).toBe('authenticate');
        expect(layer.route.stack.map((h) => h.name)).not.toContain('aiUsageQuota');
    });
});
