# Baseline audit root causes — 18 Dec 2026
Baseline: main 1e840477c619e306dbeb7d9e4209b74f95fa6176; actual live schema metadata (not production data), PostgreSQL 17.12, synthetic fixtures, actual transaction execution. 38 cases: 10 pass, 28 fail.

1. Dispatch (DB03/05/08): create_assignment_for_dhalao re-enters an active chain; assignnextnearestdriver expires exhausted rejected records or moves a pending chain; queues are built even if no eligible drivers; default (0,0) treated as valid GPS.
2. Fill bounds (DB06/07): no range constraint.
3. Rejection, expiry, response (DB10–14/17): status transitions split across independent client calls; old trigger releases status but leaves availability_mode=busy; queue exhaustion overwrites rejected; cron references nonexistent automation_logs.dhalao_id and doesn't atomically update notification; set_driver_availability permits Busy override. 
4. Completion (DB18–22/SEC08): function trusts supplied identifiers and permits null/foreign proof or accepted status; notification_status_check excludes completed, rolling back entire collection; monthly counter not updated by active trigger.
5. GPS (DB23): upsert references nonexistent accuracy/updated_at and no unique driver_id constraint.
6. RLS (SEC02/04–07): permissive policies with true predicates override owner policies; assignment INSERT and fill updates are unrestricted authenticated writes. 
7. Legacy RPCs (SEC09/10): public EXECUTE on SECURITY DEFINER functions bypasses RLS; caller identity not checked.
8. Registration (SEC11): auth.users trigger auto-creates driver for any signup, bypassing approval gate. Recruitment UI is outside this repository; preserve approval RPC contract using verified officer authorization.
9. Storage (SEC12/13): public buckets and permissive SELECT/INSERT/DELETE policies expose documents and proofs to unintended users; private bucket requires signed URL display in driver/recruitment clients.
10. Frontend static findings: availability offline RPC called before mode save, stale optimistic status; history error not cleared; profile logout error ignored; useActiveAssignment and useRealtime don't reliably refetch on subscription reconnect; monthly display reads stale counter; Home pending assignment CTA is a no-op underneath global popup; proof upload network errors not queued when navigator reports online. 
11. Android: unsigned APK published as installable; native background GPS/notifications not wired to Capacitor plugins; permissions/configuration alone don't prove operation. 
12. CI only builds APK, no test gate; no device or production stress tests.

Expanded tests: a two-connection real PostgreSQL race reproduced duplicate active drivers in the baseline (intermittent as expected). The hardened candidate prevented duplicate driver assignments, but the first acceptance/cron collision test left a timed-out pending row because cron skipped a row locked by a rejected late response. Corrective change: late response atomically expires and reassigns under the same row lock before returning its error.
A repeat of CON01 showed one dhalao left pending-waiting despite two available drivers. PostgreSQL foreign-key queue inserts take KEY SHARE locks on all candidate drivers; FOR UPDATE SKIP LOCKED conflicts with those locks and can skip every driver. Use FOR NO KEY UPDATE SKIP LOCKED for reservation (non-key status changes), compatible with queue FK locks but exclusive with other reservations.

Browser reruns: first failures were caused by test account naming and missing navigation step (harness defects, not proof of product bugs). An actual UI label had no translation fallback, fixed in i18n/useLanguage. Performance heading is CSS uppercase; the original case-sensitive innerText assertion falsely failed. Case-insensitive assertion passed. Puppeteer request interception can bypass its offline emulation, so the offline test additionally aborts API requests during the offline interval.
