#!/usr/bin/env node
// ============================================================
// full_system_reset.cjs  — v2 (trigger-safe)
// Complete System Reset for Testing
// Smart Dhalao Driver App — Production Supabase Database
// ============================================================
// SAFE VERSION: Does NOT use DISABLE TRIGGER USER because
// Supabase database roles do not have superuser privilege.
//
// Order of operations is carefully chosen so triggers do not
// fire undesired cascade effects during the reset.
// ============================================================

'use strict';

const { execSync } = require('child_process');

// ── Helpers ─────────────────────────────────────────────────

function runSql(label, sql) {
  process.stdout.write(`\n  ⏳ ${label}...`);
  try {
    const result = execSync(
      `npx supabase db query --linked "${sql.replace(/"/g, '\\"').replace(/\n/g, ' ')}"`,
      { encoding: 'utf8', cwd: __dirname }
    );
    console.log(`  ✅ done`);
    return result;
  } catch (err) {
    console.error(`\n  ❌ FAILED`);
    console.error(err.stderr || err.message);
    throw err;
  }
}

function parseCount(output, field) {
  const match = output.match(new RegExp(`"${field}":\\s*"?(\\d+)"?`));
  return match ? parseInt(match[1], 10) : '?';
}

// ── Main ─────────────────────────────────────────────────────

