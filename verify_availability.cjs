/**
 * verify_availability.cjs
 * E2E test for Driver Availability Management (Phase 18)
 * Uses an existing driver — no Edge Function needed.
 */
const { createClient } = require('@supabase/supabase-js');
const { execSync } = require('child_process');

const URL  = 'https://ayucatrmlenxbojnrnde.supabase.co';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';

const anon = createClient(URL, ANON);

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    console.error(`  ❌ FAIL: ${msg}`);
    failed++;
  } else {
    console.log(`  ✅ PASS: ${msg}`);
    passed++;
  }
}

function sql(query) {
  return execSync(`npx supabase db query --linked "${query.replace(/"/g, '\\"')}"`, {
    encoding: 'utf8', cwd: __dirname
  });
}

async function main() {
  console.log('\n══════════════════════════════════════════════════════');
  console.log('  Driver Availability Management — E2E Verification');
  console.log('══════════════════════════════════════════════════════\n');

  // ── Step 0: Clean state ─────────────────────────────────
  console.log('Step 0: Cleaning database...');
  execSync('npx supabase db query --linked --file force_clean.sql', { encoding: 'utf8', cwd: __dirname });
  console.log('  ✅ Cleaned');

  // ── Step 1: Verify schema exists ────────────────────────
  console.log('\nStep 1: Verifying schema (availability_mode column + log table)...');
  const schemaOut = sql("SELECT column_name FROM information_schema.columns WHERE table_name = 'drivers' AND column_name = 'availability_mode'");
  assert(schemaOut.includes('availability_mode'), 'availability_mode column exists in drivers table');

  const logTableOut = sql("SELECT table_name FROM information_schema.tables WHERE table_name = 'driver_availability_logs'");
  assert(logTableOut.includes('driver_availability_logs'), 'driver_availability_logs table exists');

  // ── Step 2: Verify RPCs exist ───────────────────────────
  console.log('\nStep 2: Verifying RPCs...');
  // PostgreSQL lowercases unquoted identifiers — search with lower()
  const rpcOut = sql("SELECT proname FROM pg_proc WHERE lower(proname) IN ('set_driver_availability', 'handle_driver_offline', 'assignnextnearestdriver') ORDER BY proname");
  assert(rpcOut.includes('set_driver_availability'), 'set_driver_availability RPC exists');
  assert(rpcOut.includes('handle_driver_offline'), 'handle_driver_offline RPC exists');
  assert(rpcOut.includes('assignnextnearestdriver') || rpcOut.includes('assignNextNearestDriver'), 'assignNextNearestDriver RPC exists');

  // ── Step 3: Verify assignNextNearestDriver filters availability_mode ──
  console.log('\nStep 3: Verifying assignNextNearestDriver respects availability_mode...');
  const fnSrc = sql("SELECT prosrc FROM pg_proc WHERE lower(proname) = 'assignnextnearestdriver'");
  assert(fnSrc.includes('availability_mode'), "assignNextNearestDriver function includes availability_mode filter");

  // ── Step 4: Verify create_assignment_for_dhalao filters availability_mode ──
  console.log('\nStep 4: Verifying create_assignment_for_dhalao respects availability_mode...');
  const fnSrc2 = sql("SELECT prosrc FROM pg_proc WHERE proname = 'create_assignment_for_dhalao'");
  assert(fnSrc2.includes('availability_mode'), "create_assignment_for_dhalao function includes availability_mode filter");

  // ── Step 5: Log in as officer ────────────────────────────
  console.log('\nStep 5: Logging in as Officer...');
  const { data: ol, error: oErr } = await anon.auth.signInWithPassword({
    email: 'officer@municipal.gov.in',
    password: process.env.SUDS_TEST_PASSWORD
  });
  if (oErr) { console.error('  ❌ Officer login failed:', oErr.message); process.exit(1); }
  const officer = createClient(URL, ANON, { global: { headers: { Authorization: `Bearer ${ol.session.access_token}` } } });
  console.log('  ✅ Officer authenticated');

  // ── Step 6: Get an existing available driver ─────────────
  console.log('\nStep 6: Fetching an existing available driver...');
  const { data: drivers } = await officer.from('drivers').select('id, name, status, availability_mode').limit(5);
  if (!drivers || drivers.length === 0) { console.error('  ❌ No drivers found in database'); process.exit(1); }

  const testDriver = drivers[0];
  console.log(`  ℹ️  Using driver: ${testDriver.name} (${testDriver.id})`);

  // Make the driver available with a known location
  sql(`UPDATE drivers SET status = 'available', availability_mode = 'available', latitude = 28.640, longitude = 77.230 WHERE id = '${testDriver.id}'`);
  // Set all others offline so our driver is the only candidate
  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline' WHERE id != '${testDriver.id}'`);
  console.log('  ✅ Driver set to available at known location; all others set offline');

  // ── Step 7: assignment_mode = 'offline' blocks assignment ──
  console.log('\nStep 7: Test — offline driver is NOT selected for assignment...');
  sql(`UPDATE drivers SET availability_mode = 'offline' WHERE id = '${testDriver.id}'`);
  
  // Trigger assignment
  sql("UPDATE dhalaos SET fill_level = 88 WHERE dhalao_name = 'Dhalao 2'");
  await new Promise(r => setTimeout(r, 3000));

  const { data: newNotifs } = await officer
    .from('notifications')
    .select('id, driver_id, status, created_at')
    .eq('driver_id', testDriver.id)
    .gte('created_at', new Date(Date.now() - 6000).toISOString())
    .limit(5);

  assert(
    !newNotifs || newNotifs.length === 0,
    'Offline driver received NO new notifications'
  );

  // Reset
  execSync('npx supabase db query --linked --file force_clean.sql', { encoding: 'utf8', cwd: __dirname });
  sql(`UPDATE drivers SET status = 'available', availability_mode = 'available', latitude = 28.640, longitude = 77.230 WHERE id = '${testDriver.id}'`);
  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline' WHERE id != '${testDriver.id}'`);

  // ── Step 8: availability_mode = 'busy' blocks assignment ──
  console.log('\nStep 8: Test — busy driver is NOT selected for assignment...');
  sql(`UPDATE drivers SET availability_mode = 'busy' WHERE id = '${testDriver.id}'`);
  sql("UPDATE dhalaos SET fill_level = 88 WHERE dhalao_name = 'Dhalao 2'");
  await new Promise(r => setTimeout(r, 3000));

  const { data: busyNotifs } = await officer
    .from('notifications')
    .select('id, driver_id, status, created_at')
    .eq('driver_id', testDriver.id)
    .gte('created_at', new Date(Date.now() - 6000).toISOString())
    .limit(5);

  assert(
    !busyNotifs || busyNotifs.length === 0,
    'Busy driver received NO new notifications'
  );

  // Reset
  execSync('npx supabase db query --linked --file force_clean.sql', { encoding: 'utf8', cwd: __dirname });
  sql(`UPDATE drivers SET status = 'available', availability_mode = 'available', latitude = 28.640, longitude = 77.230 WHERE id = '${testDriver.id}'`);
  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline' WHERE id != '${testDriver.id}'`);

  // ── Step 9: availability_mode = 'available' receives assignment ──
  console.log('\nStep 9: Test — available driver IS selected for assignment...');
  // Reset fill_level first so trigger fires on state transition to 88
  sql("UPDATE dhalaos SET fill_level = 0 WHERE dhalao_name = 'Dhalao 2'");
  await new Promise(r => setTimeout(r, 500));
  sql("UPDATE dhalaos SET fill_level = 88 WHERE dhalao_name = 'Dhalao 2'");
  await new Promise(r => setTimeout(r, 4000));

  // Use SQL CLI (bypasses RLS, sees all rows). Using Postgres NOW() to avoid clock drift
  const notifCheck = sql(`SELECT id FROM notifications WHERE driver_id = '${testDriver.id}' AND created_at >= NOW() - INTERVAL '10 seconds' LIMIT 3`);
  assert(notifCheck.includes('id'), 'Available driver received notification for assignment (confirmed via SQL)');

  // ── Step 10: Availability log entries ───────────────────
  console.log('\nStep 10: Verifying driver_availability_logs entries...');
  // Direct SQL updates trigger the DB trigger trg_log_availability_change
  sql(`UPDATE drivers SET availability_mode = 'busy' WHERE id = '${testDriver.id}'`);
  await new Promise(r => setTimeout(r, 300));
  sql(`UPDATE drivers SET availability_mode = 'available' WHERE id = '${testDriver.id}'`);
  await new Promise(r => setTimeout(r, 500));

  // Use SQL CLI (bypasses RLS on driver_availability_logs)
  const logCheck = sql(`SELECT COUNT(*) as cnt FROM driver_availability_logs WHERE driver_id = '${testDriver.id}'`);
  // Match both string and integer formats in the JSON output
  const logCount = parseInt((logCheck.match(/"cnt":\s*"?(\d+)"?/) || [])[1] || '0');
  assert(logCount >= 2, `Availability change logs recorded (found: ${logCount})`);
  if (logCount > 0) {
    const latestLog = sql(`SELECT previous_mode, new_mode, changed_at FROM driver_availability_logs WHERE driver_id = '${testDriver.id}' ORDER BY changed_at DESC LIMIT 1`);
    console.log(`  ℹ️  Latest log entry recorded in DB`);
  }

  // ── Summary ─────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════════');
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log('══════════════════════════════════════════════════════');

  if (failed > 0) {
    console.log('\n⚠️  Some tests failed. Review output above.\n');
    process.exit(1);
  } else {
    console.log('\n🎉 ALL TESTS PASSED — Availability Management is working correctly!\n');
  }
}

main().catch(err => {
  console.error('\n❌ Unexpected error:', err.message || err);
  process.exit(1);
});
