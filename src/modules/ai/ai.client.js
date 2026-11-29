
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError, ServiceUnavailableError } from '../../shared/errors/index.js';


async function request(method, path, { query = {}, body, timeoutMs } = {}) {
    if (!env.ai.internalKey) {
        throw new ServiceUnavailableError(
            'AI service is not configured'
        );
    }

    const url = new URL(path, env.ai.serviceUrl);

    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null) {
            url.searchParams.set(key, String(value));
        }
    }

    const effectiveTimeoutMs = timeoutMs || env.ai.timeoutMs;
    let res;

    try {
        res = await fetch(url, {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Internal-Key': env.ai.internalKey,
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(effectiveTimeoutMs),
        });
    } catch (err) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
            logger.error(
                { err, path, timeoutMs: effectiveTimeoutMs },
                'AI service request timed out'
            );
        } else {
            logger.error(
                { err, path },
                'AI service unreachable'
            );
        }

        throw new ServiceUnavailableError(
            'AI service is temporarily unavailable'
        );
    }

    const responseText = await res.text();

    let data = {};

    if (responseText) {
        try {
            data = JSON.parse(responseText);
        } catch {
            data = { detail: responseText };
        }
    }

    if (!res.ok) {
        const message =
            data.detail ||
            data.message ||
            'AI service request failed';

        logger.error(
            {
                status: res.status,
                path,
                message,
            },
            'AI service returned an error'
        );

        // Preserve meaningful client errors from FastAPI.
        if (res.status >= 400 && res.status < 500) {
            throw new AppError({
                statusCode: res.status,
                code: `AI_SERVICE_${res.status}`,
                message,
                details: data,
            });
        }

        throw new ServiceUnavailableError(
            'AI service is temporarily unavailable'
        );
    }

    return data;
}


export const aiClient = {
    get: (path, query) => request('GET', path, { query }),

    post: (path, body, options = {}) =>
        request('POST', path, { body, ...options }),

    put: (path, body, options = {}) =>
        request('PUT', path, { body, ...options }),

    patch: (path, body) => request('PATCH', path, { body }),
};
