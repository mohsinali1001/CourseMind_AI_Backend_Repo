import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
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