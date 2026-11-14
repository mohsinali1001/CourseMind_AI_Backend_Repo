import { AppError } from './AppError.js';
import { ERROR_CODES } from '../constants/errorCodes.js';

export { AppError };

export class BadRequestError extends AppError {
    constructor(message = 'Bad request', details) {
        super({ statusCode: 400, code: ERROR_CODES.BAD_REQUEST, message, details });
    }
}

export class ValidationError extends AppError {
    constructor(message = 'Validation failed', details) {
        super({ statusCode: 400, code: ERROR_CODES.VALIDATION_ERROR, message, details });
    }
}

export class UnauthorizedError extends AppError {
    constructor(message = 'Authentication required', code = ERROR_CODES.UNAUTHORIZED) {
        super({ statusCode: 401, code, message });
    }
}

export class ForbiddenError extends AppError {
    constructor(
        message = 'You do not have permission to perform this action',
        code = ERROR_CODES.FORBIDDEN
    ) {
        super({ statusCode: 403, code, message });
    }
}

export class NotFoundError extends AppError {
    constructor(message = 'Resource not found') {
        super({ statusCode: 404, code: ERROR_CODES.NOT_FOUND, message });
    }
}

export class ConflictError extends AppError {
    constructor(message = 'Conflict', code = ERROR_CODES.CONFLICT) {
        super({ statusCode: 409, code, message });
    }
}

export class TooManyRequestsError extends AppError {
    constructor(message = 'Too many requests, please try again later') {
        super({ statusCode: 429, code: ERROR_CODES.TOO_MANY_REQUESTS, message });
    }
}

export class ServiceUnavailableError extends AppError {
    constructor(message = 'Service temporarily unavailable') {
        super({ statusCode: 503, code: ERROR_CODES.SERVICE_UNAVAILABLE, message });
    }
}

/** Wraps a Supabase/PostgREST error. The client never sees the internal message. */
export class DatabaseError extends AppError {
    constructor(cause, message = 'A database error occurred') {
        super({ statusCode: 500, code: ERROR_CODES.DATABASE_ERROR, message, cause });
    }
}