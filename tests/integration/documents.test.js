
import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { api, BASE, authHeader } from '../helpers/api.js';
import { createTestUser } from '../helpers/testUsers.js';

describe('Documents: authentication', () => {
    it.each([
        ['GET', '/courses/00000000-0000-4000-8000-000000000001/documents'],
        ['GET', `/documents/${randomUUID()}`],
        ['GET', `/documents/${randomUUID()}/download`],
        ['POST', `/documents/${randomUUID()}/retry`],
        ['DELETE', `/documents/${randomUUID()}`],
    ])('%s %s requires authentication', async (method, path) => {
        const res = await api[method.toLowerCase()](`${BASE}${path}`);

        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
});

describe('Documents: validation', () => {
    let user;

    beforeAll(async () => {
        user = await createTestUser({ label: 'documents' });
    });

    const list = (courseId, query = '') =>
        api.get(`${BASE}/courses/${courseId}/documents${query}`)
            .set(authHeader(user.accessToken));

    it('rejects an invalid course ID', async () => {
        const res = await list('invalid-id');

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid document status filter', async () => {
        const res = await list(randomUUID(), '?status=unknown');

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid document type filter', async () => {
        const res = await list(randomUUID(), '?document_type=unknown');

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid document ID', async () => {
        const res = await api
            .get(`${BASE}/documents/not-a-uuid`)
            .set(authHeader(user.accessToken));

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});
