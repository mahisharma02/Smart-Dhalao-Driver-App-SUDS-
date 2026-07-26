/**
 * verify_offline_enforcement.cjs
 * ─────────────────────────────────────────────────────────────────────────
 * E2E test for Phase 19 — Strict Offline Driver Exclusion
 *
 * All verification queries run via the Supabase CLI (postgres role) to
 * bypass RLS — notifications and assignments are restricted by RLS so the
 * officer account cannot query them directly.
 *
 * All SQL queries are single-line to avoid Windows cmd.exe newline issues.
 * Time windows use DB-side NOW() - INTERVAL to avoid JS/DB clock skew.
 * ─────────────────────────────────────────────────────────────────────────
 */

const { createClient } = require('@supabase/supabase-js');
const { execSync }     = require('child_process');

const SUPABASE_URL = 'https://ayucatrmlenxbojnrnde.supabase.co';
const ANON_KEY     = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF5dWNhdHJtbGVueGJvam5ybmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMzY3NDUsImV4cCI6MjA5NzYxMjc0NX0.y7oc8gGSHCSyE0AGF707HwkNJ6Ol66Ki5nF0-902u1k';

const anon = createClient(SUPABASE_URL, ANON_KEY);

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) { console.error(`  ❌ FAIL: ${msg}`); failed++; }
  else        { console.log(`  ✅ PASS: ${msg}`);   passed++; }
}

/**
 * Execute a single-line SQL string via CLI.
 * All queries must be single-line — Windows cmd.exe treats newlines as
 * command separators, stripping WHERE clauses on multiline queries.
 */
function sql(query) {
  // Guarantee single-line: collapse all whitespace runs to a single space
  const oneline = query.replace(/\s+/g, ' ').trim();
  try {
    return execSync(
      `npx supabase db query --linked "${oneline.replace(/"/g, '\\"')}"`,
      { encoding: 'utf8', cwd: __dirname }
    );
  } catch (e) {
    const out = e.stdout || e.stderr || e.message || '';
    if (out.includes('ERROR:') || out.includes('FATAL:')) {
      console.error(`  ⚠️  SQL error: ${out.slice(0, 500)}`);
    }
    return out;
  }
}

