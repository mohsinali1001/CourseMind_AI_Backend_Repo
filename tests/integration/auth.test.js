import { describe, it, expect, beforeAll } from 'vitest';
import { api, BASE, authHeader } from '../helpers/api.js';
import { supabaseAdmin } from '../../src/config/supabase.js';
import { createTestUser, trackUser, runId, TEST_PASSWORD } from '../helpers/testUsers.js';

describe('POST /auth/register', () => {
    const email = `test-register-${runId}@example.com`;
    const payload = { email, password: TEST_PASSWORD, full_name: 'Register Test' };
    let response;

    beforeAll(async () => {
        response = await api.post(`${BASE}/auth/register`).send(payload);
        trackUser(response.body?.data?.user?.id);
    });

    it('creates the account', () => {
        expect(response.status).toBe(201);
        expect(response.body.success).toBe(true);
        expect(response.body.data.user).toMatchObject({
            email,
            full_name: 'Register Test',
            role: 'user',
        });
    });

    it('never returns the password', () => {
        expect(JSON.stringify(response.body)).not.toContain(TEST_PASSWORD);
    });

    it('returns a session unless email confirmation is required', () => {
        const { session, requires_email_confirmation } = response.body.data;
        if (requires_email_confirmation) {
            expect(session).toBeNull();
        } else {
            expect(session.access_token).toBeTruthy();
            expect(session.refresh_token).toBeTruthy();
        }
    });

    it('auto-creates a profile with the user role (database trigger)', async () => {
        const { data, error } = await supabaseAdmin
            .from('profiles')
            .select('role, full_name')
            .eq('id', response.body.data.user.id)
            .single();

        expect(error).toBeNull();
        expect(data).toEqual({ role: 'user', full_name: 'Register Test' });
    });

    it('rejects a duplicate email with 409', async () => {
        const res = await api.post(`${BASE}/auth/register`).send(payload);

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
    });

    it('logs the new user in (or reports an unconfirmed email)', async () => {
        const res = await api.post(`${BASE}/auth/login`).send({ email, password: TEST_PASSWORD });

        if (response.body.data.requires_email_confirmation) {
            expect(res.status).toBe(403);
            expect(res.body.error.code).toBe('EMAIL_NOT_CONFIRMED');
        } else {
            expect(res.status).toBe(200);
        }
    });
});

describe('POST /auth/register validation', () => {
    const valid = { email: 'x@example.com', password: TEST_PASSWORD, full_name: 'Valid Name' };

    it('rejects an invalid email', async () => {
        const res = await api.post(`${BASE}/auth/register`).send({ ...valid, email: 'nope' });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.details.some((d) => d.field === 'email')).toBe(true);
    });

    it('rejects a weak password', async () => {
        const res = await api.post(`${BASE}/auth/register`).send({ ...valid, password: 'short' });

        expect(res.status).toBe(400);
        expect(res.body.error.details.some((d) => d.field === 'password')).toBe(true);
    });

    it('rejects a missing name', async () => {
        const { full_name: _omit, ...withoutName } = valid;
        const res = await api.post(`${BASE}/auth/register`).send(withoutName);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an attempt to register as admin', async () => {
        const res = await api.post(`${BASE}/auth/register`).send({ ...valid, role: 'admin' });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('POST /auth/login', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'login' });
    });

    it('returns user and session for valid credentials', async () => {
        const res = await api.post(`${BASE}/auth/login`).send({ email: user.email, password: user.password });

        expect(res.status).toBe(200);
        expect(res.body.data.user).toMatchObject({
            id: user.id,
            email: user.email,
            role: 'user',
        });
        expect(res.body.data.session.access_token).toBeTruthy();
        expect(res.body.data.session.refresh_token).toBeTruthy();
    });

    it('rejects a wrong password with 401', async () => {
        const res = await api.post(`${BASE}/auth/login`).send({ email: user.email, password: 'Wrong-Passw0rd' });

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('gives the same answer for an unknown email (no account enumeration)', async () => {
        const res = await api
            .post(`${BASE}/auth/login`)
            .send({ email: `nobody-${runId}@example.com`, password: 'Whatever123' });

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
        expect(res.body.error.message).toBe('Invalid email or password');
    });

    it('rejects a missing password with 400', async () => {
        const res = await api.post(`${BASE}/auth/login`).send({ email: user.email });
        expect(res.status).toBe(400);
    });

    it('rejects unexpected fields', async () => {
        const res = await api
            .post(`${BASE}/auth/login`)
            .send({ email: user.email, password: user.password, role: 'admin' });
        expect(res.status).toBe(400);
    });
});

