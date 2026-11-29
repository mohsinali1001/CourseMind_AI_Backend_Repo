import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { api, BASE } from '../helpers/api.js';
import { env } from '../../src/config/env.js';
import { authorize } from '../../src/middleware/authorize.js';
import { validateRequest } from '../../src/middleware/validateRequest.js';
import { notFound } from '../../src/middleware/notFound.js';
import {
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
} from '../../src/shared/errors/index.js';
import { ROLES } from '../../src/shared/constants/roles.js';

describe('authorize', () => {
    it('lets an allowed role through', () => {
        const next = vi.fn();
        authorize(ROLES.ADMIN)({ user: { role: ROLES.ADMIN } }, {}, next);
        expect(next).toHaveBeenCalledOnce();
    });

    it('blocks a role that is not allowed', () => {
        expect(() => authorize(ROLES.ADMIN)({ user: { role: ROLES.USER } }, {}, vi.fn())).toThrow(
            ForbiddenError
        );
    });

    it('rejects a request that was never authenticated', () => {
        expect(() => authorize(ROLES.ADMIN)({}, {}, vi.fn())).toThrow(UnauthorizedError);
    });

    it('accepts several allowed roles', () => {
        const next = vi.fn();
        authorize(ROLES.ADMIN, ROLES.USER)({ user: { role: ROLES.USER } }, {}, next);
        expect(next).toHaveBeenCalledOnce();
    });
});

describe('validateRequest', () => {
    const schemas = {
        body: z.object({ title: z.string().trim().min(1) }).strict(),
        query: z.object({ page: z.coerce.number().int().min(1).default(1) }),
    };

    it('stores parsed values on req.validated and calls next', async () => {
        const req = { body: { title: '  Hello  ' }, query: { page: '3' } };
        const next = vi.fn();

        await validateRequest(schemas)(req, {}, next);

        expect(next).toHaveBeenCalledOnce();
        expect(req.validated.body).toEqual({ title: 'Hello' });
        expect(req.validated.query).toEqual({ page: 3 });
    });

    it('throws ValidationError with a details entry per issue', async () => {
        const req = { body: { title: '' }, query: { page: '0' } };

        const error = await validateRequest(schemas)(req, {}, vi.fn()).catch((e) => e);

        expect(error).toBeInstanceOf(ValidationError);
        const locations = error.details.map((d) => d.location);
        expect(locations).toContain('body');
        expect(locations).toContain('query');
    });

    it('does not call next when validation fails', async () => {
        const next = vi.fn();
        await validateRequest(schemas)({ body: {}, query: {} }, {}, next).catch(() => { });
        expect(next).not.toHaveBeenCalled();
    });
});

describe('notFound', () => {
    it('forwards a NotFoundError naming the route', () => {
        const next = vi.fn();
        notFound({ method: 'GET', path: '/api/v1/nope' }, {}, next);

        const error = next.mock.calls[0][0];
        expect(error).toBeInstanceOf(NotFoundError);
        expect(error.message).toContain('GET /api/v1/nope');
    });
});

describe('CORS preflight', () => {
    it('allows PUT, Idempotency-Key, and exposes quota and tracing headers', async () => {
        const origin = Array.isArray(env.clientUrls)
            ? env.clientUrls[0]
            : typeof env.clientUrls === 'string'
                ? env.clientUrls
                : 'http://localhost:3000';

        const res = await api
            .options(`${BASE}/courses/test/priority/weights`)
            .set('Origin', origin)
            .set('Access-Control-Request-Method', 'PUT')
            .set('Access-Control-Request-Headers', 'Idempotency-Key');

        expect(res.status).toBe(204);
        expect(res.headers['access-control-allow-methods']).toContain('PUT');
        expect(res.headers['access-control-allow-headers']).toContain('Idempotency-Key');

        const exposedHeaders = res.headers['access-control-expose-headers'];
        expect(exposedHeaders).toContain('X-AI-Requests-Remaining');
        expect(exposedHeaders).toContain('Idempotency-Key');
        expect(exposedHeaders).toContain('X-Request-Id');
    });
});

describe('mlTrainLimiter', () => {
    it('allows up to 10 requests per user and returns 429 standard envelope once exceeded', async () => {
        vi.resetModules();
        vi.doMock('../../src/config/env.js', () => ({
            env: { ...env, isTest: false },
        }));

        try {
            const { mlTrainLimiter } = await import('../../src/middleware/rateLimiter.js');
            const { errorHandler } = await import('../../src/middleware/errorHandler.js');
            const testApp = express();
            testApp.use((req, _res, next) => {
                req.user = { id: req.headers['x-test-user'] || 'user-1' };
                next();
            });
            testApp.post('/train', mlTrainLimiter, (_req, res) => {
                res.status(200).json({ success: true });
            });
            testApp.use(errorHandler);

            for (let i = 0; i < 10; i++) {
                const res = await request(testApp)
                    .post('/train')
                    .set('x-test-user', 'ml-limit-user-1');
                expect(res.status).toBe(200);
            }

            const blocked = await request(testApp)
                .post('/train')
                .set('x-test-user', 'ml-limit-user-1');
            expect(blocked.status).toBe(429);
            expect(blocked.body.success).toBe(false);
            expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
            expect(blocked.body.error.message).toBeTruthy();

            const otherUser = await request(testApp)
                .post('/train')
                .set('x-test-user', 'ml-limit-user-2');
            expect(otherUser.status).toBe(200);
        } finally {
            vi.doUnmock('../../src/config/env.js');
            vi.resetModules();
        }
    });
});