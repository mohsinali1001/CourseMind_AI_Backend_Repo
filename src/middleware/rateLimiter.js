import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';
import { TooManyRequestsError } from '../shared/errors/index.js';

const base = {
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.isTest,
    handler: (_req, _res, next) => next(new TooManyRequestsError()),
};

/** General limit for the whole API. */
export const apiLimiter = rateLimit({
    ...base,
    windowMs: 15 * 60 * 1000,
    limit: 300,
});

/** Login / refresh: only FAILED attempts count, to slow down password guessing. */
export const authLimiter = rateLimit({
    ...base,
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
});

/** Registration: every attempt counts. */
export const registerLimiter = rateLimit({
    ...base,
    windowMs: 60 * 60 * 1000,
    limit: 10,
});

/** ML training routes: per-user limit on CPU-heavy model training. */
export const mlTrainLimiter = rateLimit({
    ...base,
    windowMs: 60 * 60 * 1000,
    limit: 10,
    keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
});