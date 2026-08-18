#!/usr/bin/env node
// ============================================================
// full_system_reset.cjs  v3 — Schema-Verified, Trigger-Safe
// Smart Dhalao Driver App — Production Database Reset
// ============================================================
// REAL SCHEMA (confirmed 2026-08-17):
//
// Tables: assignments, assignment_queues, automation_logs,
//         collection_proofs, dhalao_history, dhalaos,
//         driver_applications, driver_availability_logs,
//         driver_locations, driver_monthly_stats, drivers,
//         notifications
//
// assignment_queues statuses: pending | notified | skipped | completed | expired
// assignments statuses:       pending | accepted | arrived | completed | expired | rejected
// notifications statuses:     pending | accepted | expired | completed | rejected | reassigned
// drivers.status:             available | offline | assigned
// drivers.availability_mode:  available | offline | busy
//
// TRIGGERS (assignments table):
//   trg_restore_driver_on_completion: fires on status→'completed'
//     → sets driver status=available AND availability_mode=available
//   assignment_status_trigger: fires on completed/rejected/expired
//     → sets driver status=available (legacy, misses availability_mode)
//   auto_restore_driver_trigger: fires on completed/rejected/expired
//     → only updates if driver.status='busy' (legacy mismatch)
//   trg_block_offline_assignment: blocks offline driver assignments
//
// TRIGGERS (dhalaos table):
//   trg_auto_assign: fires when fill_level crosses upward through 80
//     → only fires when NEW.fill_level>=80 AND OLD.fill_level<80
//     → Setting fill_level=0 is ALWAYS SAFE
//
// SAFE EXECUTION ORDER:
//   1. notifications → expire pending
//   2. assignment_queues → expire pending/notified
//   3. assignments → expire active
//   4. drivers → reset ALL three fields
//   5. dhalaos → fill_level=0
// ============================================================

'use strict'
const { execSync } = require('child_process')

function runSql(label, sql) {
  process.stdout.write(`  ⏳ ${label}...`)
  try {
    const result = execSync(
      `npx supabase db query --linked "${sql.replace(/"/g, '\\"').replace(/\n/g, ' ')}"`,
      { encoding: 'utf8', cwd: __dirname, timeout: 60000 }
    )
    process.stdout.write(' ✅\n')
    return result
  } catch (err) {
    process.stdout.write(' ❌\n')
    console.error(`    ERROR: ${err.stderr || err.message}`)
    throw err
  }
}

function parseCount(output, field) {
  const match = output.match(new RegExp(`"${field}":\\s*"?(\\d+)"?`))
  return match ? parseInt(match[1], 10) : '?'
}

