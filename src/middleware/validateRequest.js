import { ValidationError } from '../shared/errors/index.js';

/**
 * Usage: validateRequest({ body: schema, params: schema, query: schema })
 * Parsed (and cleaned) values are placed on req.validated.{body,params,query}.
 * Controllers must read from req.validated, never from the raw request.
 */
export function validateRequest(schemas) {
    return async (req, _res, next) => {
        const validated = {};
        const issues = [];

        for (const location of ['params', 'query', 'body']) {
            const schema = schemas[location];
            if (!schema) continue;

            const result = await schema.safeParseAsync(req[location] ?? {});

            if (result.success) {
                validated[location] = result.data;
            } else {
                for (const issue of result.error.issues) {
                    issues.push({
                        location,
                        field: issue.path.join('.'),
                        message: issue.message,
                    });
                }
            }
        }

        if (issues.length > 0) {
            throw new ValidationError('Validation failed', issues);
        }

        req.validated = validated;
        next();
    };
}