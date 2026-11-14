import { randomUUID } from 'node:crypto';
import { supabaseAdmin, createAnonClient } from '../../src/config/supabase.js';

/** Short id that makes every run's data unique and easy to search for. */
export const runId = randomUUID().slice(0, 8);

/** Satisfies the API password rules (8+ chars, a letter and a number). */
export const TEST_PASSWORD = 'Passw0rd-Test-123';

const createdUserIds = new Set();

export function trackUser(id) {
    if (id) createdUserIds.add(id);
}

/**
 * Creates a confirmed user through the Auth Admin API, optionally promotes
 * them to admin, signs them in and returns their tokens.
 * The user is deleted automatically when the test file finishes.
 */
export async function createTestUser({ label = 'user', role = 'user', fullName } = {}) {
    const email = `test-${label}-${randomUUID().slice(0, 8)}@example.com`;
    const name = fullName ?? `Test ${label} ${runId}`;

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: TEST_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: name },
    });
    if (createError) {
        throw new Error(`createTestUser: could not create user: ${createError.message}`);
    }
    trackUser(created.user.id);

    if (role !== 'user') {
        const { error: roleError } = await supabaseAdmin
            .from('profiles')
            .update({ role })
            .eq('id', created.user.id);
        if (roleError) {
            throw new Error(`createTestUser: could not set role: ${roleError.message}`);
        }
    }

    const { data: signedIn, error: signInError } = await createAnonClient().auth.signInWithPassword({
        email,
        password: TEST_PASSWORD,
    });
    if (signInError) {
        throw new Error(`createTestUser: could not sign in: ${signInError.message}`);
    }

    return {
        id: created.user.id,
        email,
        fullName: name,
        role,
        password: TEST_PASSWORD,
        accessToken: signedIn.session.access_token,
        refreshToken: signedIn.session.refresh_token,
    };
}

/** Deletes every user created in this test file. Never throws. */
export async function cleanupTestUsers() {
    for (const id of createdUserIds) {
        const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
        if (error && !/not found/i.test(error.message)) {
            console.warn(`[tests] could not delete test user ${id}: ${error.message}`);
        }
    }
    createdUserIds.clear();
}