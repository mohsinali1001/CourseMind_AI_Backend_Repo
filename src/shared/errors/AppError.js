/**
 * Base class for every error the API raises on purpose ("operational" errors).
 * Anything that is NOT an AppError is treated as an unexpected bug (HTTP 500).
 */
export class AppError extends Error {
    constructor({ statusCode, code, message, details, cause }) {
        super(message, cause ? { cause } : undefined);
        this.name = this.constructor.name;
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
        this.isOperational = true;
        Error.captureStackTrace?.(this, this.constructor);
    }
}