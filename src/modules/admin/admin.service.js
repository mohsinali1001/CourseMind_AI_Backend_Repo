import { adminRepository } from './admin.repository.js';
import { ROLES } from '../../shared/constants/roles.js';
import { getPagination, buildPaginationMeta } from '../../shared/utils/pagination.js';
import { adminProcessingRepository } from './admin.processing.repository.js';
import { ACCOUNT_STATUS } from '../../shared/constants/accountStatus.js';
import { logger } from '../../config/logger.js';
import {
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    ServiceUnavailableError,
} from '../../shared/errors/index.js';

const toAdminUser = (profile) => ({
    id: profile.id,
    full_name: profile.full_name,
    role: profile.role,
    account_status: profile.account_status,
    suspended_at: profile.suspended_at ?? null,
    suspended_reason: profile.suspended_reason ?? null,
});
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const adminService = {
    /**
     * N-01: suspend a student account.
     * Blocks existing sessions at once (profile flag) and new sign-ins
     * (Supabase Auth ban). Idempotent.
     */
    async suspendUser(admin, userId, { reason } = {}) {
        if (userId === admin.id) {
            throw new BadRequestError('You cannot suspend your own account');
        }

        const profile = await adminRepository.findProfileById(userId);
        if (!profile) throw new NotFoundError('User not found');

        if (profile.role === ROLES.ADMIN) {
            throw new ForbiddenError(
                'Admin accounts cannot be suspended. Change the role first.'
            );
        }

        if (profile.account_status === ACCOUNT_STATUS.SUSPENDED) {
            return toAdminUser(profile);
        }

        const updated = await adminRepository.setAccountStatus(userId, {
            account_status: ACCOUNT_STATUS.SUSPENDED,
            suspended_at: new Date().toISOString(),
            suspended_reason: reason ?? null,
            suspended_by: admin.id,
        });

        try {
            await adminRepository.setAuthBan(userId, true);
        } catch (error) {
            // Keep both systems consistent: undo the flag.
            await adminRepository.setAccountStatus(userId, {
                account_status: ACCOUNT_STATUS.ACTIVE,
                suspended_at: null,
                suspended_reason: null,
                suspended_by: null,
            }).catch(() => {});

            logger.error({ userId, message: error?.message }, 'Could not ban auth user');
            throw new ServiceUnavailableError('Could not suspend the account. Please try again.');
        }

        logger.info({ adminId: admin.id, userId, reason: reason ?? null }, 'Account suspended');
        return toAdminUser(updated);
    },

    /** N-01: lift a suspension. Idempotent. */
    async restoreUser(admin, userId) {
        const profile = await adminRepository.findProfileById(userId);
        if (!profile) throw new NotFoundError('User not found');

        if (profile.account_status !== ACCOUNT_STATUS.SUSPENDED) {
            return toAdminUser(profile);
        }

        const updated = await adminRepository.setAccountStatus(userId, {
            account_status: ACCOUNT_STATUS.ACTIVE,
            suspended_at: null,
            suspended_reason: null,
            suspended_by: null,
        });

        try {
            await adminRepository.setAuthBan(userId, false);
        } catch (error) {
            // Still banned in Auth: put the suspension back.
            await adminRepository.setAccountStatus(userId, {
                account_status: ACCOUNT_STATUS.SUSPENDED,
                suspended_at: profile.suspended_at,
                suspended_reason: profile.suspended_reason,
                suspended_by: profile.suspended_by,
            }).catch(() => {});

            logger.error({ userId, message: error?.message }, 'Could not unban auth user');
            throw new ServiceUnavailableError('Could not restore the account. Please try again.');
        }

        logger.info({ adminId: admin.id, userId }, 'Account restored');
        return toAdminUser(updated);
    },

    async getStats(db) {
        const since = new Date(Date.now() - SEVEN_DAYS_MS).toISOString();

        const [totalUsers, totalAdmins, newUsers, totalCourses, newCourses] = await Promise.all([
            adminRepository.countProfiles(db),
            adminRepository.countProfiles(db, { role: ROLES.ADMIN }),
            adminRepository.countProfiles(db, { since }),
            adminRepository.countCourses(db),
            adminRepository.countCourses(db, { since }),
        ]);

        return {
            total_users: totalUsers,
            total_admins: totalAdmins,
            new_users_last_7_days: newUsers,
            total_courses: totalCourses,
            new_courses_last_7_days: newCourses,
        };
    },

    async listUsers(db, query) {
        const { page, limit, from, to } = getPagination(query);
        const { rows, total } = await adminRepository.findProfiles(db, {
            from,
            to,
            search: query.search,
        });

        // One lookup per row (max 50). Acceptable for an MVP admin screen.
        const users = await Promise.all(
            rows.map(async (profile) => {
                const authUser = await adminRepository.findAuthUserById(profile.id);
                return {
                    id: profile.id,
                    email: authUser?.email ?? null,
                    full_name: profile.full_name,
                    role: profile.role,
                    avatar_url: profile.avatar_url,
                    account_status: profile.account_status,
                    suspended_at: profile.suspended_at ?? null,
                    suspended_reason: profile.suspended_reason ?? null,
                    created_at: profile.created_at,
                    last_sign_in_at: authUser?.last_sign_in_at ?? null,
                };
            })
        );

        return { users, meta: buildPaginationMeta({ page, limit, total }) };
    },

    async listCourses(db, query) {
        const { page, limit, from, to } = getPagination(query);
        const { rows, total } = await adminRepository.findCourses(db, {
            from,
            to,
            search: query.search,
        });

        const ownerIds = [...new Set(rows.map((course) => course.user_id))];
        const courseIds = rows.map((course) => course.id);

        const [owners, authEntries, documentsByCourse, topicsByCourse] = await Promise.all([
            ownerIds.length > 0 ? adminRepository.findProfilesByIds(db, ownerIds) : [],
            Promise.all(
                ownerIds.map(async (ownerId) => [
                    ownerId,
                    await adminRepository.findAuthUserById(ownerId),
                ])
            ),
            adminRepository.countByCourseIds('documents', courseIds),
            adminRepository.countByCourseIds('syllabus_topics', courseIds),
        ]);

        const authById = new Map(authEntries);
        const ownersById = new Map(
            owners.map((owner) => [
                owner.id,
                {
                    ...owner,
                    email: authById.get(owner.id)?.email ?? null,
                },
            ])
        );

        const courses = rows.map((course) => ({
            ...course,
            owner: ownersById.get(course.user_id) ?? null,
            documents_count: documentsByCourse.get(course.id) ?? 0,
            topics_count: topicsByCourse.get(course.id) ?? 0,
        }));

        return { courses, meta: buildPaginationMeta({ page, limit, total }) };
    },
    async getProcessingMonitor() {
    const [counts, failures, oldestQueuedAt] = await Promise.all([
        adminProcessingRepository.getJobCounts(),
        adminProcessingRepository.getRecentFailures(20),
        adminProcessingRepository.getOldestQueuedJob(),
    ]);

    return {
        queue: {
            queued: counts.queued,
            processing: counts.processing,
            completed: counts.completed,
            failed: counts.failed,
            oldest_queued_at: oldestQueuedAt,
        },
        recent_failures: failures,
    };
},
};