import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('env password reset redirect URL startup logging', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
        vi.resetModules();
        vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
    });

    afterEach(() => {
        process.env = { ...originalEnv };
        vi.restoreAllMocks();
    });

    it('logs a warning when PASSWORD_RESET_REDIRECT_URL is not set and logs the fallback URL', async () => {
        process.env.NODE_ENV = 'development';
        process.env.SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_ANON_KEY = 'anon-key';
        process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
        process.env.CLIENT_URL = 'https://app.coursemind.ai';
        delete process.env.PASSWORD_RESET_REDIRECT_URL;

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

        const { env } = await import('../../src/config/env.js');

        expect(env.auth.passwordResetRedirectUrl).toBe('https://app.coursemind.ai/reset-password');
        expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining('PASSWORD_RESET_REDIRECT_URL is not set')
        );
        expect(infoSpy).toHaveBeenCalledWith(
            expect.stringContaining('https://app.coursemind.ai/reset-password')
        );
    });

    it('does not warn when PASSWORD_RESET_REDIRECT_URL is configured', async () => {
        process.env.NODE_ENV = 'production';
        process.env.SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_ANON_KEY = 'anon-key';
        process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
        process.env.PASSWORD_RESET_REDIRECT_URL = 'https://app.coursemind.ai/reset-password';

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

        const { env } = await import('../../src/config/env.js');

        expect(env.auth.passwordResetRedirectUrl).toBe('https://app.coursemind.ai/reset-password');
        expect(warnSpy).not.toHaveBeenCalled();
        expect(infoSpy).toHaveBeenCalledWith(
            expect.stringContaining('https://app.coursemind.ai/reset-password')
        );
    });
});

describe('authService.forgotPassword', () => {
    const resetPasswordForEmail = vi.fn();
    const debugSpy = vi.fn();

    beforeEach(() => {
        vi.resetModules();
        resetPasswordForEmail.mockReset().mockResolvedValue({ data: {}, error: null });
        debugSpy.mockReset();
    });

    it('logs redirectTo at debug level and returns generic success response', async () => {
        vi.doMock('../../src/config/supabase.js', () => ({
            supabaseAdmin: {},
            createAnonClient: () => ({
                auth: { resetPasswordForEmail },
            }),
            createUserClient: vi.fn(),
        }));
        vi.doMock('../../src/config/logger.js', () => ({
            logger: {
                debug: debugSpy,
                warn: vi.fn(),
                info: vi.fn(),
                error: vi.fn(),
            },
        }));

        const { authService } = await import('../../src/modules/auth/auth.service.js');
        const { env } = await import('../../src/config/env.js');

        const result = await authService.forgotPassword({ email: 'student@example.com' });

        expect(result).toEqual({
            message: 'If an account exists with this email, a password reset link has been sent.',
        });
        expect(debugSpy).toHaveBeenCalledWith(
            { redirectTo: env.auth.passwordResetRedirectUrl },
            expect.any(String)
        );
        expect(resetPasswordForEmail).toHaveBeenCalledWith('student@example.com', {
            redirectTo: env.auth.passwordResetRedirectUrl,
        });
    });
});

