import { UnauthorizedError, ForbiddenError } from '../shared/errors/index.js';

/** Must run AFTER authenticate. Usage: authorize(ROLES.ADMIN) */
export function authorize(...allowedRoles) {
    return (req, _res, next) => {
        if (!req.user) {
            throw new UnauthorizedError('Authentication required');
        }
        if (!allowedRoles.includes(req.user.role)) {
            throw new ForbiddenError();
        }
        next();
    };
}