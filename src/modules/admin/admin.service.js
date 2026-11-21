import { adminRepository } from './admin.repository.js';
import { ROLES } from '../../shared/constants/roles.js';
import { getPagination, buildPaginationMeta } from '../../shared/utils/pagination.js';
import { adminProcessingRepository } from './admin.processing.repository.js';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const adminService = {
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
        const owners = ownerIds.length > 0 ? await adminRepository.findProfilesByIds(db, ownerIds) : [];
        const ownersById = new Map(owners.map((owner) => [owner.id, owner]));

        const courses = rows.map((course) => ({
            ...course,
            owner: ownersById.get(course.user_id) ?? null,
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