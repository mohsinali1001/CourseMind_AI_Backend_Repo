import { describe, it, expect, vi, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';

const m = vi.hoisted(() => ({
    repo: {
        findProfileById: vi.fn(),
        setAccountStatus: vi.fn(),
        setAuthBan: vi.fn(),
    },
    getUser: vi.fn(),
    findProfile: vi.fn(),
    signIn: vi.fn(),
}));

vi.mock('../../src/modules/admin/admin.repository.js', () => ({ adminRepository: m.repo }));
vi.mock('../../src/modules/admin/admin.processing.repository.js', () => ({ adminProcessingRepository: {} }));
vi.mock('../../src/config/logger.js', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../../src/modules/auth/auth.repository.js', () => ({
    authRepository: { findProfileById: m.findProfile },
}));
vi.mock('../../src/config/supabase.js', () => ({
    supabaseAdmin: { auth: { getUser: m.getUser } },
    createUserClient: () => ({ tag: 'user-db' }),
    createAnonClient: () => ({ auth: { signInWithPassword: m.signIn } }),
}));

import { adminService } from '../../src/modules/admin/admin.service.js';
import { authService } from '../../src/modules/auth/auth.service.js';
import { authenticate } from '../../src/middleware/authenticate.js';
import adminRoutes from '../../src/modules/admin/admin.routes.js';
import { suspendUserSchema } from '../../src/modules/admin/admin.validation.js';
import {
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    ServiceUnavailableError,
} from '../../src/shared/errors/index.js';

const ADMIN = { id: randomUUID(), role: 'admin' };
const STUDENT = randomUUID();

const profile = (over = {}) => ({
    id: STUDENT,
    full_name: 'Sara',
    role: 'user',
    account_status: 'active',
    suspended_at: null,
    suspended_reason: null,
    suspended_by: null,
    ...over,
});

beforeEach(() => {
    Object.values(m.repo).forEach((fn) => fn.mockReset());
    m.getUser.mockReset();
    m.findProfile.mockReset();
    m.signIn.mockReset();
    m.repo.setAuthBan.mockResolvedValue(undefined);
    m.repo.setAccountStatus.mockImplementation(async (_id, changes) => profile(changes));
});

describe('adminService.suspendUser (N-01)', () => {
    it('suspends in the profile and bans the Auth user', async () => {
        m.repo.findProfileById.mockResolvedValue(profile());

        const result = await adminService.suspendUser(ADMIN, STUDENT, { reason: 'Cheating' });

        expect(m.repo.setAccountStatus).toHaveBeenCalledWith(
            STUDENT,
            expect.objectContaining({
                account_status: 'suspended',
                suspended_reason: 'Cheating',
                suspended_by: ADMIN.id,
                suspended_at: expect.any(String),
            })
        );
        expect(m.repo.setAuthBan).toHaveBeenCalledWith(STUDENT, true);
        expect(result).toMatchObject({ id: STUDENT, account_status: 'suspended', suspended_reason: 'Cheating' });
    });

    it('works without a reason', async () => {
        m.repo.findProfileById.mockResolvedValue(profile());

        await adminService.suspendUser(ADMIN, STUDENT);

        expect(m.repo.setAccountStatus.mock.calls[0][1].suspended_reason).toBeNull();
    });

    it('refuses to suspend yourself', async () => {
        await expect(adminService.suspendUser(ADMIN, ADMIN.id)).rejects.toThrow(BadRequestError);
        expect(m.repo.findProfileById).not.toHaveBeenCalled();
    });

    it('refuses to suspend another admin', async () => {
        m.repo.findProfileById.mockResolvedValue(profile({ role: 'admin' }));

        await expect(adminService.suspendUser(ADMIN, STUDENT)).rejects.toThrow(ForbiddenError);
        expect(m.repo.setAccountStatus).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown user', async () => {
        m.repo.findProfileById.mockResolvedValue(null);

        await expect(adminService.suspendUser(ADMIN, STUDENT)).rejects.toThrow(NotFoundError);
    });

    it('is idempotent and keeps the original reason', async () => {
        m.repo.findProfileById.mockResolvedValue(
            profile({ account_status: 'suspended', suspended_reason: 'First reason' })
        );

        const result = await adminService.suspendUser(ADMIN, STUDENT, { reason: 'Second' });

        expect(m.repo.setAccountStatus).not.toHaveBeenCalled();
        expect(m.repo.setAuthBan).not.toHaveBeenCalled();
        expect(result.suspended_reason).toBe('First reason');
    });

    it('undoes the profile flag if the Auth ban fails', async () => {
        m.repo.findProfileById.mockResolvedValue(profile());
        m.repo.setAuthBan.mockRejectedValue(new Error('auth down'));

        await expect(adminService.suspendUser(ADMIN, STUDENT)).rejects.toThrow(ServiceUnavailableError);

        expect(m.repo.setAccountStatus).toHaveBeenCalledTimes(2);
        expect(m.repo.setAccountStatus.mock.calls[1][1]).toMatchObject({
            account_status: 'active',
            suspended_at: null,
            suspended_reason: null,
            suspended_by: null,
        });
    });
});

