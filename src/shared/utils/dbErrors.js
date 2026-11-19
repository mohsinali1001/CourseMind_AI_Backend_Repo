import { BadRequestError, ConflictError, DatabaseError } from '../errors/index.js';

export function mapDbError(error) {
    switch (error.code) {
        case 'P0001': // raised by the schema's topic-hierarchy guard trigger
            return new BadRequestError(error.message);
        case '23505':
            return new ConflictError('This record already exists');
        case '23503':
            return new BadRequestError(
                'A referenced record does not exist or belongs to a different course'
            );
        case '23514':
            return new BadRequestError('A value is not allowed');
        default:
            return new DatabaseError(error);
    }
}