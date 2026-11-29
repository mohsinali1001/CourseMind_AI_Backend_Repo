import { createHash } from 'node:crypto';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { BadRequestError } from '../../shared/errors/index.js';

const uuidSchema = z.string().uuid();

/**
 * Task 3 - duplicate protection for MCQ generation.
 *
 * Preferred: the client sends its own key (body `idempotency_key` or the
 * `Idempotency-Key` header) and reuses it when it retries.
 *
 * Fallback: if the client sends none, derive a stable key from the request
 * itself plus a short time window. A retry of the same request inside the
 * window (for example after a timeout) gets the same key and is replayed by
 * the AI service; after the window the same request may generate fresh
 * questions again.
 */
export function deriveIdempotencyKey(
    { userId, courseId, payload },
    now = Date.now(),
    windowSeconds = env.ai.idempotencyWindowSeconds
) {
    const bucket = Math.floor(now / 1000 / windowSeconds);

    const hashInput = [
        userId,
        courseId,
        payload.topic_id,
        payload.document_id,
        payload.number_of_questions,
        payload.difficulty,
        bucket,
    ];

    if (payload.question_type !== undefined) {
        hashInput.push(payload.question_type);
    }

    const hash = createHash('sha256')
        .update(JSON.stringify(hashInput))
        .digest();

    // Format 16 hash bytes as a UUID (version 5 layout) - the DB column is UUID.
    const bytes = Buffer.from(hash.subarray(0, 16));
    bytes[6] = (bytes[6] & 0x0f) | 0x50;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.toString('hex');

    return [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20, 32),
    ].join('-');
}

/** Body key > `Idempotency-Key` header > derived key. */
export function resolveIdempotencyKey(
    { userId, courseId, payload, headerValue },
    now
) {
    if (payload.idempotency_key) {
        return payload.idempotency_key;
    }

    if (headerValue !== undefined && headerValue !== '') {
        const parsed = uuidSchema.safeParse(headerValue);

        if (!parsed.success) {
            throw new BadRequestError(
                'Idempotency-Key header must be a valid UUID'
            );
        }

        return parsed.data;
    }

    return deriveIdempotencyKey({ userId, courseId, payload }, now);
}