describe('adminService.restoreUser (N-01)', () => {
    const suspended = () =>
        profile({
            account_status: 'suspended',
            suspended_at: '2026-11-20T10:00:00Z',
            suspended_reason: 'Cheating',
            suspended_by: ADMIN.id,
        });

    it('clears the suspension and lifts the Auth ban', async () => {
        m.repo.findProfileById.mockResolvedValue(suspended());

        const result = await adminService.restoreUser(ADMIN, STUDENT);

        expect(m.repo.setAccountStatus).toHaveBeenCalledWith(STUDENT, {
            account_status: 'active',
            suspended_at: null,
            suspended_reason: null,
            suspended_by: null,
        });
        expect(m.repo.setAuthBan).toHaveBeenCalledWith(STUDENT, false);
        expect(result).toMatchObject({ account_status: 'active', suspended_reason: null });
    });

    it('is idempotent for an active account', async () => {
        m.repo.findProfileById.mockResolvedValue(profile());

        const result = await adminService.restoreUser(ADMIN, STUDENT);

        expect(m.repo.setAccountStatus).not.toHaveBeenCalled();
        expect(m.repo.setAuthBan).not.toHaveBeenCalled();
        expect(result.account_status).toBe('active');
    });

    it('returns 404 for an unknown user', async () => {
        m.repo.findProfileById.mockResolvedValue(null);

        await expect(adminService.restoreUser(ADMIN, STUDENT)).rejects.toThrow(NotFoundError);
    });

    it('puts the suspension back if the Auth ban cannot be lifted', async () => {
        m.repo.findProfileById.mockResolvedValue(suspended());
        m.repo.setAuthBan.mockRejectedValue(new Error('auth down'));

        await expect(adminService.restoreUser(ADMIN, STUDENT)).rejects.toThrow(ServiceUnavailableError);

        expect(m.repo.setAccountStatus.mock.calls[1][1]).toEqual({
            account_status: 'suspended',
            suspended_at: '2026-11-20T10:00:00Z',
            suspended_reason: 'Cheating',
            suspended_by: ADMIN.id,
        });
    });
});

describe('suspended accounts are blocked everywhere', () => {
    const run = async () => {
        const next = vi.fn();
        const req = { headers: { authorization: 'Bearer good-token' } };

        try {
            await authenticate(req, {}, next);
        } catch (error) {
            return { error, next, req };
        }

        return { error: null, next, req };
    };

    beforeEach(() => {
        m.getUser.mockResolvedValue({ data: { user: { id: STUDENT, email: 's@example.com' } }, error: null });
    });

    it('authenticate rejects a suspended user even with a valid token', async () => {
        m.findProfile.mockResolvedValue(profile({ account_status: 'suspended' }));

        const { error, next } = await run();

        expect(error).toBeInstanceOf(ForbiddenError);
        expect(error.statusCode).toBe(403);
        expect(error.code).toBe('ACCOUNT_SUSPENDED');
        expect(next).not.toHaveBeenCalled();
    });

    it('authenticate reports ACCOUNT_SUSPENDED when Supabase rejects the token of a banned user', async () => {
        m.getUser.mockResolvedValue({ data: { user: null }, error: { code: 'user_banned', status: 403, message: 'User is banned' } });

        const { error, next } = await run();

        expect(error).toBeInstanceOf(ForbiddenError);
        expect(error.code).toBe('ACCOUNT_SUSPENDED');
        expect(next).not.toHaveBeenCalled();
    });

    it('authenticate still reports an ordinary bad token as 401', async () => {
        m.getUser.mockResolvedValue({ data: { user: null }, error: { status: 401, message: 'invalid JWT' } });

        const { error } = await run();

        expect(error.statusCode).toBe(401);
        expect(error.code).toBe('INVALID_TOKEN');
    });

    it('authenticate lets an active user through', async () => {
        m.findProfile.mockResolvedValue(profile());

        const { error, next, req } = await run();

        expect(error).toBeNull();
        expect(next).toHaveBeenCalledOnce();
        expect(req.user.id).toBe(STUDENT);
    });

    it('login is refused with ACCOUNT_SUSPENDED when Supabase reports a banned user', async () => {
        m.signIn.mockResolvedValue({ data: null, error: { code: 'user_banned', status: 400, message: 'User is banned' } });

        await expect(authService.login({ email: 's@example.com', password: 'x' })).rejects.toMatchObject({
            statusCode: 403,
            code: 'ACCOUNT_SUSPENDED',
        });
    });

    it('login is refused when only the profile says suspended', async () => {
        m.signIn.mockResolvedValue({
            data: {
                user: { id: STUDENT, email: 's@example.com' },
                session: { access_token: 't', refresh_token: 'r', expires_in: 3600 },
            },
            error: null,
        });
        m.findProfile.mockResolvedValue(profile({ account_status: 'suspended' }));

        await expect(authService.login({ email: 's@example.com', password: 'x' })).rejects.toMatchObject({
            code: 'ACCOUNT_SUSPENDED',
        });
    });
});

describe('admin routes and validation (N-01)', () => {
    it.each(['/users/:id/suspend', '/users/:id/restore'])('POST %s is registered', (path) => {
        const layer = adminRoutes.stack.find((l) => l.route?.path === path && l.route.methods.post);

        expect(layer).toBeTruthy();
    });

    it('login and admin checks run before every admin route', () => {
        const firstRoute = adminRoutes.stack.findIndex((l) => l.route);
        const before = adminRoutes.stack.slice(0, firstRoute);

        // router.use(authenticate, authorize(ADMIN)) comes first
        expect(before.map((l) => l.name)[0]).toBe('authenticate');
        expect(before.length).toBeGreaterThanOrEqual(2);
    });

    it('suspend body: optional trimmed reason up to 500 characters, nothing else', () => {
        expect(suspendUserSchema.parse({})).toEqual({});
        expect(suspendUserSchema.parse({ reason: '  Cheating  ' })).toEqual({ reason: 'Cheating' });

        for (const bad of [{ reason: '' }, { reason: '   ' }, { reason: 'x'.repeat(501) }, { extra: 1 }, { reason: 5 }]) {
            expect(suspendUserSchema.safeParse(bad).success).toBe(false);
        }
    });
});
