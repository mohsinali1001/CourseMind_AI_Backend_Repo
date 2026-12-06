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
