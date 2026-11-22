import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser, runId } from '../helpers/testUsers.js';
import { supabaseAdmin } from '../../src/config/supabase.js';

// Needs Schema/migrations/001_n01_account_status.sql applied to the database.

const suspend = (token, id, body) =>
    api.post(`${BASE}/admin/users/${id}/suspend`).set(authHeader(token)).send(body);

const restore = (token, id) =>
    api.post(`${BASE}/admin/users/${id}/restore`).set(authHeader(token));

const profileRow = async (id) => {
    const { data, error } = await supabaseAdmin
        .from('profiles')
        .select('account_status, suspended_at, suspended_reason, suspended_by')
        .eq('id', id)
        .single();

    if (error) throw new Error(error.message);
    return data;
};

const me = (token) => api.get(`${BASE}/auth/me`).set(authHeader(token));

describe('N-01 account restrictions: access control and validation', () => {
    let admin;
    let otherAdmin;
    let student;

    beforeAll(async () => {
        admin = await createTestUser({ label: 'susp-admin', role: 'admin' });
        otherAdmin = await createTestUser({ label: 'susp-admin2', role: 'admin' });
        student = await createTestUser({ label: 'susp-student' });
    });

    it.each(['suspend', 'restore'])('POST /admin/users/:id/%s requires a token', async (action) => {
        const res = await api.post(`${BASE}/admin/users/${randomUUID()}/${action}`);

        expect(res.status).toBe(401);
    });

    it.each(['suspend', 'restore'])('POST /admin/users/:id/%s is forbidden for a normal user', async (action) => {
        const res = await api
            .post(`${BASE}/admin/users/${student.id}/${action}`)
            .set(authHeader(student.accessToken));

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('FORBIDDEN');
        expect((await profileRow(student.id)).account_status).toBe('active');
    });

    it('rejects an id that is not a UUID', async () => {
        const res = await suspend(admin.accessToken, 'not-a-uuid', {});

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it.each([[{ reason: '' }], [{ reason: 'x'.repeat(501) }], [{ unknown: true }]])(
        'rejects the suspend body %j',
        async (body) => {
            const res = await suspend(admin.accessToken, student.id, body);

            expect(res.status).toBe(400);
            expect(res.body.error.code).toBe('VALIDATION_ERROR');
            expect((await profileRow(student.id)).account_status).toBe('active');
        }
    );

    it('returns 404 for a user that does not exist', async () => {
        expect((await suspend(admin.accessToken, randomUUID(), {})).status).toBe(404);
        expect((await restore(admin.accessToken, randomUUID())).status).toBe(404);
    });

    it('an admin cannot suspend themselves', async () => {
        const res = await suspend(admin.accessToken, admin.id, {});

        expect(res.status).toBe(400);
        expect((await profileRow(admin.id)).account_status).toBe('active');
    });

    it('an admin cannot suspend another admin', async () => {
        const res = await suspend(admin.accessToken, otherAdmin.id, {});

        expect(res.status).toBe(403);
        expect((await profileRow(otherAdmin.id)).account_status).toBe('active');
    });

    it('a student cannot change their own account status', async () => {
        const res = await api
            .patch(`${BASE}/auth/me`)
            .set(authHeader(student.accessToken))
            .send({ account_status: 'suspended' });

        expect([200, 400]).toContain(res.status);
        expect((await profileRow(student.id)).account_status).toBe('active');
    });
});

describe('N-01 account restrictions: suspend and restore', () => {
    let admin;
    let student;

    beforeAll(async () => {
        admin = await createTestUser({ label: 'flow-admin', role: 'admin' });
        student = await createTestUser({ label: 'flow-student', fullName: `Flow ${runId}` });
    });

    it('the student works normally before suspension', async () => {
        expect((await me(student.accessToken)).status).toBe(200);
    });

    it('an admin suspends the student with a reason', async () => {
        const res = await suspend(admin.accessToken, student.id, { reason: 'Shared exam answers' });

        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({
            id: student.id,
            account_status: 'suspended',
            suspended_reason: 'Shared exam answers',
        });
        expect(res.body.data.suspended_at).toBeTruthy();

        const row = await profileRow(student.id);
        expect(row.account_status).toBe('suspended');
        expect(row.suspended_by).toBe(admin.id);
    });

    it('the existing access token stops working immediately', async () => {
        const res = await me(student.accessToken);

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');

        const courses = await api.get(`${BASE}/courses`).set(authHeader(student.accessToken));
        expect(courses.status).toBe(403);
    });

    it('the student cannot log in again', async () => {
        const res = await api
            .post(`${BASE}/auth/login`)
            .send({ email: student.email, password: student.password });

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    });

    it('the admin user list shows the suspension', async () => {
        const res = await api
            .get(`${BASE}/admin/users`)
            .query({ search: `Flow ${runId}` })
            .set(authHeader(admin.accessToken));

        expect(res.status).toBe(200);
        const row = res.body.data.find((u) => u.id === student.id);

        expect(row).toMatchObject({ account_status: 'suspended', suspended_reason: 'Shared exam answers' });
    });

    it('suspending again is harmless and keeps the first reason', async () => {
        const res = await suspend(admin.accessToken, student.id, { reason: 'Another reason' });

        expect(res.status).toBe(200);
        expect(res.body.data.suspended_reason).toBe('Shared exam answers');
    });

    it('restoring brings the account back', async () => {
        const res = await restore(admin.accessToken, student.id);

        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({
            account_status: 'active',
            suspended_at: null,
            suspended_reason: null,
        });

        expect(await profileRow(student.id)).toEqual({
            account_status: 'active',
            suspended_at: null,
            suspended_reason: null,
            suspended_by: null,
        });
    });

    it('the old token and a fresh login both work again', async () => {
        expect((await me(student.accessToken)).status).toBe(200);

        const login = await api
            .post(`${BASE}/auth/login`)
            .send({ email: student.email, password: student.password });

        expect(login.status).toBe(200);
        expect(login.body.data.session.access_token).toBeTruthy();
    });

    it('restoring an active account is harmless', async () => {
        const res = await restore(admin.accessToken, student.id);

        expect(res.status).toBe(200);
        expect(res.body.data.account_status).toBe('active');
    });
});
