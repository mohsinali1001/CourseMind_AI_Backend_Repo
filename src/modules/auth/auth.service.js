
import { env } from '../../config/env.js';
import {
    supabaseAdmin,
    createAnonClient,
    createUserClient,
} from '../../config/supabase.js';
import { logger } from '../../config/logger.js';
import { authRepository } from './auth.repository.js';
import { ROLES } from '../../shared/constants/roles.js';
import { ERROR_CODES } from '../../shared/constants/errorCodes.js';
import { ACCOUNT_STATUS } from '../../shared/constants/accountStatus.js';
import {
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ServiceUnavailableError,
    TooManyRequestsError,
    UnauthorizedError,
    ValidationError,
} from '../../shared/errors/index.js';

function toSession(session) {
    return {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        token_type: session.token_type,
        expires_in: session.expires_in,
        expires_at: session.expires_at,
    };
}

function toUser(authUser, profile) {
    return {
        id: authUser.id,
        email: authUser.email,
        full_name: profile.full_name,
        role: profile.role,
        avatar_url: profile.avatar_url,
        program: profile.program,
        semester: profile.semester,
        preferred_language: profile.preferred_language,
        created_at: authUser.created_at,
    };
}

/** Translates a Supabase Auth error into one of our own AppErrors. */
function mapAuthError(error) {
    const status = error.status ?? 500;

    switch (error.code) {
        case 'user_already_exists':
        case 'email_exists':
            return new ConflictError(
                'An account with this email already exists',
                ERROR_CODES.EMAIL_ALREADY_REGISTERED
            );
        case 'weak_password':
            return new ValidationError('Password is too weak', [
                { location: 'body', field: 'password', message: error.message },
            ]);
        case 'invalid_credentials':
            return new UnauthorizedError('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
        case 'user_banned':
            return new ForbiddenError(
                'Your account has been suspended. Please contact an administrator.',
                ERROR_CODES.ACCOUNT_SUSPENDED
            );
        case 'email_not_confirmed':
            return new ForbiddenError(
                'Please confirm your email address before logging in',
                ERROR_CODES.EMAIL_NOT_CONFIRMED
            );
        case 'over_request_rate_limit':
        case 'over_email_send_rate_limit':
            return new TooManyRequestsError();
        case 'refresh_token_not_found':
        case 'refresh_token_already_used':
        case 'session_not_found':
        case 'session_expired':
        case 'bad_jwt':
            return new UnauthorizedError(
                'Session expired. Please log in again.',
                ERROR_CODES.INVALID_TOKEN
            );
        default:
    }

    if (/invalid login credentials/i.test(error.message)) {
        return new UnauthorizedError('Invalid email or password', ERROR_CODES.INVALID_CREDENTIALS);
    }
    if (/already registered/i.test(error.message)) {
        return new ConflictError(
            'An account with this email already exists',
            ERROR_CODES.EMAIL_ALREADY_REGISTERED
        );
    }
    if (status === 429) return new TooManyRequestsError();
    if (status >= 500 || error.name === 'AuthRetryableFetchError') {
        return new ServiceUnavailableError('Authentication service is temporarily unavailable');
    }

    logger.warn({ code: error.code, status, message: error.message }, 'Unmapped auth error');
    return new BadRequestError(error.message);
}

/** Verifies either a recovery token_hash (OTP) or an access_token JWT via Supabase Auth. */
async function verifyRecoveryUser({ token_hash, access_token }) {
    if (!token_hash && !access_token) {
        throw new UnauthorizedError(
            'Invalid or expired recovery token',
            ERROR_CODES.INVALID_TOKEN
        );
    }

    if (token_hash && access_token) {
        throw new BadRequestError('Provide either token_hash or access_token, not both');
    }

    const anonClient = createAnonClient();
    const method = access_token ? 'access_token' : 'token_hash';
    const { data, error } = access_token
        ? await anonClient.auth.getUser(access_token)
        : await anonClient.auth.verifyOtp({
              token_hash,
              type: 'recovery',
          });

    if (error || !data?.user?.id) {
        if (error?.code === 'user_banned' || /user is banned/i.test(error?.message ?? '')) {
            throw new ForbiddenError(
                'Your account has been suspended. Please contact an administrator.',
                ERROR_CODES.ACCOUNT_SUSPENDED
            );
        }

        logger.warn(
            { method, error: error?.message, code: error?.code },
            'Password reset token verification failed'
        );
        throw new UnauthorizedError(
            'Invalid or expired recovery token',
            ERROR_CODES.INVALID_TOKEN
        );
    }

    return data.user;
}

export const authService = {
    async register({ email, password, full_name }) {
        const { data, error } = await createAnonClient().auth.signUp({
            email,
            password,
            options: { data: { full_name } },
        });

        if (error) throw mapAuthError(error);

        const user = data.user;

        // With "Confirm email" ON, Supabase hides duplicates by returning a user
        // with no identities instead of an error.
        const isDuplicate =
            !user || (Array.isArray(user.identities) && user.identities.length === 0);
        if (isDuplicate) {
            throw new ConflictError(
                'An account with this email already exists',
                ERROR_CODES.EMAIL_ALREADY_REGISTERED
            );
        }

        return {
            user: {
                id: user.id,
                email: user.email,
                full_name,
                role: ROLES.USER,
                avatar_url: null,
                created_at: user.created_at,
            },
            session: data.session ? toSession(data.session) : null,
            requires_email_confirmation: !data.session,
        };
    },

    async login({ email, password }) {
        const { data, error } = await createAnonClient().auth.signInWithPassword({
            email,
            password,
        });

        if (error) throw mapAuthError(error);

        const db = createUserClient(data.session.access_token);
        const profile = await authRepository.findProfileById(db, data.user.id);
        if (!profile) throw new ForbiddenError('Account profile not found');

        if (profile.account_status === ACCOUNT_STATUS.SUSPENDED) {
            throw new ForbiddenError(
                'Your account has been suspended. Please contact an administrator.',
                ERROR_CODES.ACCOUNT_SUSPENDED
            );
        }

        return {
            user: toUser(data.user, profile),
            session: toSession(data.session),
        };
    },

    async refresh({ refresh_token }) {
        const { data, error } = await createAnonClient().auth.refreshSession({ refresh_token });

        if (error) {
            const status = error.status ?? 400;
            const isTemporary =
                status >= 500 ||
                status === 429 ||
                error.code === 'over_request_rate_limit' ||
                error.name === 'AuthRetryableFetchError';

            // Outages and rate limits keep their own error type; every other
            // failure means the refresh token is unusable, so the user must log in again.
            if (isTemporary) throw mapAuthError(error);

            throw new UnauthorizedError(
                'Session expired. Please log in again.',
                ERROR_CODES.INVALID_TOKEN
            );
        }

        if (!data?.session) {
            throw new UnauthorizedError(
                'Session expired. Please log in again.',
                ERROR_CODES.INVALID_TOKEN
            );
        }

        const db = createUserClient(data.session.access_token);
        const profile = await authRepository.findProfileById(db, data.user.id);
        if (!profile) throw new ForbiddenError('Account profile not found');

        return {
            user: toUser(data.user, profile),
            session: toSession(data.session),
        };
    },

    /** Revokes only the current session. Logging out never fails for the user. */
    async logout(accessToken) {
        const { error } = await supabaseAdmin.auth.admin.signOut(accessToken, 'local');
        if (error) {
            logger.warn({ message: error.message }, 'Session revocation failed during logout');
        }
    },

    getCurrentUser(user) {
        return { ...user };
    },

    async updateProfile({ db, user }, changes) {
        const profile = await authRepository.updateProfile(db, user.id, changes);
        if (!profile) throw new NotFoundError('Profile not found');

        return {
            ...user,
            full_name: profile.full_name,
            avatar_url: profile.avatar_url,
            program: profile.program,
            semester: profile.semester,
            preferred_language: profile.preferred_language,
        };
    },

    async forgotPassword({ email }) {
        const redirectTo = env.auth.passwordResetRedirectUrl;
        logger.debug({ redirectTo }, 'Sending password reset email');

        try {
            const { error } = await createAnonClient().auth.resetPasswordForEmail(
                email,
                {
                    redirectTo,
                }
            );

            if (error) {
                if (
                    error.status === 429 ||
                    error.code === 'over_request_rate_limit' ||
                    error.code === 'over_email_send_rate_limit'
                ) {
                    throw mapAuthError(error);
                }
                logger.warn({ email, code: error.code, message: error.message }, 'Password reset email request note');
            }
        } catch (err) {
            if (err instanceof TooManyRequestsError || err.status === 429) {
                throw err;
            }
            logger.warn({ email, err: err.message }, 'resetPasswordForEmail error caught');
        }

        // Generic success response to prevent email enumeration
        return {
            message: 'If an account exists with this email, a password reset link has been sent.',
        };
    },

    async resetPassword({ token_hash, access_token, password }) {
        // 1. Verify the recovery credential with Supabase Auth
        const verifiedUser = await verifyRecoveryUser({ token_hash, access_token });
        const userId = verifiedUser.id;

        // 2. Reject suspended accounts
        const profile = await authRepository.findProfileById(supabaseAdmin, userId);
        if (profile && profile.account_status === ACCOUNT_STATUS.SUSPENDED) {
            throw new ForbiddenError(
                'Your account has been suspended. Please contact an administrator.',
                ERROR_CODES.ACCOUNT_SUSPENDED
            );
        }

        // 3. Update the user password in Supabase
        const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
            userId,
            { password }
        );

        if (updateError) {
            logger.error({ error: updateError.message, userId }, 'Password update failed');
            if (updateError.code === 'weak_password' || /weak/i.test(updateError.message)) {
                throw new ValidationError('Password is too weak', [
                    { location: 'body', field: 'password', message: updateError.message },
                ]);
            }
            if (
                updateError.code === 'same_password' ||
                /same_password|same password/i.test(updateError.message)
            ) {
                throw new ValidationError('New password cannot be the same as old password', [
                    {
                        location: 'body',
                        field: 'password',
                        message: 'New password cannot be the same as your old password.',
                    },
                ]);
            }
            throw mapAuthError(updateError);
        }

        return {
            message: 'Password updated. Please log in with your new password.',
        };
    },
    async deleteAccount({ user }) {
    const files = await authRepository.getUserDocumentPaths(user.id);

    // Remove the user's stored files before deleting the database account.
    for (const file of files) {
        const { error } = await supabaseAdmin.storage
            .from(file.storage_bucket)
            .remove([file.storage_path]);

        if (error) {
            logger.error(
                { userId: user.id, message: error.message },
                'Account file deletion failed'
            );

            throw new ServiceUnavailableError(
                'Could not delete all stored files. Please try again.'
            );
        }
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id);

    if (error) {
        logger.error(
            { userId: user.id, message: error.message },
            'Account deletion failed'
        );

        throw new ServiceUnavailableError(
            'Account deletion could not be completed.'
        );
    }

    return {
        message: 'Account and associated data deleted successfully.',
    };
},
};
