import { describe, it, expect, vi, beforeEach } from 'vitest';

const { generateQuestions, generateFormatQuestions } = vi.hoisted(() => ({
    generateQuestions: vi.fn(),
    generateFormatQuestions: vi.fn(),
}));

vi.mock('../../src/modules/ai/ai.service.js', () => ({
    aiService: { generateQuestions, generateFormatQuestions },
}));

import {
    deriveIdempotencyKey,
    resolveIdempotencyKey,
} from '../../src/modules/ai/idempotency.js';
import { aiController } from '../../src/modules/ai/ai.controller.js';
import { generateFormatQuestionsSchema } from '../../src/modules/ai/practice.validation.js';
import { BadRequestError } from '../../src/shared/errors/index.js';

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const USER = '11111111-1111-4111-8111-111111111111';
const COURSE = '22222222-2222-4222-8222-222222222222';
const payload = {
    topic_id: '33333333-3333-4333-8333-333333333333',
    document_id: '44444444-4444-4444-8444-444444444444',
    number_of_questions: 5,
    difficulty: 'medium',
};
const T0 = Date.UTC(2026, 10, 21, 12, 0, 0);

const derive = (over = {}, now = T0) =>
    deriveIdempotencyKey(
        { userId: USER, courseId: COURSE, payload: { ...payload, ...over } },
        now,
        120
    );

describe('deriveIdempotencyKey', () => {
    it('returns a valid UUID that the DB column accepts', () => {
        expect(derive()).toMatch(UUID_RE);
    });

    it('is stable for the same request inside the window (a retry)', () => {
        expect(derive({}, T0 + 90_000)).toBe(derive({}, T0));
    });

    it('changes after the window so the student can generate again', () => {
        expect(derive({}, T0 + 125_000)).not.toBe(derive({}, T0));
    });

    it.each([
        ['topic', { topic_id: '55555555-5555-4555-8555-555555555555' }],
        ['document', { document_id: '55555555-5555-4555-8555-555555555555' }],
        ['count', { number_of_questions: 6 }],
        ['difficulty', { difficulty: 'hard' }],
        ['question_type', { question_type: 'short_answer' }],
    ])('changes when the %s changes', (_n, over) => {
        expect(derive(over)).not.toBe(derive());
    });

    it('differs per user and per course', () => {
        const other = deriveIdempotencyKey(
            { userId: COURSE, courseId: COURSE, payload },
            T0,
            120
        );
        expect(other).not.toBe(derive());
    });
});

describe('resolveIdempotencyKey', () => {
    const base = { userId: USER, courseId: COURSE, payload };

    it('prefers the key in the body', () => {
        const key = '66666666-6666-4666-8666-666666666666';
        expect(
            resolveIdempotencyKey({
                ...base,
                payload: { ...payload, idempotency_key: key },
                headerValue: '77777777-7777-4777-8777-777777777777',
            })
        ).toBe(key);
    });

    it('uses the Idempotency-Key header when the body has none', () => {
        const key = '77777777-7777-4777-8777-777777777777';
        expect(resolveIdempotencyKey({ ...base, headerValue: key })).toBe(key);
    });

    it('rejects a header that is not a UUID', () => {
        expect(() =>
            resolveIdempotencyKey({ ...base, headerValue: 'abc' })
        ).toThrow(BadRequestError);
    });

    it('falls back to a derived key when the client sends none', () => {
        expect(resolveIdempotencyKey(base, T0)).toBe(derive({}, T0));
    });
});

