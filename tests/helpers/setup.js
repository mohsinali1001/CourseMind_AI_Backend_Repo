import { afterAll } from 'vitest';
import { cleanupTestUsers } from './testUsers.js';

// Runs after every test file, so users are removed even if a test fails.
afterAll(async () => {
    await cleanupTestUsers();
});