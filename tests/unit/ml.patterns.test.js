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
import { trainPatternsSchema } from '../../src/modules/ml/ml.validation.js';
import { env } from '../../src/config/env.js';
import { ForbiddenError, NotFoundError } from '../../src/shared/errors/index.js';
import { ROLES } from '../../src/shared/constants/roles.js';

const USER = randomUUID();
const ADMIN = randomUUID();
const COURSE = randomUUID();

const userContext = { db: {}, user: { id: USER, role: ROLES.USER } };
const adminContext = { db: {}, user: { id: ADMIN, role: ROLES.ADMIN } };

beforeEach(() => {
    getOwned.mockReset().mockResolvedValue({ id: COURSE });
    aiGet.mockReset().mockResolvedValue({ model_used: 'fallback', topics: [] });
    aiPost.mockReset().mockResolvedValue({ version: 1, model_type: 'patterns' });
});

describe('learning-pattern validation', () => {
    it('defaults force to false', () => {
        expect(trainPatternsSchema.parse({})).toEqual({ force: false });
    });

    it('accepts an explicit force boolean', () => {
        expect(trainPatternsSchema.parse({ force: true })).toEqual({ force: true });
    });

    it.each([
        { force: 'yes' },
        { force: 1 },
        { unknown: true },
        { force: true, unknown: false },
    ])('rejects invalid training options: %j', (body) => {
        expect(trainPatternsSchema.safeParse(body).success).toBe(false);
    });
});

describe('learning-pattern service', () => {
    it('allows an administrator to train the global patterns model', async () => {
        await mlService.trainPatterns(adminContext, { force: true });

        expect(aiPost).toHaveBeenCalledWith(
            '/internal/ml/patterns/train',
            { force: true },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
    });

    it('defaults force to false when training the global patterns model', async () => {
        await mlService.trainPatterns(adminContext, {});

        expect(aiPost).toHaveBeenCalledWith(
            '/internal/ml/patterns/train',
            { force: false },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
    });

    it('does not allow a normal user to train the global patterns model', async () => {
        await expect(mlService.trainPatterns(userContext, {})).rejects.toThrow(ForbiddenError);
        expect(aiPost).not.toHaveBeenCalled();
    });

    it('gets global patterns model status', async () => {
        await mlService.getPatternsStatus();

        expect(aiGet).toHaveBeenCalledWith('/internal/ml/patterns/status');
    });

    it('gets learning patterns for an owned course and includes the requesting user id', async () => {
        await mlService.getLearningPatterns(userContext, COURSE);

        expect(getOwned).toHaveBeenCalledWith(userContext, COURSE);
        expect(aiGet).toHaveBeenCalledWith(
            `/internal/courses/${COURSE}/ml/learning-patterns`,
            { user_id: USER }
        );
    });

    it('does not call the AI service when the course is not owned', async () => {
        getOwned.mockRejectedValue(new NotFoundError('Course not found'));

        await expect(mlService.getLearningPatterns(userContext, COURSE)).rejects.toThrow(NotFoundError);
        expect(aiGet).not.toHaveBeenCalled();
    });
});

describe('learning-pattern controller', () => {
    const makeRes = () => {
        const res = { statusCode: undefined, body: undefined };
        res.status = vi.fn((code) => {
            res.statusCode = code;
            return res;
        });
        res.json = vi.fn((body) => {
            res.body = body;
            return res;
        });
        return res;
    };

    const req = (user, body = {}) => ({
        db: {},
        user,
        validated: { params: { courseId: COURSE }, body },
    });

    it('returns 201 when patterns training succeeds', async () => {
        const res = makeRes();

        await mlController.trainPatterns(req(adminContext.user), res);

        expect(res.statusCode).toBe(201);
        expect(res.body.data).toEqual({ version: 1, model_type: 'patterns' });
    });

    it('returns 200 for patterns status and course learning patterns', async () => {
        const statusRes = makeRes();
        const learningRes = makeRes();

        await mlController.patternsStatus(req(userContext.user), statusRes);
        await mlController.learningPatterns(req(userContext.user), learningRes);

        expect(statusRes.statusCode ?? 200).toBe(200);
        expect(learningRes.statusCode ?? 200).toBe(200);
    });
});

describe('learning-pattern routes', () => {
    it.each([
        ['post', '/ml/patterns/train'],
        ['get', '/ml/patterns/status'],
        ['get', '/courses/:courseId/ml/learning-patterns'],
    ])('registers %s %s with authentication first', (method, path) => {
        const layer = mlRoutes.stack.find(
            (item) => item.route?.path === path && item.route.methods[method]
        );

        expect(layer).toBeTruthy();
        expect(layer.route.stack[0].name).toBe('authenticate');
    });
});