describe('GET /auth/me', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'me', fullName: 'Me Endpoint User' });
    });

    it('requires a token', async () => {
        const res = await api.get(`${BASE}/auth/me`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects a malformed Authorization header', async () => {
        const res = await api.get(`${BASE}/auth/me`).set('Authorization', user.accessToken);
        expect(res.status).toBe(401);
    });

    it('rejects an invalid token', async () => {
        const res = await api.get(`${BASE}/auth/me`).set(authHeader('not.a.real.token'));

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_TOKEN');
    });

    it('returns the current user', async () => {
        const res = await api.get(`${BASE}/auth/me`).set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.user).toMatchObject({
            id: user.id,
            email: user.email,
            full_name: 'Me Endpoint User',
            role: 'user',
            avatar_url: null,
        });
    });
});

describe('PATCH /auth/me', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'patchme' });
    });

    const patch = (body) =>
        api.patch(`${BASE}/auth/me`).set(authHeader(user.accessToken)).send(body);

    it('requires authentication', async () => {
        const res = await api.patch(`${BASE}/auth/me`).send({ full_name: 'No Token' });
        expect(res.status).toBe(401);
    });

    it('updates the name and persists it', async () => {
        const res = await patch({ full_name: 'Updated Name' });
        expect(res.status).toBe(200);
        expect(res.body.data.user.full_name).toBe('Updated Name');

        const me = await api.get(`${BASE}/auth/me`).set(authHeader(user.accessToken));
        expect(me.body.data.user.full_name).toBe('Updated Name');
    });

    it('updates and clears the avatar URL', async () => {
        const set = await patch({ avatar_url: 'https://example.com/avatar.png' });
        expect(set.status).toBe(200);
        expect(set.body.data.user.avatar_url).toBe('https://example.com/avatar.png');

        const cleared = await patch({ avatar_url: null });
        expect(cleared.status).toBe(200);
        expect(cleared.body.data.user.avatar_url).toBeNull();
    });

    it('blocks privilege escalation through the role field', async () => {
        const res = await patch({ role: 'admin' });
        expect(res.status).toBe(400);

        const me = await api.get(`${BASE}/auth/me`).set(authHeader(user.accessToken));
        expect(me.body.data.user.role).toBe('user');
    });

    it('rejects an empty body', async () => {
        const res = await patch({});
        expect(res.status).toBe(400);
    });

    it('rejects an invalid avatar URL', async () => {
        const res = await patch({ avatar_url: 'not a url' });
        expect(res.status).toBe(400);
    });

    it('rejects a name that is too short', async () => {
        const res = await patch({ full_name: 'A' });
        expect(res.status).toBe(400);
    });
});

describe('POST /auth/refresh', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'refresh' });
    });

    it('issues a new session from a valid refresh token', async () => {
        const res = await api.post(`${BASE}/auth/refresh`).send({ refresh_token: user.refreshToken });

        expect(res.status).toBe(200);
        expect(res.body.data.session.access_token).toBeTruthy();
        expect(res.body.data.session.refresh_token).toBeTruthy();
        expect(res.body.data.user.id).toBe(user.id);
    });

    it('rejects an invalid refresh token with 401', async () => {
        const res = await api.post(`${BASE}/auth/refresh`).send({ refresh_token: 'definitely-not-valid' });
        expect(res.status).toBe(401);
    });

    it('requires a refresh token', async () => {
        const res = await api.post(`${BASE}/auth/refresh`).send({});
        expect(res.status).toBe(400);
    });
});

describe('POST /auth/logout', () => {
    it('requires authentication', async () => {
        const res = await api.post(`${BASE}/auth/logout`);
        expect(res.status).toBe(401);
    });

    it('logs the user out', async () => {
        const user = await createTestUser({ label: 'logout' });

        const res = await api.post(`${BASE}/auth/logout`).set(authHeader(user.accessToken));

        expect(res.status).toBe(200);
        expect(res.body.data.message).toBe('Logged out successfully');
    });
});