async function main() {
  console.log()
  console.log('╔══════════════════════════════════════════════════════╗')
  console.log('║   SMART DHALAO — FULL SYSTEM RESET  (v3, verified)   ║')
  console.log('╚══════════════════════════════════════════════════════╝')
  console.log()

  // ── STEP 1: Expire pending notifications ───────────────────
  // Must go first to prevent reassignment trigger cascade.
  console.log('STEP 1: Expire all pending notifications')
  runSql('notifications → expired',
    `UPDATE public.notifications SET status = 'expired', is_read = true WHERE status = 'pending';`
  )

  // ── STEP 2: Expire queue entries ───────────────────────────
  // Real statuses: pending | notified | skipped | completed | expired
  console.log('STEP 2: Expire all active assignment queue entries')
  runSql('assignment_queues → expired',
    `UPDATE public.assignment_queues SET status = 'expired' WHERE status IN ('pending', 'notified');`
  )

  // ── STEP 3: Expire active assignments ──────────────────────
  // Going to 'expired' does NOT trigger trg_restore_driver_on_completion
  // (that trigger only fires on status→'completed').
  console.log('STEP 3: Expire all active/pending assignments')
  runSql('assignments → expired',
    `UPDATE public.assignments SET status = 'expired', completed_at = NOW()
     WHERE status IN ('pending', 'accepted', 'arrived');`
  )

  // ── STEP 4: Reset all drivers ──────────────────────────────
  // CRITICAL: Reset ALL THREE fields:
  //   status            = 'available'   (operational)
  //   availability_mode = 'available'   (mode — must match for assignment engine)
  //   is_available      = true          (legacy boolean)
  //   current_assignment_id = NULL      (clear active assignment ref)
  console.log('STEP 4: Reset ALL drivers (status + availability_mode + is_available)')
  runSql('drivers → available (all fields)',
    `UPDATE public.drivers
     SET status = 'available',
         availability_mode = 'available',
         is_available = true,
         current_assignment_id = NULL;`
  )

  // ── STEP 5: Reset all dhalaos ──────────────────────────────
  // fill_level=0 NEVER triggers trg_auto_assign.
  // trg_auto_assign only fires when NEW.fill_level>=80 AND OLD.fill_level<80.
  console.log('STEP 5: Reset ALL dhalaos (fill_level=0, status=available)')
  runSql('dhalaos → fill_level=0',
    `UPDATE public.dhalaos
     SET fill_level = 0,
         status = 'available',
         last_emptied = NOW(),
         last_collected_at = NOW();`
  )

  // ── STEP 6: Log reset ──────────────────────────────────────
  console.log('STEP 6: Log the reset')
  runSql('automation_logs → insert',
    `INSERT INTO public.automation_logs (dhalao_name, status)
     VALUES ('SYSTEM', '[RESET v3] Full test reset completed at ' || NOW()::TEXT);`
  )

  // ── VERIFICATION ───────────────────────────────────────────
  console.log()
  console.log('╔══════════════════════════════════════════════════════╗')
  console.log('║                  VERIFICATION                        ║')
  console.log('╚══════════════════════════════════════════════════════╝')

  const summary = runSql('Summary',
    `SELECT
       (SELECT COUNT(*) FROM public.drivers)                                          AS total_drivers,
       (SELECT COUNT(*) FROM public.drivers WHERE status = 'available')               AS status_available,
       (SELECT COUNT(*) FROM public.drivers WHERE status != 'available')              AS status_not_avail,
       (SELECT COUNT(*) FROM public.drivers WHERE availability_mode = 'available')    AS mode_available,
       (SELECT COUNT(*) FROM public.drivers WHERE availability_mode != 'available')   AS mode_not_avail,
       (SELECT COUNT(*) FROM public.dhalaos)                                          AS total_dhalaos,
       (SELECT COUNT(*) FROM public.dhalaos WHERE fill_level = 0)                     AS dhalaos_empty,
       (SELECT COUNT(*) FROM public.dhalaos WHERE fill_level > 0)                     AS dhalaos_filled,
       (SELECT COUNT(*) FROM public.dhalaos WHERE status != 'available')              AS dhalaos_stuck,
       (SELECT COUNT(*) FROM public.assignments WHERE status IN ('pending','accepted','arrived')) AS active_assignments,
       (SELECT COUNT(*) FROM public.notifications WHERE status = 'pending')           AS pending_notifs,
       (SELECT COUNT(*) FROM public.assignment_queues WHERE status IN ('pending','notified')) AS active_queues;`
  )

  // Parse results
  const totalDrivers   = parseCount(summary, 'total_drivers')
  const statusAvail    = parseCount(summary, 'status_available')
  const statusNotAvail = parseCount(summary, 'status_not_avail')
  const modeAvail      = parseCount(summary, 'mode_available')
  const modeNotAvail   = parseCount(summary, 'mode_not_avail')
  const totalDhalaos   = parseCount(summary, 'total_dhalaos')
  const dhalaosEmpty   = parseCount(summary, 'dhalaos_empty')
  const dhalaosFilled  = parseCount(summary, 'dhalaos_filled')
  const dhalaosStuck   = parseCount(summary, 'dhalaos_stuck')
  const activeAssign   = parseCount(summary, 'active_assignments')
  const pendingNotifs  = parseCount(summary, 'pending_notifs')
  const activeQueues   = parseCount(summary, 'active_queues')

  const ok = (v) => (v === 0 || v === '?') ? '✅' : '❌'

  console.log()
  console.log('DRIVERS')
  console.log(`  ${ok(statusNotAvail)}  status=available          : ${statusAvail} / ${totalDrivers}`)
  console.log(`  ${ok(statusNotAvail)}  status≠available (stuck)  : ${statusNotAvail}`)
  console.log(`  ${ok(modeNotAvail)}  mode=available            : ${modeAvail} / ${totalDrivers}`)
  console.log(`  ${ok(modeNotAvail)}  mode≠available (stuck)    : ${modeNotAvail}`)
  console.log()
  console.log('DHALAOS')
  console.log(`  ${ok(dhalaosFilled)}  fill_level=0 (empty)      : ${dhalaosEmpty} / ${totalDhalaos}`)
  console.log(`  ${ok(dhalaosFilled)}  fill_level>0 (non-empty)  : ${dhalaosFilled}`)
  console.log(`  ${ok(dhalaosStuck)}  stuck (status≠available)  : ${dhalaosStuck}`)
  console.log()
  console.log('WORKFLOW STATE')
  console.log(`  ${ok(activeAssign)}  Active assignments        : ${activeAssign}`)
  console.log(`  ${ok(pendingNotifs)}  Pending notifications     : ${pendingNotifs}`)
  console.log(`  ${ok(activeQueues)}  Active queue entries      : ${activeQueues}`)

  const allPassed = statusNotAvail === 0 && modeNotAvail === 0 &&
    dhalaosFilled === 0 && dhalaosStuck === 0 &&
    activeAssign === 0 && pendingNotifs === 0 && activeQueues === 0

  console.log()
  console.log('╔══════════════════════════════════════════════════════╗')
  if (allPassed) {
    console.log('║  🎉  RESET COMPLETE — ALL CHECKS PASSED!              ║')
  } else {
    console.log('║  ⚠️   RESET DONE — SOME CHECKS FAILED (see above)     ║')
  }
  console.log('╚══════════════════════════════════════════════════════╝')
  console.log()
}

main().catch((err) => {
  console.error('\n❌ Reset failed:', err.message || err)
  process.exit(1)
})
