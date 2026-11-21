import { describe, it, expect } from 'vitest';

import aiRoutes from '../../src/modules/ai/ai.routes.js';

/** Handler names in the order Express runs them for one route. */
function handlersFor(method, path) {
    const layer = aiRoutes.stack.find(
        (l) => l.route && l.route.path === path && l.route.methods[method]
    );

    expect(layer, `${method.toUpperCase()} ${path} is registered`).toBeTruthy();

    return layer.route.stack.map((h) => h.name);
}

describe('AI route quota wiring', () => {
    it.each([
        ['post', '/chat'],
        ['post', '/practice/generate'],
        ['post', '/practice/formats/generate'],
    ])('%s %s consumes quota after validation, right before the controller', (method, path) => {
        const names = handlersFor(method, path);

        const quotaAt = names.indexOf('aiUsageQuota');

        expect(quotaAt).toBeGreaterThan(0);                  // not first: validation runs before it
        expect(quotaAt).toBe(names.length - 2);              // only the controller comes after it
    });

    it.each([
        ['get', '/topic-stats'],
        ['get', '/dashboard'],
    ])('read-only %s %s does not consume quota', (method, path) => {
        const layer = aiRoutes.stack.find(
            (l) => l.route && l.route.path === path && l.route.methods[method]
        );

        if (layer) {
            expect(layer.route.stack.map((h) => h.name)).not.toContain('aiUsageQuota');
        }
    });

    it('does not apply the quota to every route of the router', () => {
        const routerLevel = aiRoutes.stack
            .filter((l) => !l.route)
            .map((l) => l.name);

        expect(routerLevel).not.toContain('aiUsageQuota');
    });
});
