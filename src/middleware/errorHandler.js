import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../shared/errors/index.js';
import { ERROR_CODES } from '../shared/constants/errorCodes.js';

function normalizeError(err) {
    if (err instanceof AppError) return err;

    // Errors raised by express.json()
    if (err?.type === 'entity.parse.failed') {
        return new AppError({
            statusCode: 400,
            code: ERROR_CODES.INVALID_JSON,
            message: 'Request body contains invalid JSON',
        });
    }
    if (err?.type === 'entity.too.large') {
        return new AppError({
            statusCode: 413,
            code: ERROR_CODES.PAYLOAD_TOO_LARGE,
            message: 'Request body is too large',
        });
    }

    return null;
}

// Express recognises error handlers by their 4 parameters. Do not remove _next.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
    if (res.headersSent) {
        return _next(err);
    }

    const log = req.log ?? logger;
    const known = normalizeError(err);

    if (known) {
        if (known.statusCode >= 500) {
            log.error({ err: known, cause: known.cause }, known.message);
        }

        return res.status(known.statusCode).json({
            success: false,
            error: {
                code: known.code,
                message: known.message,
                ...(known.details ? { details: known.details } : {}),
                request_id: req.id,
            },
        });
    }

    // Unexpected bug: log everything, tell the client nothing internal.
    log.error({ err }, 'Unhandled error');

    return res.status(500).json({
        success: false,
        error: {
            code: ERROR_CODES.INTERNAL_ERROR,
            message: 'Something went wrong on our side',
            request_id: req.id,
            ...(env.isProduction ? {} : { debug: { message: err?.message, stack: err?.stack } }),
        },
    });
}