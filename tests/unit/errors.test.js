import { describe, it, expect, vi } from 'vitest';
import {
    AppError,
    BadRequestError,
    ValidationError,
    UnauthorizedError,
    ForbiddenError,
    NotFoundError,
    ConflictError,
    TooManyRequestsError,
    ServiceUnavailableError,
    DatabaseError,
} from '../../src/shared/errors/index.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { ERROR_CODES } from '../../src/shared/constants/errorCodes.js';

describe('error classes', () => {
    it.each([
        [BadRequestError, 400, ERROR_CODES.BAD_REQUEST],
        [ValidationError, 400, ERROR_CODES.VALIDATION_ERROR],
        [UnauthorizedError, 401, ERROR_CODES.UNAUTHORIZED],
        [ForbiddenError, 403, ERROR_CODES.FORBIDDEN],
        [NotFoundError, 404, ERROR_CODES.NOT_FOUND],
        [ConflictError, 409, ERROR_CODES.CONFLICT],
        [TooManyRequestsError, 429, ERROR_CODES.TOO_MANY_REQUESTS],
        [ServiceUnavailableError, 503, ERROR_CODES.SERVICE_UNAVAILABLE],
    ])('%o has the right status and code', (ErrorClass, status, code) => {
        const error = new ErrorClass();
        expect(error).toBeInstanceOf(AppError);
        expect(error).toBeInstanceOf(Error);
        expect(error.statusCode).toBe(status);
        expect(error.code).toBe(code);
        expect(error.isOperational).toBe(true);
    });

    it('DatabaseError keeps the cause but exposes a generic message', () => {
        const cause = { message: 'relation "x" does not exist' };
        const error = new DatabaseError(cause);
        expect(error.statusCode).toBe(500);
        expect(error.code).toBe(ERROR_CODES.DATABASE_ERROR);
        expect(error.message).toBe('A database error occurred');
        expect(error.cause).toBe(cause);
    });

    it('ValidationError carries details', () => {
        const details = [{ location: 'body', field: 'email', message: 'bad' }];
        expect(new ValidationError('Validation failed', details).details).toEqual(details);
    });
});

function createRes() {
    const res = { headersSent: false };
    res.status = vi.fn().mockReturnValue(res);
    res.json = vi.fn().mockReturnValue(res);
    return res;
}

function createReq() {
    return { id: 'req-123', log: { error: vi.fn() } };
}

describe('errorHandler', () => {
    it('formats a client error without logging it as an error', () => {
        const req = createReq();
        const res = createRes();

        errorHandler(new NotFoundError('Course not found'), req, res, vi.fn());

        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Course not found', request_id: 'req-123' },
        });
        expect(req.log.error).not.toHaveBeenCalled();
    });

    it('includes validation details', () => {
        const res = createRes();
        const details = [{ location: 'body', field: 'title', message: 'Title is required' }];

        errorHandler(new ValidationError('Validation failed', details), createReq(), res, vi.fn());

        expect(res.json.mock.calls[0][0].error.details).toEqual(details);
    });

    it('hides internal database details from the client but logs them', () => {
        const req = createReq();
        const res = createRes();
        const error = new DatabaseError({ message: 'SECRET internal detail' });

        errorHandler(error, req, res, vi.fn());

        expect(res.status).toHaveBeenCalledWith(500);
        const body = res.json.mock.calls[0][0];
        expect(body.error.code).toBe('DATABASE_ERROR');
        expect(JSON.stringify(body)).not.toContain('SECRET');
        expect(req.log.error).toHaveBeenCalled();
    });

    it('turns an unexpected error into a generic 500 and logs it', () => {
        const req = createReq();
        const res = createRes();

        errorHandler(new Error('boom'), req, res, vi.fn());

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json.mock.calls[0][0].error.code).toBe('INTERNAL_ERROR');
        expect(res.json.mock.calls[0][0].error.message).toBe('Something went wrong on our side');
        expect(req.log.error).toHaveBeenCalled();
    });

    it('maps invalid JSON bodies to 400 INVALID_JSON', () => {
        const res = createRes();
        errorHandler({ type: 'entity.parse.failed' }, createReq(), res, vi.fn());

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].error.code).toBe('INVALID_JSON');
    });

    it('maps oversized bodies to 413 PAYLOAD_TOO_LARGE', () => {
        const res = createRes();
        errorHandler({ type: 'entity.too.large' }, createReq(), res, vi.fn());

        expect(res.status).toHaveBeenCalledWith(413);
        expect(res.json.mock.calls[0][0].error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('delegates to Express when headers were already sent', () => {
        const res = createRes();
        res.headersSent = true;
        const next = vi.fn();
        const error = new Error('late');

        errorHandler(error, createReq(), res, next);

        expect(next).toHaveBeenCalledWith(error);
        expect(res.status).not.toHaveBeenCalled();
    });
});