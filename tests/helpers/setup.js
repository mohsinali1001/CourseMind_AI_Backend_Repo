

import { afterAll } from 'vitest';
import { cleanupTestUsers } from './testUsers.js';

// Every integration file creates real Supabase users. Delete them (and, by
// cascade, their courses, notifications, practice data ...) when the file ends.
afterAll(async () => {
    await cleanupTestUsers();
});
