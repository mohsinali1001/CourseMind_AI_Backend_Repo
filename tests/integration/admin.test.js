import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { mockAiService } from '../helpers/aiMock.js';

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
    let studentCourse;

    beforeAll(async () => {
        admin = await createTestUser({ label: 'boss', role: 'admin' });
        student = await createTestUser({ label: 'findme', fullName: uniqueName });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(student.accessToken))
            .send({ title: uniqueTitle, course_code: 'ADM-1', semester: 'Fall 2026' });

        expect(created.status).toBe(201);
        studentCourse = created.body.data;

        const topicRes = await api
            .post(`${BASE}/courses/${studentCourse.id}/topics`)
            .set(authHeader(student.accessToken))
            .send({ title: 'Binary Trees' });
        expect(topicRes.status).toBe(201);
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

    it("lists every user's courses with owner details and document/topic counts", async () => {
        const res = await asAdmin(`/admin/courses?search=${encodeURIComponent(uniqueTitle)}`);

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toMatchObject({
            id: studentCourse.id,
            title: uniqueTitle,
            course_code: 'ADM-1',
            semester: 'Fall 2026',
            user_id: student.id,
            owner: {
                id: student.id,
                full_name: uniqueName,
                email: student.email,
            },
            documents_count: 0,
            topics_count: 1,
        });
        expect(res.body.data[0].created_at).toBeTruthy();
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

describe('Student routes: owner-only isolation from admin', () => {
    let admin;
    let owner;
    let course;
    let ai;

    beforeAll(async () => {
        admin = await createTestUser({ label: 'adm-iso', role: 'admin' });
        owner = await createTestUser({ label: 'own-iso' });

        const created = await api
            .post(`${BASE}/courses`)
            .set(authHeader(owner.accessToken))
            .send({ title: `Owner Only ${runId}` });
        expect(created.status).toBe(201);
        course = created.body.data;

        ai = mockAiService(({ url }) => {
            if (String(url).includes('/sessions')) {
                return {
                    status: 200,
                    body: { session_id: randomUUID(), total_questions: 1, questions: [] },
                };
            }
            return { status: 200, body: { ok: true, topics: [] } };
        });
    });

    afterAll(() => {
        ai?.restore();
    });

    beforeEach(() => {
        ai?.reset();
    });

    it.each([
        ['GET', (id) => `/courses/${id}`, undefined, 200],
        ['GET', (id) => `/courses/${id}/documents`, undefined, 200],
        ['GET', (id) => `/courses/${id}/ml/readiness`, undefined, 200],
        ['GET', (id) => `/courses/${id}/ai/agents/course-dashboard`, undefined, 200],
        ['POST', (id) => `/courses/${id}/ai/practice/questions`, {}, 200],
        ['POST', (id) => `/courses/${id}/ai/practice/formats/sessions`, { question_ids: [randomUUID()] }, 201],
        ['GET', (id) => `/courses/${id}/practice/attempts`, undefined, 200],
        ['GET', (id) => `/courses/${id}/ai/practice/past-paper/questions`, undefined, 200],
    ])(
        '%s %s returns 200/201 for owner and 404 for admin without calling AI',
        async (method, buildPath, body, ownerStatus) => {
            const path = `${BASE}${buildPath(course.id)}`;
            const m = method.toLowerCase();

            const ownerReq = api[m](path).set(authHeader(owner.accessToken));
            const ownerRes = body !== undefined ? await ownerReq.send(body) : await ownerReq;
            expect(ownerRes.status).toBe(ownerStatus);

            ai.reset();

            const adminReq = api[m](path).set(authHeader(admin.accessToken));
            const adminRes = body !== undefined ? await adminReq.send(body) : await adminReq;
            expect(adminRes.status).toBe(404);
            expect(adminRes.body.error.code).toBe('NOT_FOUND');
            expect(ai.calls).toHaveLength(0);
        }
    );
});