describe('resetPasswordSchema validation', () => {
    it('accepts a valid token_hash payload', async () => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        const result = resetPasswordSchema.safeParse({
            token_hash: 'valid-recovery-hash',
            password: 'NewPassword123',
        });
        expect(result.success).toBe(true);
        expect(result.data).toEqual({
            token_hash: 'valid-recovery-hash',
            password: 'NewPassword123',
        });
    });

    it('accepts a valid access_token payload', async () => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        const result = resetPasswordSchema.safeParse({
            access_token: 'valid-access-jwt',
            password: 'NewPassword123',
        });
        expect(result.success).toBe(true);
        expect(result.data).toEqual({
            access_token: 'valid-access-jwt',
            password: 'NewPassword123',
        });
    });

    it('rejects supplying both token_hash and access_token together', async () => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        const result = resetPasswordSchema.safeParse({
            token_hash: 'recovery-hash',
            access_token: 'access-jwt',
            password: 'NewPassword123',
        });
        expect(result.success).toBe(false);
    });

    it('rejects when both credentials are missing', async () => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        const result = resetPasswordSchema.safeParse({
            password: 'NewPassword123',
        });
        expect(result.success).toBe(false);
        expect(result.error.issues.some((i) => i.path.join('.') === 'token_hash')).toBe(true);
    });

    it.each(['', '   '])('rejects empty access_token %j', async (access_token) => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        const result = resetPasswordSchema.safeParse({
            access_token,
            password: 'NewPassword123',
        });
        expect(result.success).toBe(false);
    });

    it.each(['', '   '])('rejects empty token_hash %j', async (token_hash) => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        const result = resetPasswordSchema.safeParse({
            token_hash,
            password: 'NewPassword123',
        });
        expect(result.success).toBe(false);
    });

    it('rejects missing password', async () => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        expect(resetPasswordSchema.safeParse({ token_hash: 'hash' }).success).toBe(false);
        expect(resetPasswordSchema.safeParse({ access_token: 'jwt' }).success).toBe(false);
    });

    it.each([
        ['too short', 'Abc1234'],
        ['longer than 72 chars', `Ab1${'x'.repeat(70)}`],
        ['without a letter', '12345678'],
        ['without a number', 'PasswordOnly'],
    ])('rejects weak password (%s)', async (_label, password) => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        expect(resetPasswordSchema.safeParse({ token_hash: 'hash', password }).success).toBe(false);
        expect(resetPasswordSchema.safeParse({ access_token: 'jwt', password }).success).toBe(false);
    });

    it('rejects unexpected user_id field due to strict mode', async () => {
        vi.resetModules();
        const { resetPasswordSchema } = await import('../../src/modules/auth/auth.validation.js');
        expect(
            resetPasswordSchema.safeParse({
                token_hash: 'hash',
                password: 'NewPassword123',
                user_id: 'attacker-id',
            }).success
        ).toBe(false);
        expect(
            resetPasswordSchema.safeParse({
                access_token: 'jwt',
                password: 'NewPassword123',
                user_id: 'attacker-id',
            }).success
        ).toBe(false);
    });
});

