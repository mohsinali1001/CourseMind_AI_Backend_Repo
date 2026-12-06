import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { aiClient, normalizeDetail } from '../../src/modules/ai/ai.client.js';
import { AppError } from '../../src/shared/errors/index.js';

describe('normalizeDetail', () => {
    it('returns the trimmed string when given a string', () => {
        expect(normalizeDetail('Topic not found')).toBe('Topic not found');
        expect(normalizeDetail('  Bad request  ')).toBe('Bad request');
        expect(normalizeDetail('')).toBe('AI service request failed');
    });

    it('formats FastAPI 422 validation error arrays into a readable string', () => {
        expect(
            normalizeDetail([
                {
                    type: 'missing',
                    loc: ['query', 'user_id'],
                    msg: 'Field required',
                },
            ])
        ).toBe('user_id: Field required');

        expect(
            normalizeDetail([
                { loc: ['body'], msg: 'Invalid payload' },
                { loc: ['body', 'similarity'], msg: 'Input should be <= 1' },
            ])
        ).toBe('Invalid payload; similarity: Input should be <= 1');

        expect(normalizeDetail([])).toBe('AI service request failed');
    });

    it('falls back safely for undefined, null, and object inputs', () => {
        expect(normalizeDetail(undefined)).toBe('AI service request failed');
        expect(normalizeDetail(null)).toBe('AI service request failed');
        expect(normalizeDetail({})).toBe('AI service request failed');
        expect(normalizeDetail({ reason: 'bad_input' })).toBe('{"reason":"bad_input"}');

        const circular = {};
        circular.self = circular;
        expect(normalizeDetail(circular)).toBe('AI service request failed');
    });
});

describe('aiClient', () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        globalThis.fetch = vi.fn();
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('normalizes array detail on 4xx into a string AppError.message while keeping details', async () => {
        const rawBody = {
            detail: [
                {
                    type: 'missing',
                    loc: ['query', 'user_id'],
                    msg: 'Field required',
                },
            ],
        };

        globalThis.fetch.mockResolvedValue({
            ok: false,
            status: 422,
            text: async () => JSON.stringify(rawBody),
        });

        let caught;
        try {
            await aiClient.post('/internal/courses/c1/topics/t1/material', { chunk_id: 'x' });
        } catch (err) {
            caught = err;
        }

        expect(caught).toBeInstanceOf(AppError);
        expect(caught.statusCode).toBe(422);
        expect(caught.code).toBe('AI_SERVICE_422');
        expect(typeof caught.message).toBe('string');
        expect(caught.message).toBe('user_id: Field required');
        expect(caught.details).toEqual(rawBody);
    });

    it('forwards query options in aiClient.patch like post and put', async () => {
        globalThis.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ updated: true }),
        });

        const res = await aiClient.patch(
            '/internal/courses/c1/agents/study-plan/items/i1',
            { status: 'done' },
            { query: { user_id: 'u1' } }
        );

        expect(res).toEqual({ updated: true });
        const [calledUrl, calledOpts] = globalThis.fetch.mock.calls[0];
        expect(String(calledUrl)).toContain('user_id=u1');
        expect(calledOpts.method).toBe('PATCH');
    });
});