describe('aiController.generateQuestions', () => {
    beforeEach(() => generateQuestions.mockReset());

    const makeReq = (headers = {}, body = payload) => ({
        db: {},
        user: { id: USER },
        validated: { params: { id: COURSE }, body },
        get: (name) => headers[name],
    });

    const makeRes = () => {
        const res = {
            headers: {},
            setHeader: vi.fn((k, v) => {
                res.headers[k] = v;
            }),
            status: vi.fn(() => res),
            json: vi.fn(() => res),
        };
        return res;
    };

    it('always forwards a key to the AI service and echoes it back', async () => {
        generateQuestions.mockResolvedValue({ generated_count: 5 });
        const res = makeRes();

        await aiController.generateQuestions(makeReq(), res);

        const sent = generateQuestions.mock.calls[0][2];
        expect(sent.idempotency_key).toMatch(UUID_RE);
        expect(res.headers['Idempotency-Key']).toBe(sent.idempotency_key);
    });

    it('forwards the header key from the client', async () => {
        generateQuestions.mockResolvedValue({});
        const key = '88888888-8888-4888-8888-888888888888';

        await aiController.generateQuestions(
            makeReq({ 'Idempotency-Key': key }),
            makeRes()
        );

        expect(generateQuestions.mock.calls[0][2].idempotency_key).toBe(key);
    });

    it('does not call the AI service when the header is invalid', async () => {
        await expect(
            aiController.generateQuestions(
                makeReq({ 'Idempotency-Key': 'nope' }),
                makeRes()
            )
        ).rejects.toThrow(BadRequestError);

        expect(generateQuestions).not.toHaveBeenCalled();
    });
});

describe('aiController.generateFormatQuestions', () => {
    const formatPayload = {
        ...payload,
        question_type: 'short_answer',
    };

    beforeEach(() => generateFormatQuestions.mockReset());

    const makeReq = (headers = {}, body = formatPayload) => ({
        db: {},
        user: { id: USER },
        validated: { params: { id: COURSE }, body },
        get: (name) => headers[name],
    });

    const makeRes = () => {
        const res = {
            headers: {},
            setHeader: vi.fn((k, v) => {
                res.headers[k] = v;
            }),
            status: vi.fn(() => res),
            json: vi.fn(() => res),
        };
        return res;
    };

    it('always forwards a key to the AI service and echoes it back', async () => {
        generateFormatQuestions.mockResolvedValue({ generated_count: 5 });
        const res = makeRes();

        await aiController.generateFormatQuestions(makeReq(), res);

        const sent = generateFormatQuestions.mock.calls[0][2];
        expect(sent.idempotency_key).toMatch(UUID_RE);
        expect(res.headers['Idempotency-Key']).toBe(sent.idempotency_key);
    });

    it('prefers idempotency_key in body over Idempotency-Key header', async () => {
        generateFormatQuestions.mockResolvedValue({});
        const bodyKey = '66666666-6666-4666-8666-666666666666';
        const headerKey = '88888888-8888-4888-8888-888888888888';
        const res = makeRes();

        await aiController.generateFormatQuestions(
            makeReq(
                { 'Idempotency-Key': headerKey },
                { ...formatPayload, idempotency_key: bodyKey }
            ),
            res
        );

        expect(generateFormatQuestions.mock.calls[0][2].idempotency_key).toBe(bodyKey);
        expect(res.headers['Idempotency-Key']).toBe(bodyKey);
    });

    it('forwards the header key from the client when body has none', async () => {
        generateFormatQuestions.mockResolvedValue({});
        const key = '88888888-8888-4888-8888-888888888888';
        const res = makeRes();

        await aiController.generateFormatQuestions(
            makeReq({ 'Idempotency-Key': key }),
            res
        );

        expect(generateFormatQuestions.mock.calls[0][2].idempotency_key).toBe(key);
        expect(res.headers['Idempotency-Key']).toBe(key);
    });

    it('does not call the AI service when the header is invalid', async () => {
        await expect(
            aiController.generateFormatQuestions(
                makeReq({ 'Idempotency-Key': 'nope' }),
                makeRes()
            )
        ).rejects.toThrow(BadRequestError);

        expect(generateFormatQuestions).not.toHaveBeenCalled();
    });

    it('validates optional idempotency_key strictly in generateFormatQuestionsSchema', () => {
        const key = '99999999-9999-4999-8999-999999999999';
        const valid = generateFormatQuestionsSchema.safeParse({
            ...formatPayload,
            idempotency_key: key,
        });
        expect(valid.success).toBe(true);
        expect(valid.data.idempotency_key).toBe(key);

        const badUuid = generateFormatQuestionsSchema.safeParse({
            ...formatPayload,
            idempotency_key: 'not-a-uuid',
        });
        expect(badUuid.success).toBe(false);

        const extraField = generateFormatQuestionsSchema.safeParse({
            ...formatPayload,
            unexpected_field: true,
        });
        expect(extraField.success).toBe(false);
    });
});
