import dotenv from 'dotenv';
import { supabaseAdmin, createAnonClient } from '../src/config/supabase.js';
import { ROLES } from '../src/shared/constants/roles.js';
import { registerSchema } from '../src/modules/auth/auth.validation.js';

dotenv.config();

const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
const adminPassword = process.env.ADMIN_PASSWORD || '';
const adminName = (process.env.ADMIN_NAME || 'CourseMind Administrator').trim();

async function main() {
    console.log('----------------------------------------------------');
    console.log(' CourseMind AI — Administrator Account Seeder');
    console.log('----------------------------------------------------\n');

    // 1. Validate required environment variables
    if (!adminEmail) {
        console.error('[seed:admin] Error: ADMIN_EMAIL environment variable is required.');
        console.error('Please configure ADMIN_EMAIL in Backend/.env and try again.');
        process.exit(1);
    }

    if (!adminPassword) {
        console.error('[seed:admin] Error: ADMIN_PASSWORD environment variable is required.');
        console.error('Please configure ADMIN_PASSWORD in Backend/.env and try again.');
        process.exit(1);
    }

    // 2. Validate input against existing auth validation rules
    const validationResult = registerSchema.safeParse({
        email: adminEmail,
        password: adminPassword,
        full_name: adminName,
    });

    if (!validationResult.success) {
        console.error('[seed:admin] Error: Administrator credentials do not meet validation rules:');
        for (const issue of validationResult.error.issues) {
            console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
        }
        process.exit(1);
    }

    console.log(`[seed:admin] Validating administrator: ${adminEmail} (${adminName})...`);

    // 3. Find if auth user already exists in auth.users
    let existingAuthUser = null;
    let page = 1;
    const perPage = 50;

    try {
        while (true) {
            const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
            if (error) {
                console.error(`[seed:admin] Database error while querying users: ${error.message}`);
                process.exit(1);
            }

            const found = (data?.users || []).find(
                (u) => u.email?.toLowerCase() === adminEmail.toLowerCase()
            );

            if (found) {
                existingAuthUser = found;
                break;
            }

            if (!data?.users || data.users.length < perPage) {
                break;
            }
            page++;
        }
    } catch (err) {
        console.error(`[seed:admin] Connection failure reaching Supabase: ${err.message}`);
        process.exit(1);
    }

    // 4. Handle Idempotency / Conflict
    if (existingAuthUser) {
        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, role')
            .eq('id', existingAuthUser.id)
            .maybeSingle();

        if (profileError) {
            console.error(`[seed:admin] Failed to retrieve existing user profile: ${profileError.message}`);
            process.exit(1);
        }

        if (profile?.role === ROLES.ADMIN) {
            console.log('\n[seed:admin] === IDEMPOTENCY CHECK PASSED ===');
            console.log(`[seed:admin] Account already exists and is already configured as Administrator.`);
            console.log(`  - User ID: ${existingAuthUser.id}`);
            console.log(`  - Email:   ${existingAuthUser.email}`);
            console.log(`  - Name:    ${profile.full_name}`);
            console.log(`  - Role:    ${profile.role}`);
            console.log('[seed:admin] Safe exit: No changes made.\n');
            process.exit(0);
        } else {
            console.error('\n[seed:admin] === CONFLICT DETECTED ===');
            console.error(`[seed:admin] Conflict: An account with email "${adminEmail}" already exists,`);
            console.error(`[seed:admin] but its role is "${profile?.role || 'user'}" (not administrator).`);
            console.error(`[seed:admin] Security Policy: Refusing to silently elevate privileges of an existing account.`);
            console.error(`[seed:admin] Please provide a dedicated administrator email or resolve the conflict.\n`);
            process.exit(1);
        }
    }

    // 5. Create new Administrator user
    console.log(`[seed:admin] Creating new administrator account in Supabase Auth...`);

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: adminEmail,
        password: adminPassword,
        email_confirm: true,
        user_metadata: { full_name: adminName },
    });

    if (createError) {
        console.error(`[seed:admin] Failed to create user in Supabase Auth: ${createError.message}`);
        process.exit(1);
    }

    const newUserId = created.user.id;
    console.log(`[seed:admin] Auth user created with ID: ${newUserId}`);

    // 6. Elevate profile to admin role
    console.log(`[seed:admin] Setting role "${ROLES.ADMIN}" in public.profiles...`);

    // In case the PostgreSQL trigger handle_new_user takes a moment, attempt update
    let profileUpdated = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
        const { data: updated, error: roleError } = await supabaseAdmin
            .from('profiles')
            .update({ role: ROLES.ADMIN, full_name: adminName })
            .eq('id', newUserId)
            .select('id, full_name, role')
            .maybeSingle();

        if (!roleError && updated && updated.role === ROLES.ADMIN) {
            profileUpdated = true;
            break;
        }

        // Brief delay before retry
        await new Promise((resolve) => setTimeout(resolve, 300));
    }

    if (!profileUpdated) {
        // Fallback upsert if trigger was bypassed
        const { error: upsertError } = await supabaseAdmin
            .from('profiles')
            .upsert({
                id: newUserId,
                full_name: adminName,
                role: ROLES.ADMIN,
            });

        if (upsertError) {
            console.error(`[seed:admin] Failed to set administrator role: ${upsertError.message}`);
            process.exit(1);
        }
    }

    // 7. Test authentication compatibility via standard login mechanism
    console.log(`[seed:admin] Verifying login compatibility with standard credentials...`);
    const { data: authTest, error: authTestError } = await createAnonClient().auth.signInWithPassword({
        email: adminEmail,
        password: adminPassword,
    });

    if (authTestError) {
        console.error(`[seed:admin] Warning: Created account but login test failed: ${authTestError.message}`);
        process.exit(1);
    }

    if (!authTest.session?.access_token) {
        console.error('[seed:admin] Error: Login test succeeded but no access token was returned.');
        process.exit(1);
    }

    console.log('\n[seed:admin] === ADMINISTRATOR ACCOUNT CREATED SUCCESSFULLY ===');
    console.log(`  - User ID:   ${newUserId}`);
    console.log(`  - Email:     ${adminEmail}`);
    console.log(`  - Name:      ${adminName}`);
    console.log(`  - Role:      ${ROLES.ADMIN}`);
    console.log(`  - Auth Test: PASSED (Verified via signInWithPassword)`);
    console.log(`  - Status:    Ready for Admin Dashboard testing.\n`);

    process.exit(0);
}

main().catch((err) => {
    console.error(`[seed:admin] Unhandled exception: ${err.message}`);
    process.exit(1);
});
