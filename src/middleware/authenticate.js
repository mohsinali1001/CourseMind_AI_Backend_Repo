import { supabaseAdmin, createUserClient } from '../config/supabase.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import {
    UnauthorizedError,
    ForbiddenError,
    ServiceUnavailableError,
} from '../shared/errors/index.js';
import { ERROR_CODES } from '../shared/constants/errorCodes.js';
import { ACCOUNT_STATUS } from '../shared/constants/accountStatus.js';

/**
 * Verifies the Bearer token with Supabase Auth, then attaches:
 *   req.user        { id, email, full_name, role, avatar_url }
 *   req.accessToken the raw JWT
 *   req.db          a Supabase client that acts AS this user (RLS applies)
 */
export async function authenticate(req, _res, next) {
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
        throw new UnauthorizedError('Authentication required');
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
        throw new UnauthorizedError('Authentication required');
    }

    const { data, error } = await supabaseAdmin.auth.getUser(token);

    if (error || !data?.user) {
        // N-01: Supabase itself may reject a banned (suspended) user's token.
        // Report that as a suspension, not as an expired token.
        if (error?.code === 'user_banned' || /user is banned/i.test(error?.message ?? '')) {
            throw new ForbiddenError(
                'Your account has been suspended. Please contact an administrator.',
                ERROR_CODES.ACCOUNT_SUSPENDED
            );
        }

        const unreachable =
            (error?.status && error.status >= 500) ||
            error?.name === 'AuthRetryableFetchError';

        if (unreachable) {
            throw new ServiceUnavailableError('Authentication service is temporarily unavailable');
        }
        throw new UnauthorizedError('Invalid or expired token', ERROR_CODES.INVALID_TOKEN);
    }

    const db = createUserClient(token);
    const profile = await authRepository.findProfileById(db, data.user.id);

    if (!profile) {
        throw new ForbiddenError('Account profile not found');
    }

    // N-01: a suspended account is blocked immediately, even if its access
    // token has not expired yet.
    if (profile.account_status === ACCOUNT_STATUS.SUSPENDED) {
        throw new ForbiddenError(
            'Your account has been suspended. Please contact an administrator.',
            ERROR_CODES.ACCOUNT_SUSPENDED
        );
    }

    req.accessToken = token;
    req.db = db;
    req.user = {
        id: data.user.id,
        email: data.user.email,
        full_name: profile.full_name,
        role: profile.role,
        avatar_url: profile.avatar_url,
    };

    next();
}
