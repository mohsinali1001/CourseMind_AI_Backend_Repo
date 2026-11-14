import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['tests/**/*.test.js'],
        setupFiles: ['./tests/helpers/setup.js'],
        env: { NODE_ENV: 'test' },
        testTimeout: 30_000,
        hookTimeout: 60_000,
        // Integration files share one Supabase project, so run them one at a time.
        fileParallelism: false,
        clearMocks: true,
        coverage: {
            provider: 'v8',
            include: ['src/**/*.js'],
            exclude: ['src/server.js'],
            reporter: ['text', 'html'],
        },
    },
});