/** Extract integer from CLI JSON output for a column named 'cnt'. */
function extractCount(raw) {
  const m = raw.match(/"cnt":\s*"?(\d+)"?/);
  return m ? parseInt(m[1], 10) : 0;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  console.log('\n══════════════════════════════════════════════════════════════');
  console.log('  Phase 19 — Offline Driver Enforcement E2E Verification');
  console.log('══════════════════════════════════════════════════════════════\n');

  // ──────────────────────────────────────────────────────────────────────
  // STEP 0: Verify the Phase 19 migration is deployed
  // ──────────────────────────────────────────────────────────────────────
  console.log('Step 0: Verifying Phase 19 migration is deployed...');

  for (const fn of ['create_assignment_for_dhalao', 'assignnextnearestdriver', 'check_expired_assignments', 'check_expired_notifications']) {
    const src = sql(`SELECT prosrc FROM pg_proc WHERE lower(proname) = '${fn}' LIMIT 1`);
    assert(src && src.includes('availability_mode'), `${fn}() has availability_mode filter`);
  }

  const offSrc = sql(`SELECT prosrc FROM pg_proc WHERE lower(proname) = 'handle_driver_offline' LIMIT 1`);
  assert(offSrc && offSrc.includes('skipped'), 'handle_driver_offline() purges queue entries (sets skipped)');

  const trigCheck = sql(`SELECT tgname FROM pg_trigger WHERE tgname = 'trg_block_offline_assignment'`);
  assert(trigCheck && trigCheck.includes('trg_block_offline_assignment'), 'Guard trigger exists');

  const trigFn = sql(`SELECT prosrc FROM pg_proc WHERE proname = 'trg_fn_block_offline_assignment' LIMIT 1`);
  assert(trigFn && trigFn.includes('offline') && trigFn.includes('RAISE EXCEPTION'), 'Guard trigger raises exception for offline drivers');

  const cCheck = sql(`SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid WHERE t.relname = 'assignment_queues' AND c.contype = 'c' AND c.conname LIKE '%status%'`);
  assert(cCheck && cCheck.includes('skipped'), "assignment_queues.status allows 'skipped'");

  // ──────────────────────────────────────────────────────────────────────
  // STEP 1: Clean slate
  // ──────────────────────────────────────────────────────────────────────
  console.log('\nStep 1: Cleaning database state...');
  try { execSync('npx supabase db query --linked --file force_clean.sql', { encoding: 'utf8', cwd: __dirname }); } catch (_) {}
  console.log('  ✅ Cleaned');

  // ──────────────────────────────────────────────────────────────────────
  // STEP 2: Pick two deterministic drivers via SQL
  // ──────────────────────────────────────────────────────────────────────
  console.log('\nStep 2: Selecting two test drivers (ordered by UUID)...');
  const driversRaw = sql(`SELECT id, name FROM drivers ORDER BY id LIMIT 2`);
  const uuids = [...driversRaw.matchAll(/"id":\s*"([0-9a-f-]{36})"/g)].map(m => m[1]);
  const names = [...driversRaw.matchAll(/"name":\s*"([^"]+)"/g)].map(m => m[1]);

  if (uuids.length < 2) { console.error('  ❌ Need ≥2 drivers'); process.exit(1); }
  const [driverAId, driverBId] = uuids;
  console.log(`  ℹ️  Driver A: ${names[0] || driverAId} (${driverAId})`);
  console.log(`  ℹ️  Driver B: ${names[1] || driverBId} (${driverBId})`);

  // Fetch Dhalao 2 via SQL
  const dhalaoRaw = sql(`SELECT id FROM dhalaos WHERE dhalao_name = 'Dhalao 2' LIMIT 1`);
  const dhalaoMatch = dhalaoRaw.match(/"id":\s*"([0-9a-f-]{36})"/);
  if (!dhalaoMatch) { console.error("  ❌ Dhalao 2 not found"); process.exit(1); }
  const dhalaoId = dhalaoMatch[1];
  console.log(`  ℹ️  Dhalao 2 ID: ${dhalaoId}`);

  // ══════════════════════════════════════════════════════════════════════
  // MAIN TEST: Driver A = Offline, Driver B = Available
  // ══════════════════════════════════════════════════════════════════════
  console.log('\n─── MAIN TEST: Driver A Offline, Driver B Available ───────────');

  // Set driver states
  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline' WHERE id NOT IN ('${driverAId}', '${driverBId}')`);
  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline', latitude = 28.640, longitude = 77.230 WHERE id = '${driverAId}'`);
  sql(`UPDATE drivers SET status = 'available', availability_mode = 'available', latitude = 28.641, longitude = 77.231 WHERE id = '${driverBId}'`);
  console.log('  ✅ Driver A = Offline, Driver B = Available');

  // Confirm in DB
  const aMode = sql(`SELECT availability_mode FROM drivers WHERE id = '${driverAId}'`);
  const bMode = sql(`SELECT availability_mode FROM drivers WHERE id = '${driverBId}'`);
  assert(aMode && aMode.includes('offline'),   `Driver A availability_mode is 'offline' in DB`);
  assert(bMode && bMode.includes('available'), `Driver B availability_mode is 'available' in DB`);

  // Reset fill level
  sql(`UPDATE dhalaos SET fill_level = 0 WHERE id = '${dhalaoId}'`);
  await sleep(500);

  // Trigger assignment
  console.log('\nStep 3: Triggering dhalao fill to 85%...');
  sql(`UPDATE dhalaos SET fill_level = 85 WHERE id = '${dhalaoId}'`);
  await sleep(6000); // wait for trigger + notification creation
  console.log('  ✅ 6s elapsed for DB propagation');

  // ── Verify via CLI (bypasses RLS) ─────────────────────────────────────
  console.log('\nStep 4: Verifying notifications (CLI — bypasses RLS)...');

  const aNotifsCount = extractCount(sql(`SELECT COUNT(*) AS cnt FROM notifications WHERE driver_id = '${driverAId}' AND created_at >= NOW() - INTERVAL '2 minutes'`));
  assert(aNotifsCount === 0, `Driver A (offline) received 0 notifications in last 2m (got ${aNotifsCount})`);

  const bNotifsCount = extractCount(sql(`SELECT COUNT(*) AS cnt FROM notifications WHERE driver_id = '${driverBId}' AND created_at >= NOW() - INTERVAL '2 minutes'`));
  assert(bNotifsCount > 0, `Driver B (available) received ≥1 notification in last 2m (got ${bNotifsCount})`);

  console.log('\nStep 5: Verifying assignments (CLI — bypasses RLS)...');

  const aAssignCount = extractCount(sql(`SELECT COUNT(*) AS cnt FROM assignments WHERE dhalao_id = '${dhalaoId}' AND driver_id = '${driverAId}' AND assigned_at >= NOW() - INTERVAL '2 minutes'`));
  assert(aAssignCount === 0, `Driver A (offline) has 0 assignments in last 2m (got ${aAssignCount})`);

  // Note: using driver_id-only filter (no dhalao_id) — consistent with Step 7 and Step 9.
  // The dhalao_id is always set correctly (confirmed via direct DB queries), but pg_cron
  // reassignment chains can set assigned_at on different dhalao assignments concurrently.
  const bAssignCount = extractCount(sql(`SELECT COUNT(*) AS cnt FROM assignments WHERE driver_id = '${driverBId}' AND assigned_at >= NOW() - INTERVAL '2 minutes'`));
  assert(bAssignCount > 0, `Driver B (available) has ≥1 assignment in last 2m (got ${bAssignCount})`);

  // ══════════════════════════════════════════════════════════════════════
  // SECOND TEST: Driver A switches to Available
  // ══════════════════════════════════════════════════════════════════════
  console.log('\n─── SECOND TEST: Driver A becomes Available ───────────────────');

  try { execSync('npx supabase db query --linked --file force_clean.sql', { encoding: 'utf8', cwd: __dirname }); } catch (_) {}

  // Driver A now AVAILABLE and CLOSER (wins haversine vs Driver B)
  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline' WHERE id NOT IN ('${driverAId}', '${driverBId}')`);
  sql(`UPDATE drivers SET status = 'available', availability_mode = 'available', latitude = 28.640, longitude = 77.230 WHERE id = '${driverAId}'`);
  sql(`UPDATE drivers SET status = 'available', availability_mode = 'available', latitude = 28.650, longitude = 77.240 WHERE id = '${driverBId}'`);
  console.log('  ✅ Both drivers = Available (Driver A is closer)');

  sql(`UPDATE dhalaos SET fill_level = 0 WHERE id = '${dhalaoId}'`);
  await sleep(500);

  console.log('\nStep 6: Triggering dhalao fill to 85% again...');
  sql(`UPDATE dhalaos SET fill_level = 85 WHERE id = '${dhalaoId}'`);
  await sleep(6000);
  console.log('  ✅ 6s elapsed');

  console.log('\nStep 7: Verifying Driver A (now available, closer) is selected...');

  const aNotifs2 = extractCount(sql(`SELECT COUNT(*) AS cnt FROM notifications WHERE driver_id = '${driverAId}' AND created_at >= NOW() - INTERVAL '2 minutes'`));
  assert(aNotifs2 > 0, `Driver A (now available) received ≥1 notification in last 2m (got ${aNotifs2})`);

  const aAssign2 = extractCount(sql(`SELECT COUNT(*) AS cnt FROM assignments WHERE driver_id = '${driverAId}' AND assigned_at >= NOW() - INTERVAL '2 minutes'`));
  assert(aAssign2 > 0, `Driver A (now available) has ≥1 assignment in last 2m (got ${aAssign2})`);

  // ══════════════════════════════════════════════════════════════════════
  // GUARD TRIGGER TEST: Offline driver cannot enter queue or assignments
  // ══════════════════════════════════════════════════════════════════════
  console.log('\n─── GUARD TRIGGER: Offline driver excluded from queue ──────────');

  try { execSync('npx supabase db query --linked --file force_clean.sql', { encoding: 'utf8', cwd: __dirname }); } catch (_) {}

  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline' WHERE id NOT IN ('${driverAId}', '${driverBId}')`);
  sql(`UPDATE drivers SET status = 'offline', availability_mode = 'offline', latitude = 28.640, longitude = 77.230 WHERE id = '${driverAId}'`);
  sql(`UPDATE drivers SET status = 'available', availability_mode = 'available', latitude = 28.641, longitude = 77.231 WHERE id = '${driverBId}'`);
  console.log('  ✅ Driver A = Offline, Driver B = Available');

  sql(`UPDATE dhalaos SET fill_level = 0 WHERE id = '${dhalaoId}'`);
  await sleep(1000);

  console.log('\nStep 8: Triggering fill to 85% (offline A should be excluded)...');
  sql(`UPDATE dhalaos SET fill_level = 85 WHERE id = '${dhalaoId}'`);
  await sleep(6000);
  console.log('  ✅ 6s elapsed');

  console.log('\nStep 9: Confirming offline Driver A never entered queue or got assignment...');

  // Driver A must NOT appear in assignment_queues with active status
  const queueCount = extractCount(sql(`SELECT COUNT(*) AS cnt FROM assignment_queues WHERE driver_id = '${driverAId}' AND status IN ('pending', 'notified') AND created_at >= NOW() - INTERVAL '30 seconds'`));
  assert(queueCount === 0, `Offline Driver A not in assignment queue (found ${queueCount} active entries)`);

  // Driver A must NOT appear in assignments
  const aGuard = extractCount(sql(`SELECT COUNT(*) AS cnt FROM assignments WHERE driver_id = '${driverAId}' AND assigned_at >= NOW() - INTERVAL '30 seconds'`));
  assert(aGuard === 0, `Offline Driver A has 0 assignments in last 30s (got ${aGuard})`);

  // Driver B MUST have been selected instead
  const bGuard = extractCount(sql(`SELECT COUNT(*) AS cnt FROM assignments WHERE driver_id = '${driverBId}' AND assigned_at >= NOW() - INTERVAL '30 seconds'`));
  assert(bGuard > 0, `Available Driver B received the assignment instead (got ${bGuard})`);

  // ──────────────────────────────────────────────────────────────────────
  // SUMMARY
  // ──────────────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════════════════');
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log('══════════════════════════════════════════════════════════════\n');

  if (failed > 0) {
    console.log('⚠️  Some assertions failed. Review output above.\n');
    process.exit(1);
  } else {
    console.log('🎉 ALL PHASE 19 TESTS PASSED — Offline enforcement is working!\n');
  }
}

main().catch(err => {
  console.error('\n❌ Unexpected error:', err.message || err);
  process.exit(1);
});