async function main() {
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║    SMART DHALAO — FULL SYSTEM RESET  (trigger-safe)  ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  // ── STEP 1: Expire pending notifications ───────────────
  // Must happen BEFORE resetting assignments to prevent
  // trg_reassign_on_reject from firing during reset.
  console.log('STEP 1: Expiring all pending notifications...');
  runSql('Expire pending notifications',
    `UPDATE notifications SET status = 'expired' WHERE status = 'pending';`
  );

  // ── STEP 2: Expire active queue entries ────────────────
  console.log('\nSTEP 2: Expiring all active assignment queue entries...');
  runSql('Expire queue entries',
    `UPDATE assignment_queues SET status = 'expired' WHERE status IN ('pending', 'notified');`
  );

  // ── STEP 3: Expire all active assignments ──────────────
  console.log('\nSTEP 3: Expiring all active/pending assignments...');
  runSql('Expire active assignments',
    `UPDATE assignments SET status = 'expired', completed_at = NOW()
     WHERE status IN ('pending', 'accepted', 'arrived');`
  );

  // ── STEP 4: Reset ALL drivers ──────────────────────────
  // Done BEFORE dhalaos so any waiting_for_driver dhalaos
  // would fire trg_driver_available — but we reset those in step 5.
  console.log('\nSTEP 4: Resetting ALL drivers to available...');
  runSql('Reset all drivers',
    `UPDATE drivers SET status = 'available', availability_mode = 'available';`
  );

  // ── STEP 5: Reset ALL dhalaos ──────────────────────────
  // fill_level=0 does NOT trigger trg_auto_assign because
  // it only fires when crossing FROM <80 TO >=80.
  // Resetting TO 0 is always safe.
  console.log('\nSTEP 5: Resetting ALL dhalaos (fill_level=0, status=available)...');
  runSql('Reset all dhalaos',
    `UPDATE dhalaos SET fill_level = 0, status = 'available', last_emptied = NOW();`
  );

  // ── STEP 6: Log the reset event ────────────────────────
  console.log('\nSTEP 6: Logging reset event...');
  runSql('Log reset',
    `INSERT INTO automation_logs (dhalao_name, status)
     VALUES ('SYSTEM', '[RESET] Full test reset completed at ' || NOW()::TEXT);`
  );

  // ── VERIFICATION ────────────────────────────────────────
  console.log('\n\n╔══════════════════════════════════════════════════════╗');
  console.log('║                  VERIFICATION                        ║');
  console.log('╚══════════════════════════════════════════════════════╝');

  const summary = runSql('Summary counts',
    `SELECT
      (SELECT COUNT(*) FROM drivers)                                                      AS total_drivers,
      (SELECT COUNT(*) FROM drivers WHERE status = 'available')                           AS available_drivers,
      (SELECT COUNT(*) FROM drivers WHERE status != 'available')                          AS non_available_drivers,
      (SELECT COUNT(*) FROM drivers WHERE availability_mode != 'available')               AS non_available_mode,
      (SELECT COUNT(*) FROM dhalaos)                                                      AS total_dhalaos,
      (SELECT COUNT(*) FROM dhalaos WHERE fill_level = 0)                                 AS empty_dhalaos,
      (SELECT COUNT(*) FROM dhalaos WHERE fill_level > 0)                                 AS non_empty_dhalaos,
      (SELECT COUNT(*) FROM dhalaos WHERE status != 'available')                          AS stuck_dhalaos,
      (SELECT COUNT(*) FROM assignments WHERE status IN ('pending','accepted','arrived'))  AS active_assignments,
      (SELECT COUNT(*) FROM notifications WHERE status = 'pending')                       AS pending_notifications,
      (SELECT COUNT(*) FROM assignment_queues WHERE status IN ('pending','notified'))      AS active_queue_entries;`
  );

  const driverRows = runSql('All driver statuses',
    `SELECT name, phone, status, availability_mode FROM drivers ORDER BY name;`
  );

  const dhalaoRows = runSql('All dhalao fill levels',
    `SELECT dhalao_name, fill_level, status, last_emptied FROM dhalaos ORDER BY dhalao_name;`
  );

  const stuckCheck = runSql('Stuck assignment check',
    `SELECT id, dhalao_id, driver_id, status FROM assignments
     WHERE status IN ('pending','accepted','arrived') ORDER BY assigned_at DESC;`
  );

  // ── Print report ─────────────────────────────────────────
  const totalDrivers       = parseCount(summary, 'total_drivers');
  const availableDrivers   = parseCount(summary, 'available_drivers');
  const nonAvailDrivers    = parseCount(summary, 'non_available_drivers');
  const nonAvailMode       = parseCount(summary, 'non_available_mode');
  const totalDhalaos       = parseCount(summary, 'total_dhalaos');
  const emptyDhalaos       = parseCount(summary, 'empty_dhalaos');
  const nonEmptyDhalaos    = parseCount(summary, 'non_empty_dhalaos');
  const stuckDhalaos       = parseCount(summary, 'stuck_dhalaos');
  const activeAssignments  = parseCount(summary, 'active_assignments');
  const pendingNotifs      = parseCount(summary, 'pending_notifications');
  const activeQueueEntries = parseCount(summary, 'active_queue_entries');

  const ok = (v) => v === 0 ? '✅' : '❌';

  console.log('\n\n╔══════════════════════════════════════════════════════╗');
  console.log('║               RESET VERIFICATION REPORT              ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  console.log('DRIVERS');
  console.log(`  ${ok(nonAvailDrivers)}  Available drivers       : ${availableDrivers} / ${totalDrivers}`);
  console.log(`  ${ok(nonAvailDrivers)}  Non-available (status)  : ${nonAvailDrivers}  (expected: 0)`);
  console.log(`  ${ok(nonAvailMode)}  Non-available (mode)    : ${nonAvailMode}  (expected: 0)\n`);

  console.log('DHALAOS');
  console.log(`  ${ok(nonEmptyDhalaos)}  Empty dhalaos (fill=0) : ${emptyDhalaos} / ${totalDhalaos}`);
  console.log(`  ${ok(nonEmptyDhalaos)}  Non-empty dhalaos      : ${nonEmptyDhalaos}  (expected: 0)`);
  console.log(`  ${ok(stuckDhalaos)}  Stuck dhalaos          : ${stuckDhalaos}  (expected: 0)\n`);

  console.log('WORKFLOW STATE');
  console.log(`  ${ok(activeAssignments)}  Active assignments     : ${activeAssignments}  (expected: 0)`);
  console.log(`  ${ok(pendingNotifs)}  Pending notifications  : ${pendingNotifs}  (expected: 0)`);
  console.log(`  ${ok(activeQueueEntries)}  Active queue entries   : ${activeQueueEntries}  (expected: 0)\n`);

  console.log('\nDETAIL — DRIVERS:');
  console.log(driverRows);

  console.log('\nDETAIL — DHALAOS:');
  console.log(dhalaoRows);

  const allPassed = nonAvailDrivers === 0 && nonAvailMode === 0 &&
    nonEmptyDhalaos === 0 && stuckDhalaos === 0 &&
    activeAssignments === 0 && pendingNotifs === 0 && activeQueueEntries === 0;

  console.log('\n╔══════════════════════════════════════════════════════╗');
  if (allPassed) {
    console.log('║  🎉  RESET COMPLETE — ALL CHECKS PASSED!              ║');
  } else {
    console.log('║  ⚠️   RESET DONE — SOME CHECKS FAILED (see above)     ║');
  }
  console.log('╚══════════════════════════════════════════════════════╝\n');
}

main().catch((err) => {
  console.error('\n❌ Unexpected error:', err.message || err);
  process.exit(1);
});
