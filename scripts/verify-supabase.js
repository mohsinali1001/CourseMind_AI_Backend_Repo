import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  supabaseAdmin,
  createAnonClient,
  createUserClient,
} from '../src/config/supabase.js';

const runId = randomUUID().slice(0, 8);
const password = `Test-${randomUUID()}`;
const createdUserIds = [];
let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL  ${name}\n        -> ${error.message}`);
  }
}

function unwrap({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

async function createTestUser(label) {
  const email = `verify-${label}-${runId}@example.com`;

  const created = unwrap(
    await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Verify User ${label.toUpperCase()}` },
    })
  );
  createdUserIds.push(created.user.id);

  const signedIn = unwrap(
    await createAnonClient().auth.signInWithPassword({ email, password })
  );

  return {
    id: created.user.id,
    client: createUserClient(signedIn.session.access_token),
  };
}

async function main() {
  console.log('\nCourseMind AI - Supabase verification\n');

  let userA;
  let userB;
  let course;

  try {
    // ---------- Connection and schema ----------
    await check('profiles table is reachable (admin client)', async () => {
      unwrap(
        await supabaseAdmin
          .from('profiles')
          .select('id', { count: 'exact', head: true })
      );
    });

    await check('courses table is reachable (admin client)', async () => {
      unwrap(
        await supabaseAdmin
          .from('courses')
          .select('id', { count: 'exact', head: true })
      );
    });

    await check('anonymous (logged-out) client cannot read courses', async () => {
      const { data, error } = await createAnonClient()
        .from('courses')
        .select('id');
      assert.ok(error || (data && data.length === 0), 'anonymous read was allowed');
    });

    // ---------- Users and profile trigger ----------
    await check('create two confirmed test users and sign them in', async () => {
      userA = await createTestUser('a');
      userB = await createTestUser('b');
    });

    if (!userA || !userB) {
      console.log('\n  Cannot continue: test users were not created.');
      return;
    }

    await check('profile row is auto-created with role "user"', async () => {
      const rows = unwrap(
        await supabaseAdmin.from('profiles').select('*').eq('id', userA.id)
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].role, 'user');
      assert.equal(rows[0].full_name, 'Verify User A');
    });

    // ---------- Courses: allowed actions ----------
    await check('user A can create a course for themselves', async () => {
      course = unwrap(
        await userA.client
          .from('courses')
          .insert({
            user_id: userA.id,
            title: 'Verification Course',
            course_code: 'VER-101',
            semester: 'Fall 2026',
            description: 'Created by verify-supabase script',
          })
          .select()
          .single()
      );
      assert.equal(course.user_id, userA.id);
    });

    await check('user A can list their own course', async () => {
      const rows = unwrap(await userA.client.from('courses').select('id'));
      assert.equal(rows.length, 1);
    });

    await check('user A can update allowed course fields', async () => {
      const rows = unwrap(
        await userA.client
          .from('courses')
          .update({ title: 'Verification Course (edited)' })
          .eq('id', course.id)
          .select()
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].title, 'Verification Course (edited)');
      assert.ok(
        new Date(rows[0].updated_at) > new Date(rows[0].created_at),
        'updated_at trigger did not run'
      );
    });

    await check('user A can update their own full_name', async () => {
      const rows = unwrap(
        await userA.client
          .from('profiles')
          .update({ full_name: 'Verify User A Renamed' })
          .eq('id', userA.id)
          .select()
      );
      assert.equal(rows.length, 1);
    });

    // ---------- Security: blocked actions ----------
    await check('user B cannot see user A\'s course', async () => {
      const rows = unwrap(await userB.client.from('courses').select('id'));
      assert.equal(rows.length, 0);
    });

    await check('user B cannot update user A\'s course', async () => {
      const rows = unwrap(
        await userB.client
          .from('courses')
          .update({ title: 'Hacked' })
          .eq('id', course.id)
          .select()
      );
      assert.equal(rows.length, 0);
      const original = unwrap(
        await supabaseAdmin.from('courses').select('title').eq('id', course.id)
      );
      assert.equal(original[0].title, 'Verification Course (edited)');
    });

    await check('user B cannot delete user A\'s course', async () => {
      const rows = unwrap(
        await userB.client.from('courses').delete().eq('id', course.id).select()
      );
      assert.equal(rows.length, 0);
      const stillThere = unwrap(
        await supabaseAdmin.from('courses').select('id').eq('id', course.id)
      );
      assert.equal(stillThere.length, 1);
    });

    await check('user A cannot create a course owned by user B', async () => {
      const { error } = await userA.client
        .from('courses')
        .insert({ user_id: userB.id, title: 'Impersonation attempt' });
      assert.ok(error, 'insert for another user was allowed');
    });

    await check('user A cannot promote themselves to admin', async () => {
      const { error } = await userA.client
        .from('profiles')
        .update({ role: 'admin' })
        .eq('id', userA.id);
      assert.ok(error, 'role update was allowed');
      const rows = unwrap(
        await supabaseAdmin.from('profiles').select('role').eq('id', userA.id)
      );
      assert.equal(rows[0].role, 'user');
    });

    await check('user A cannot edit protected course columns (created_at)', async () => {
      const { error } = await userA.client
        .from('courses')
        .update({ created_at: new Date(0).toISOString() })
        .eq('id', course.id);
      assert.ok(error, 'protected column update was allowed (apply the 11B patch)');
    });

    // ---------- Delete ----------
    await check('user A can delete their own course', async () => {
      const rows = unwrap(
        await userA.client.from('courses').delete().eq('id', course.id).select()
      );
      assert.equal(rows.length, 1);
    });
  } finally {
    // ---------- Cleanup ----------
    for (const id of createdUserIds) {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
      if (error) console.log(`  WARN  could not delete test user ${id}: ${error.message}`);
    }
    console.log(`\n  Cleaned up ${createdUserIds.length} test user(s).`);
    console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
    process.exitCode = failed > 0 ? 1 : 0;
  }
}

main().catch((error) => {
  console.error('\nUnexpected error:', error.message);
  process.exitCode = 1;
});