describe('authService.resetPassword (token_hash and access_token flows)', () => {
    const verifyOtp = vi.fn();
    const getUser = vi.fn();
    const updateUserById = vi.fn();
    const findProfileById = vi.fn();
    const loggerSpies = {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    };

    const VERIFIED_USER_ID = 'verified-user-uuid-123';
    const ACTIVE_PROFILE = {
        id: VERIFIED_USER_ID,
        account_status: 'active',
        role: 'user',
    };

    async function loadAuthService() {
        vi.resetModules();
        vi.doMock('../../src/config/supabase.js', () => ({
            supabaseAdmin: {
                auth: {
                    admin: { updateUserById },
                },
            },
            createAnonClient: () => ({
                auth: {
                    verifyOtp,
                    getUser,
                },
            }),
            createUserClient: vi.fn(),
        }));
        vi.doMock('../../src/modules/auth/auth.repository.js', () => ({
            authRepository: {
                findProfileById,
            },
        }));
        vi.doMock('../../src/config/logger.js', () => ({
            logger: loggerSpies,
        }));

        const [{ authService }, errors] = await Promise.all([
            import('../../src/modules/auth/auth.service.js'),
            import('../../src/shared/errors/index.js'),
        ]);
        return { authService, ...errors };
    }

    beforeEach(() => {
        verifyOtp.mockReset();
        getUser.mockReset();
        updateUserById.mockReset();
        findProfileById.mockReset();
        Object.values(loggerSpies).forEach((fn) => fn.mockReset());

        findProfileById.mockResolvedValue(ACTIVE_PROFILE);
        updateUserById.mockResolvedValue({ data: { user: { id: VERIFIED_USER_ID } }, error: null });
    });

    describe('token_hash recovery flow', () => {
        it('verifies valid recovery token_hash and updates password', async () => {
            verifyOtp.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            const { authService } = await loadAuthService();

            const result = await authService.resetPassword({
                token_hash: 'valid-token-hash-secret',
                password: 'NewPassword123',
            });

            expect(verifyOtp).toHaveBeenCalledWith({
                token_hash: 'valid-token-hash-secret',
                type: 'recovery',
            });
            expect(getUser).not.toHaveBeenCalled();
            expect(findProfileById).toHaveBeenCalledWith(expect.anything(), VERIFIED_USER_ID);
            expect(updateUserById).toHaveBeenCalledWith(VERIFIED_USER_ID, {
                password: 'NewPassword123',
            });
            expect(result).toEqual({
                message: 'Password updated. Please log in with your new password.',
            });
        });

        it('rejects invalid token_hash and never calls updateUserById', async () => {
            verifyOtp.mockResolvedValue({
                data: { user: null },
                error: { message: 'Token invalid', code: 'otp_invalid' },
            });
            const { authService, UnauthorizedError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    token_hash: 'bad-token-hash',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(UnauthorizedError);

            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects expired token_hash and never calls updateUserById', async () => {
            verifyOtp.mockResolvedValue({
                data: { user: null },
                error: { message: 'Token has expired or is invalid', code: 'otp_expired' },
            });
            const { authService, UnauthorizedError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    token_hash: 'expired-token-hash',
                    password: 'NewPassword123',
                })
            ).rejects.toMatchObject({
                statusCode: 401,
                code: 'INVALID_TOKEN',
                message: 'Invalid or expired recovery token',
            });
            expect(UnauthorizedError).toBeDefined();
            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects when Supabase returns no user and never calls updateUserById', async () => {
            verifyOtp.mockResolvedValue({
                data: { user: null },
                error: null,
            });
            const { authService, UnauthorizedError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    token_hash: 'orphan-token-hash',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(UnauthorizedError);

            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects suspended account and never updates password', async () => {
            verifyOtp.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            findProfileById.mockResolvedValue({ ...ACTIVE_PROFILE, account_status: 'suspended' });
            const { authService, ForbiddenError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    token_hash: 'valid-token-hash',
                    password: 'NewPassword123',
                })
            ).rejects.toMatchObject({
                statusCode: 403,
                code: 'ACCOUNT_SUSPENDED',
            });
            expect(ForbiddenError).toBeDefined();
            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects weak password reported by Supabase updateUserById', async () => {
            verifyOtp.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            updateUserById.mockResolvedValue({
                data: null,
                error: { code: 'weak_password', message: 'Password is too weak' },
            });
            const { authService, ValidationError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    token_hash: 'valid-token-hash',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(ValidationError);
        });

        it('rejects same-password reported by Supabase updateUserById', async () => {
            verifyOtp.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            updateUserById.mockResolvedValue({
                data: null,
                error: {
                    code: 'same_password',
                    message: 'New password should be different from the old password.',
                },
            });
            const { authService, ValidationError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    token_hash: 'valid-token-hash',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(ValidationError);
        });
    });

    describe('access_token recovery flow', () => {
        it('verifies valid access_token via getUser and updates password using verified user id', async () => {
            getUser.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID, email: 'student@example.com' } },
                error: null,
            });
            const { authService } = await loadAuthService();

            const result = await authService.resetPassword({
                access_token: 'valid-recovery-jwt-secret',
                password: 'NewPassword123',
            });

            expect(getUser).toHaveBeenCalledWith('valid-recovery-jwt-secret');
            expect(verifyOtp).not.toHaveBeenCalled();
            expect(findProfileById).toHaveBeenCalledWith(expect.anything(), VERIFIED_USER_ID);
            expect(updateUserById).toHaveBeenCalledWith(VERIFIED_USER_ID, {
                password: 'NewPassword123',
            });
            expect(result).toEqual({
                message: 'Password updated. Please log in with your new password.',
            });
        });

        it('rejects invalid access_token and never calls updateUserById', async () => {
            getUser.mockResolvedValue({
                data: { user: null },
                error: { message: 'invalid JWT', code: 'bad_jwt', status: 401 },
            });
            const { authService, UnauthorizedError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    access_token: 'invalid-jwt-secret',
                    password: 'NewPassword123',
                })
            ).rejects.toMatchObject({
                statusCode: 401,
                code: 'INVALID_TOKEN',
                message: 'Invalid or expired recovery token',
            });
            expect(UnauthorizedError).toBeDefined();
            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects expired access_token and never calls updateUserById', async () => {
            getUser.mockResolvedValue({
                data: { user: null },
                error: { message: 'token is expired', code: 'session_expired', status: 401 },
            });
            const { authService, UnauthorizedError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    access_token: 'expired-jwt-secret',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(UnauthorizedError);

            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects on Supabase verification error and never calls updateUserById', async () => {
            getUser.mockResolvedValue({
                data: { user: null },
                error: { name: 'AuthRetryableFetchError', message: 'Upstream auth failure', status: 503 },
            });
            const { authService, UnauthorizedError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    access_token: 'any-jwt',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(UnauthorizedError);

            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects missing verified user (null user or missing id) and never calls updateUserById', async () => {
            getUser.mockResolvedValue({
                data: { user: null },
                error: null,
            });
            const { authService, UnauthorizedError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    access_token: 'jwt-without-user',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(UnauthorizedError);

            getUser.mockResolvedValue({
                data: { user: { email: 'missing-id@example.com' } },
                error: null,
            });

            await expect(
                authService.resetPassword({
                    access_token: 'jwt-without-user-id',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(UnauthorizedError);

            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects suspended account (profile suspended or auth user_banned) and never updates password', async () => {
            getUser.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            findProfileById.mockResolvedValue({ ...ACTIVE_PROFILE, account_status: 'suspended' });
            const { authService, ForbiddenError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    access_token: 'suspended-user-jwt',
                    password: 'NewPassword123',
                })
            ).rejects.toMatchObject({
                statusCode: 403,
                code: 'ACCOUNT_SUSPENDED',
            });

            getUser.mockResolvedValue({
                data: { user: null },
                error: { code: 'user_banned', status: 403, message: 'User is banned' },
            });

            await expect(
                authService.resetPassword({
                    access_token: 'banned-user-jwt',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(ForbiddenError);

            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('rejects weak password reported by Supabase updateUserById', async () => {
            getUser.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            updateUserById.mockResolvedValue({
                data: null,
                error: { code: 'weak_password', message: 'Password is too weak' },
            });
            const { authService, ValidationError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    access_token: 'valid-jwt',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(ValidationError);
        });

        it('rejects same-password reported by Supabase updateUserById', async () => {
            getUser.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            updateUserById.mockResolvedValue({
                data: null,
                error: {
                    code: 'same_password',
                    message: 'New password should be different from the old password.',
                },
            });
            const { authService, ValidationError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    access_token: 'valid-jwt',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(ValidationError);
        });

        it('ignores any request-supplied user_id / userId and updates only verified Supabase user id', async () => {
            getUser.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            const { authService } = await loadAuthService();

            await authService.resetPassword({
                access_token: 'valid-jwt',
                password: 'NewPassword123',
                user_id: 'attacker-spoofed-id',
                userId: 'attacker-spoofed-id-2',
            });

            expect(findProfileById).toHaveBeenCalledWith(expect.anything(), VERIFIED_USER_ID);
            expect(updateUserById).toHaveBeenCalledWith(VERIFIED_USER_ID, {
                password: 'NewPassword123',
            });
            expect(updateUserById).not.toHaveBeenCalledWith('attacker-spoofed-id', expect.anything());
        });
    });

    describe('security guarantees', () => {
        it('never logs access_token, token_hash, or password on verification or update failure', async () => {
            const secretJwt = 'super-secret-recovery-jwt-987654';
            const secretHash = 'super-secret-token-hash-987654';
            const secretPassword = 'SuperSecretPassword99';

            getUser.mockResolvedValue({
                data: { user: null },
                error: { message: 'invalid JWT', code: 'bad_jwt' },
            });
            verifyOtp.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            updateUserById.mockResolvedValue({
                data: null,
                error: { code: 'weak_password', message: 'Password is too weak' },
            });

            const { authService } = await loadAuthService();

            await expect(
                authService.resetPassword({ access_token: secretJwt, password: secretPassword })
            ).rejects.toThrow();

            await expect(
                authService.resetPassword({ token_hash: secretHash, password: secretPassword })
            ).rejects.toThrow();

            const allLoggedText = JSON.stringify(
                Object.values(loggerSpies).flatMap((spy) => spy.mock.calls)
            );
            expect(allLoggedText).not.toContain(secretJwt);
            expect(allLoggedText).not.toContain(secretHash);
            expect(allLoggedText).not.toContain(secretPassword);
        });

        it('rejects when both credentials are passed directly to authService.resetPassword', async () => {
            const { authService, BadRequestError } = await loadAuthService();

            await expect(
                authService.resetPassword({
                    token_hash: 'hash-1',
                    access_token: 'jwt-1',
                    password: 'NewPassword123',
                })
            ).rejects.toBeInstanceOf(BadRequestError);

            expect(verifyOtp).not.toHaveBeenCalled();
            expect(getUser).not.toHaveBeenCalled();
            expect(updateUserById).not.toHaveBeenCalled();
        });

        it('never exposes service-role credentials in responses or errors', async () => {
            const { env } = await import('../../src/config/env.js');
            getUser.mockResolvedValue({
                data: { user: { id: VERIFIED_USER_ID } },
                error: null,
            });
            const { authService } = await loadAuthService();

            const result = await authService.resetPassword({
                access_token: 'valid-jwt',
                password: 'NewPassword123',
            });
            expect(JSON.stringify(result)).not.toContain(env.supabase.serviceRoleKey);
        });

        it('keeps authLimiter rate limiter attached to POST /reset-password', async () => {
            vi.resetModules();
            const [{ default: authRoutes }, { authLimiter }] = await Promise.all([
                import('../../src/modules/auth/auth.routes.js'),
                import('../../src/middleware/rateLimiter.js'),
            ]);

            const layer = authRoutes.stack.find(
                (l) => l.route?.path === '/reset-password' && l.route.methods.post
            );
            expect(layer).toBeTruthy();

            const handles = layer.route.stack.map((s) => s.handle);
            expect(handles).toContain(authLimiter);
        });
    });
});
