import { describe, it, expect } from 'vitest';
import { api, BASE } from '../helpers/api.js';

describe('POST /auth/forgot-password', () => {
    it('returns the standard generic message for any valid email format', async () => {
        const res = await api
            .post(`${BASE}/auth/forgot-password`)
            .send({ email: 'some-student@university.edu' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.message).toBe(
            'If an account exists with this email, a password reset link has been sent.'
        );
    });

    it('returns the exact same message for non-existent emails (no enumeration)', async () => {
        const res = await api
            .post(`${BASE}/auth/forgot-password`)
            .send({ email: 'definitely-not-registered-99999@example.com' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.message).toBe(
            'If an account exists with this email, a password reset link has been sent.'
        );
    });

    it('rejects an invalid email format with 400 VALIDATION_ERROR', async () => {
        const res = await api
            .post(`${BASE}/auth/forgot-password`)
            .send({ email: 'not-an-email' });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.details.some((d) => d.field === 'email')).toBe(true);
    });

    it('rejects an empty body with 400 VALIDATION_ERROR', async () => {
        const res = await api.post(`${BASE}/auth/forgot-password`).send({});

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects unexpected extra fields with 400 due to strict schema', async () => {
        const res = await api
            .post(`${BASE}/auth/forgot-password`)
            .send({ email: 'student@example.com', extra_field: 'illegal' });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('POST /auth/reset-password', () => {
    it('rejects a missing token_hash with 400 VALIDATION_ERROR', async () => {
        const res = await api
            .post(`${BASE}/auth/reset-password`)
            .send({ password: 'ValidPassword123' });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.details.some((d) => d.field === 'token_hash')).toBe(true);
    });

    it('rejects a weak password (too short) with 400 VALIDATION_ERROR', async () => {
        const res = await api
            .post(`${BASE}/auth/reset-password`)
            .send({ token_hash: 'sample-token-hash', password: 'short' });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.details.some((d) => d.field === 'password')).toBe(true);
    });

    it('rejects a password without numbers with 400 VALIDATION_ERROR', async () => {
        const res = await api
            .post(`${BASE}/auth/reset-password`)
            .send({ token_hash: 'sample-token-hash', password: 'NoNumbersHere' });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.details.some((d) => d.field === 'password')).toBe(true);
    });

    it('rejects an invalid, expired, or non-existent recovery token with 401 INVALID_TOKEN', async () => {
        const res = await api
            .post(`${BASE}/auth/reset-password`)
            .send({ token_hash: 'completely_invalid_hash_12345', password: 'ValidPassword123' });

        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('INVALID_TOKEN');
    });

    it('rejects an invalid or expired access_token with 401 INVALID_TOKEN', async () => {
        const res = await api
            .post(`${BASE}/auth/reset-password`)
            .send({ access_token: 'invalid.jwt.token', password: 'ValidPassword123' });

        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('INVALID_TOKEN');
    });

    it('rejects supplying both token_hash and access_token with 400 VALIDATION_ERROR', async () => {
        const res = await api
            .post(`${BASE}/auth/reset-password`)
            .send({
                token_hash: 'sample-token-hash',
                access_token: 'sample-access-token',
                password: 'ValidPassword123',
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects unexpected extra fields with 400 due to strict schema', async () => {
        const res = await api
            .post(`${BASE}/auth/reset-password`)
            .send({
                token_hash: 'sample-token-hash',
                password: 'ValidPassword123',
                unknown_key: 'not_allowed',
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});
