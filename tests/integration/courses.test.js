import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser } from '../helpers/testUsers.js';

const createCourse = (token, body) =>
    api.post(`${BASE}/courses`).set(authHeader(token)).send(body);

describe('Courses: authentication', () => {
    it.each([
        ['GET', '/courses'],
        ['POST', '/courses'],
        ['GET', `/courses/${randomUUID()}`],
        ['PATCH', `/courses/${randomUUID()}`],
        ['DELETE', `/courses/${randomUUID()}`],
    ])('%s %s requires a token', async (method, path) => {
        const res = await api[method.toLowerCase()](`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
});

describe('Courses: create', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'creator' });
    });

    it('creates a course with all fields', async () => {
        const res = await createCourse(user.accessToken, {
            title: '  Data Structures  ',
            course_code: 'CS-201',
            semester: 'Fall 2026',
            description: 'Arrays, lists, trees and graphs',
        });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toMatchObject({
            title: 'Data Structures',
            course_code: 'CS-201',
            semester: 'Fall 2026',
            description: 'Arrays, lists, trees and graphs',
            user_id: user.id,
        });
        expect(res.body.data.id).toMatch(/^[0-9a-f-]{36}$/);
        expect(res.body.data.created_at).toBeTruthy();
    });

    it('creates a course with only a title; optional fields are null', async () => {
        const res = await createCourse(user.accessToken, { title: 'Minimal Course' });

        expect(res.status).toBe(201);
        expect(res.body.data.course_code).toBeNull();
        expect(res.body.data.semester).toBeNull();
        expect(res.body.data.description).toBeNull();
    });

    it('stores blank optional fields as null', async () => {
        const res = await createCourse(user.accessToken, { title: 'Blank Fields', course_code: '  ', semester: '' });

        expect(res.status).toBe(201);
        expect(res.body.data.course_code).toBeNull();
        expect(res.body.data.semester).toBeNull();
    });

    it('rejects a missing title', async () => {
        const res = await createCourse(user.accessToken, { course_code: 'X-1' });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.details.some((d) => d.field === 'title')).toBe(true);
    });

    it('rejects a title longer than 200 characters', async () => {
        const res = await createCourse(user.accessToken, { title: 'x'.repeat(201) });
        expect(res.status).toBe(400);
    });

    it('rejects an attempt to set user_id', async () => {
        const res = await createCourse(user.accessToken, { title: 'Spoof', user_id: randomUUID() });
        expect(res.status).toBe(400);
    });

    it('rejects unknown fields', async () => {
        const res = await createCourse(user.accessToken, { title: 'Extra', created_at: '2000-01-01' });
        expect(res.status).toBe(400);
    });
});

describe('Courses: list, search, sort and pagination', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'lister' });
        // Created sequentially so created_at order is deterministic.
        await createCourse(user.accessToken, { title: 'Alpha Algorithms', course_code: 'CS-101' });
        await createCourse(user.accessToken, { title: 'Beta Biology', course_code: 'BIO-201' });
        await createCourse(user.accessToken, { title: 'Gamma Geometry', course_code: 'MTH-301' });
    });

    const list = (query = '') =>
        api.get(`${BASE}/courses${query}`).set(authHeader(user.accessToken));

    it('lists the newest course first by default', async () => {
        const res = await list();

        expect(res.status).toBe(200);
        expect(res.body.data.map((c) => c.title)).toEqual([
            'Gamma Geometry',
            'Beta Biology',
            'Alpha Algorithms',
        ]);
        expect(res.body.meta).toMatchObject({ page: 1, limit: 10, total: 3, total_pages: 1 });
    });

    it('sorts by title ascending', async () => {
        const res = await list('?sort_by=title&order=asc');
        expect(res.body.data.map((c) => c.title)).toEqual([
            'Alpha Algorithms',
            'Beta Biology',
            'Gamma Geometry',
        ]);
    });

    it('searches by title', async () => {
        const res = await list('?search=geometry');

        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].title).toBe('Gamma Geometry');
        expect(res.body.meta.total).toBe(1);
    });

    it('searches by course code', async () => {
        const res = await list('?search=cs-101');

        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].title).toBe('Alpha Algorithms');
    });

    it('returns an empty list when nothing matches', async () => {
        const res = await list('?search=zzzzzz');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
        expect(res.body.meta.total).toBe(0);
    });

    it('survives special characters in the search term', async () => {
        const res = await list(`?search=${encodeURIComponent('a,b)(%"')}`);
        expect(res.status).toBe(200);
    });

    it('paginates: first page', async () => {
        const res = await list('?limit=2&page=1');

        expect(res.body.data).toHaveLength(2);
        expect(res.body.meta).toMatchObject({
            page: 1,
            limit: 2,
            total: 3,
            total_pages: 2,
            has_next: true,
            has_prev: false,
        });
    });

    it('paginates: last page', async () => {
        const res = await list('?limit=2&page=2');

        expect(res.body.data).toHaveLength(1);
        expect(res.body.meta).toMatchObject({ page: 2, has_next: false, has_prev: true });
    });

    it('returns an empty page (not an error) beyond the last page', async () => {
        const res = await list('?limit=2&page=99');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
        expect(res.body.meta.total).toBe(3);
    });

    it.each([
        ['limit above 50', '?limit=51'],
        ['page zero', '?page=0'],
        ['non-numeric page', '?page=abc'],
        ['unknown sort column', '?sort_by=password'],
        ['unknown order', '?order=sideways'],
    ])('rejects %s', async (_label, query) => {
        const res = await list(query);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('Courses: read one, update, delete', () => {
    let user;
    let course;

    beforeAll(async () => {
        user = await createTestUser({ label: 'crud' });
        const res = await createCourse(user.accessToken, {
            title: 'Operating Systems',
            course_code: 'CS-301',
            semester: 'Fall 2026',
        });
        course = res.body.data;
    });

    const get = (id) => api.get(`${BASE}/courses/${id}`).set(authHeader(user.accessToken));
    const patch = (id, body) =>
        api.patch(`${BASE}/courses/${id}`).set(authHeader(user.accessToken)).send(body);
    const remove = (id) => api.delete(`${BASE}/courses/${id}`).set(authHeader(user.accessToken));

    it('opens a course (course dashboard endpoint)', async () => {
        const res = await get(course.id);

        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ id: course.id, title: 'Operating Systems' });
    });

    it('rejects an id that is not a UUID', async () => {
        const res = await get('123');

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 for a UUID that does not exist', async () => {
        const res = await get(randomUUID());

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('updates some fields and leaves the others unchanged', async () => {
        const res = await patch(course.id, { title: 'Operating Systems II', semester: 'Spring 2027' });

        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({
            title: 'Operating Systems II',
            semester: 'Spring 2027',
            course_code: 'CS-301',
        });
        expect(new Date(res.body.data.updated_at).getTime()).toBeGreaterThanOrEqual(
            new Date(course.updated_at).getTime()
        );
    });

    it('clears an optional field with null', async () => {
        const res = await patch(course.id, { course_code: null });

        expect(res.status).toBe(200);
        expect(res.body.data.course_code).toBeNull();
    });

    it('rejects an empty update', async () => {
        const res = await patch(course.id, {});
        expect(res.status).toBe(400);
    });

    it('rejects an update that tries to change protected fields', async () => {
        const owner = await patch(course.id, { user_id: randomUUID() });
        const created = await patch(course.id, { created_at: '2000-01-01T00:00:00Z' });

        expect(owner.status).toBe(400);
        expect(created.status).toBe(400);
    });

    it('returns 404 when updating a course that does not exist', async () => {
        const res = await patch(randomUUID(), { title: 'Ghost' });
        expect(res.status).toBe(404);
    });

    it('deletes a course', async () => {
        const created = await createCourse(user.accessToken, { title: 'To Delete' });
        const id = created.body.data.id;

        const res = await remove(id);
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual({ id });

        expect((await get(id)).status).toBe(404);
    });

    it('returns 404 when deleting the same course twice', async () => {
        const created = await createCourse(user.accessToken, { title: 'Delete Twice' });
        const id = created.body.data.id;

        expect((await remove(id)).status).toBe(200);
        expect((await remove(id)).status).toBe(404);
    });
});

describe('Courses: isolation between users', () => {
    let owner;
    let intruder;
    let course;

    beforeAll(async () => {
        owner = await createTestUser({ label: 'owner' });
        intruder = await createTestUser({ label: 'intruder' });
        const res = await createCourse(owner.accessToken, { title: 'Private Course', course_code: 'PRV-1' });
        course = res.body.data;
    });

    it('hides the course from another user in the list', async () => {
        const res = await api.get(`${BASE}/courses`).set(authHeader(intruder.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
        expect(res.body.meta.total).toBe(0);
    });

    it('answers 404 (not 403) when another user opens it, so ids cannot be probed', async () => {
        const res = await api.get(`${BASE}/courses/${course.id}`).set(authHeader(intruder.accessToken));

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('refuses to let another user edit it', async () => {
        const res = await api
            .patch(`${BASE}/courses/${course.id}`)
            .set(authHeader(intruder.accessToken))
            .send({ title: 'Hacked' });

        expect(res.status).toBe(404);
    });

    it('refuses to let another user delete it', async () => {
        const res = await api.delete(`${BASE}/courses/${course.id}`).set(authHeader(intruder.accessToken));
        expect(res.status).toBe(404);
    });

    it('leaves the course untouched after the attacks', async () => {
        const res = await api.get(`${BASE}/courses/${course.id}`).set(authHeader(owner.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.title).toBe('Private Course');
    });
});

describe('Courses: admin access', () => {
    let admin;
    let student;
    let course;

    beforeAll(async () => {
        admin = await createTestUser({ label: 'admin', role: 'admin' });
        student = await createTestUser({ label: 'student' });
        const res = await createCourse(student.accessToken, { title: 'Student Course' });
        course = res.body.data;
    });

    it("an admin cannot open another user's course (owner-only 404)", async () => {
        const res = await api.get(`${BASE}/courses/${course.id}`).set(authHeader(admin.accessToken));

        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it("an admin can edit another user's course", async () => {
        const res = await api
            .patch(`${BASE}/courses/${course.id}`)
            .set(authHeader(admin.accessToken))
            .send({ title: 'Edited By Admin' });

        expect(res.status).toBe(200);
        expect(res.body.data.title).toBe('Edited By Admin');
    });

    it("the normal course list only shows the admin's own courses", async () => {
        const res = await api.get(`${BASE}/courses`).set(authHeader(admin.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.every((c) => c.user_id === admin.id)).toBe(true);
    });

    it("an admin can delete another user's course", async () => {
        const res = await api.delete(`${BASE}/courses/${course.id}`).set(authHeader(admin.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.id).toBe(course.id);
    });
});