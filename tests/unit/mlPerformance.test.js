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
import mlAdminRoutes from '../../src/modules/ml/ml.admin.routes.js';
import adminRoutes from '../../src/modules/admin/admin.routes.js';
import apiRoutes from '../../src/routes/index.js';
import {
    readinessQuerySchema,
    trainPerformanceSchema,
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

describe('performance validation', () => {
    it('readiness difficulty defaults to medium and accepts only the three levels', () => {
        expect(readinessQuerySchema.parse({})).toEqual({ difficulty: 'medium' });
        expect(readinessQuerySchema.parse({ difficulty: 'hard' })).toEqual({ difficulty: 'hard' });

        for (const bad of [{ difficulty: 'impossible' }, { difficulty: '' }, { other: 1 }]) {
            expect(readinessQuerySchema.safeParse(bad).success).toBe(false);
        }
    });

    it('train: force defaults to false, booleans only, nothing else', () => {
        expect(trainPerformanceSchema.parse({})).toEqual({ force: false });

        for (const bad of [{ force: 'yes' }, { force: 1 }, { other: true }]) {
            expect(trainPerformanceSchema.safeParse(bad).success).toBe(false);
        }
    });
});

describe('performance service', () => {
    it('readiness: checks ownership, then asks for this student and difficulty', async () => {
        await mlService.getReadiness(ctx, COURSE, { difficulty: 'hard' });
        await mlService.getReadiness(ctx, COURSE);

        expect(getOwned).toHaveBeenCalledWith(ctx, COURSE);
        expect(aiGet).toHaveBeenNthCalledWith(
            1,
            `/internal/courses/${COURSE}/ml/readiness`,
            { user_id: USER, difficulty: 'hard' }
        );
        expect(aiGet.mock.calls[1][1].difficulty).toBe('medium');
    });

    it('readiness: never calls the AI service for a course the user does not own', async () => {
        getOwned.mockRejectedValue(new NotFoundError('Course not found'));

        await expect(mlService.getReadiness(ctx, COURSE)).rejects.toThrow(NotFoundError);
        expect(aiGet).not.toHaveBeenCalled();
    });

    it('train: calls the global endpoint with the longer ML timeout and no user id', async () => {
        await mlService.trainPerformance({ force: true });

        expect(aiPost).toHaveBeenCalledWith(
            '/internal/ml/performance/train',
            { force: true },
            { timeoutMs: env.ai.mlTimeoutMs }
        );
        expect(aiPost.mock.calls[0][1]).not.toHaveProperty('user_id');
    });

    it('status: reads the global model card', async () => {
        await mlService.getPerformanceStatus();

        expect(aiGet).toHaveBeenCalledWith('/internal/ml/performance/status');
    });
});

describe('performance controller and routes', () => {
    const makeRes = () => {
        const res = { statusCode: undefined, body: undefined };
        res.status = vi.fn((c) => { res.statusCode = c; return res; });
        res.json = vi.fn((b) => { res.body = b; return res; });
        return res;
    };

    it('train answers 201; readiness and status answer 200', async () => {
        const a = makeRes(); const b = makeRes(); const c = makeRes();

        await mlController.trainPerformance({ validated: { body: {} } }, a);
        await mlController.performanceStatus({}, b);
        await mlController.readiness(
            { db: {}, user: { id: USER }, validated: { params: { courseId: COURSE }, query: {} } }, c);

        expect(a.statusCode).toBe(201);
        expect(b.statusCode ?? 200).toBe(200);
        expect(c.statusCode ?? 200).toBe(200);
    });

    it('GET /courses/:courseId/ml/readiness requires authentication first and uses no Gemini quota', () => {
        const layer = mlRoutes.stack.find(
            (l) => l.route?.path === '/courses/:courseId/ml/readiness' && l.route.methods.get);

        expect(layer).toBeTruthy();
        expect(layer.route.stack[0].name).toBe('authenticate');
        expect(layer.route.stack.map((h) => h.name)).not.toContain('aiUsageQuota');
    });

    it('the pooled-model routes are admin only: login and admin check run before any route', () => {
        const firstRoute = mlAdminRoutes.stack.findIndex((l) => l.route);
        const before = mlAdminRoutes.stack.slice(0, firstRoute);

        expect(before.map((l) => l.name)[0]).toBe('authenticate');
        expect(before.length).toBeGreaterThanOrEqual(2);

        for (const [method, path] of [['post', '/performance/train'], ['get', '/performance/status']]) {
            expect(mlAdminRoutes.stack.find((l) => l.route?.path === path && l.route.methods[method])).toBeTruthy();
        }
    });

    it('the pooled-model routes are NOT reachable through the student ML routes', () => {
        const paths = mlRoutes.stack.filter((l) => l.route).map((l) => l.route.path);

        expect(paths.some((p) => p.includes('performance'))).toBe(false);
    });

    it('the admin ML router is mounted before the general admin router', () => {
        const order = apiRoutes.stack.map((layer) => layer.handle);

        const ml = order.indexOf(mlAdminRoutes);
        const admin = order.indexOf(adminRoutes);

        expect(ml).toBeGreaterThanOrEqual(0);
        expect(admin).toBeGreaterThanOrEqual(0);
        expect(ml).toBeLessThan(admin);
    });
});
