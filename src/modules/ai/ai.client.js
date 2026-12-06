
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError, ServiceUnavailableError } from '../../shared/errors/index.js';

const FALLBACK_AI_ERROR_MESSAGE = 'AI service request failed';

export function normalizeDetail(detail) {
    if (typeof detail === 'string') {
        return detail.trim() || FALLBACK_AI_ERROR_MESSAGE;
    }

    if (Array.isArray(detail)) {
        const parts = detail
            .map((item) => {
                if (typeof item === 'string') return item.trim();
                if (!item || typeof item !== 'object') return '';
                const msg = typeof item.msg === 'string' ? item.msg.trim() : '';
                const loc = Array.isArray(item.loc)
                    ? item.loc.filter((part) => part !== 'body' && part !== 'query')
                    : [];
                const field = loc.length > 0 ? String(loc[loc.length - 1]) : '';
                if (field && msg) return `${field}: ${msg}`;
                return msg || field;
            })
            .filter(Boolean);

        if (parts.length > 0) return parts.join('; ');
        return FALLBACK_AI_ERROR_MESSAGE;
    }

    if (detail !== undefined && detail !== null) {
        try {
            const serialized = JSON.stringify(detail);
            if (serialized && serialized !== '{}') return serialized;
        } catch {
            return FALLBACK_AI_ERROR_MESSAGE;
        }
    }

    return FALLBACK_AI_ERROR_MESSAGE;
}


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
        const rawDetail =
            data?.detail !== undefined && data?.detail !== null && data?.detail !== ''
                ? data.detail
                : data?.message;
        const message = normalizeDetail(rawDetail);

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

    patch: (path, body, options = {}) =>
        request('PATCH', path, { body, ...options }),
};
