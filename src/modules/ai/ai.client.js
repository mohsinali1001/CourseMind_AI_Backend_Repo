import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { ServiceUnavailableError } from '../../shared/errors/index.js';

async function request(method, path, { query = {}, body } = {}) {
    if (!env.ai.internalKey) {
        throw new ServiceUnavailableError('AI service is not configured');
    }

    const url = new URL(path, env.ai.serviceUrl);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

    let res;
    try {
        res = await fetch(url, {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Internal-Key': env.ai.internalKey,
            },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(env.ai.timeoutMs),
        });
    } catch (err) {
        logger.error({ err, path }, 'AI service unreachable');
        throw new ServiceUnavailableError('AI service is temporarily unavailable');
    }

    if (!res.ok) {
        logger.error({ status: res.status, path }, 'AI service returned an error');
        throw new ServiceUnavailableError('AI service is temporarily unavailable');
    }

    return res.json();
}

export const aiClient = {
    get: (path, query) => request('GET', path, { query }),
    post: (path, body) => request('POST', path, { body }),
};