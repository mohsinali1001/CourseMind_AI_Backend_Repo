import { vi } from 'vitest';

import { env } from '../../src/config/env.js';

/** True when the API is configured to talk to the AI service. */
export const aiConfigured = Boolean(env.ai.internalKey);

/**
 * Replaces fetch ONLY for calls to the AI service. Supabase and every other
 * request still go through the real fetch, so authentication keeps working.
 *
 *   const ai = mockAiService(({ url }) => ({ status: 200, body: { ok: true } }));
 *   ai.calls        -> every request the API sent to the AI service
 *   ai.reset()      -> forget those calls
 *   ai.restore()    -> put the real fetch back
 */
export function mockAiService(handler = () => ({ status: 200, body: {} })) {
    const realFetch = globalThis.fetch;
    const calls = [];

    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input?.url ?? input);

        if (!url.startsWith(env.ai.serviceUrl)) {
            return realFetch(input, init);
        }

        const call = {
            url: new URL(url),
            method: init?.method ?? 'GET',
            headers: init?.headers ?? {},
            body: init?.body ? JSON.parse(init.body) : undefined,
        };
        calls.push(call);

        const { status = 200, body = {} } = await handler(call);

        return {
            ok: status >= 200 && status < 300,
            status,
            text: async () => JSON.stringify(body),
        };
    });

    return {
        calls,
        reset: () => {
            calls.length = 0;
        },
        restore: () => spy.mockRestore(),
    };
}
