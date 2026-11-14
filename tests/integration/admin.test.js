import { describe, it, expect, beforeAll } from 'vitest';
import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';

describe('Admin routes: access control', () => {
    let student;

    beforeAll(async () => {
        student = await createTestUser({ label: 'plain' });
    });

    it.each(['/admin/stats', '/admin/users', '/admin/courses'])(
        'GET %s requires a token',
        async (path) => {
            const res = await api.get(`${BASE}${path}`);
            expect(res.status).toBe(401);
        }
    );

    it.each(['/admin/stats', '/admin/users', '/admin/courses'])(
        'GET %s is forbidden for a normal user',
        async (path) => {
            const res = await api.get(`${BASE}${path}`).set(authHeader(student.accessToken));

            expect(res.status).toBe(403);
            expect(res.body.error.code).toBe('FORBIDDEN');
        }
    );
});

describe('Admin routes: data', () => {
    const uniqueName = `Findable ${runId}`;
    const uniqueTitle = `Admin Visible ${runId}`;
    let admin;
    let student;

    beforeAll(async () => {
        admin = await createTestUser({ label: 'boss', role: 'admin' });
        student = await createTestUser({ label: 'findme', fullName: uniqueName });

        await api
            .post(`${BASE}/courses`)
            .set(authHeader(student.accessToken))
            .send({ title: uniqueTitle, course_code: 'ADM-1' });
    });

    const asAdmin = (path) => api.get(`${BASE}${path}`).set(authHeader(admin.accessToken));

    it('returns platform statistics', async () => {
        const res = await asAdmin('/admin/stats');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({
            total_users: expect.any(Number),
            total_admins: expect.any(Number),
            new_users_last_7_days: expect.any(Number),
            total_courses: expect.any(Number),
            new_courses_last_7_days: expect.any(Number),
        });
        expect(res.body.data.total_users).toBeGreaterThanOrEqual(2);
        expect(res.body.data.total_admins).toBeGreaterThanOrEqual(1);
        expect(res.body.data.total_courses).toBeGreaterThanOrEqual(1);
        expect(res.body.data.new_users_last_7_days).toBeGreaterThanOrEqual(2);
    });

    it('lists users with email, role and pagination meta', async () => {
        const res = await asAdmin('/admin/users?limit=5');

        expect(res.status).toBe(200);
        expect(res.body.data.length).toBeGreaterThan(0);
        expect(res.body.data.length).toBeLessThanOrEqual(5);
        expect(res.body.meta).toMatchObject({ page: 1, limit: 5 });
        expect(res.body.data[0]).toHaveProperty('email');
        expect(res.body.data[0]).toHaveProperty('role');
        expect(res.body.data[0]).toHaveProperty('last_sign_in_at');
    });

    it('finds a user by name and returns their email', async () => {
        const res = await asAdmin(`/admin/users?search=${encodeURIComponent(uniqueName)}`);

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toMatchObject({
            id: student.id,
            email: student.email,
            full_name: uniqueName,
            role: 'user',
        });
    });

    it('never exposes password data in the user list', async () => {
        const res = await asAdmin(`/admin/users?search=${encodeURIComponent(uniqueName)}`);
        expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    });

    it("lists every user's courses with owner details", async () => {
        const res = await asAdmin(`/admin/courses?search=${encodeURIComponent(uniqueTitle)}`);

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toMatchObject({
            title: uniqueTitle,
            user_id: student.id,
            owner: { id: student.id, full_name: uniqueName },
        });
    });

    it('validates pagination parameters', async () => {
        const tooMany = await asAdmin('/admin/users?limit=1000');
        const badPage = await asAdmin('/admin/courses?page=0');

        expect(tooMany.status).toBe(400);
        expect(badPage.status).toBe(400);
    });

    it('returns an empty page beyond the last page', async () => {
        const res = await asAdmin('/admin/users?limit=5&page=9999');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
    });
});