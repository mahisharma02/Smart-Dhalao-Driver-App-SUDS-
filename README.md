# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Deployment and recovery

- Use Node.js 22, run `npm ci`, `npm test`, then `npm run build`.
- Vercel framework: Vite; output directory: `dist`. All app routes are rewritten to the SPA entry.
- The existing driver project uses the public Supabase anon key as its default client configuration. To override the project, set both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY`) in the Vercel project environment, then redeploy. Partial or privileged-key configuration is rejected. Never use a service-role key in a browser build.
- After deploying, refresh the app once to pick up the updated service worker. Authenticated Supabase responses are no longer stored in the PWA runtime cache.
- Administrative/testing scripts must receive `SUPABASE_SERVICE_ROLE_KEY` and/or `SUDS_TEST_PASSWORD` from a private environment. Rotate any previously exposed credentials; removing them from the current source does not remove them from Git history.
- SQL migration `src/database/phase21_release_rejected_driver.sql` is a separate backend repair for databases migrated through Phase 20. It releases reserved drivers after rejected/expired/cancelled work and prevents cron from expiring already-accepted assignments. Test against a staging database before applying it in Supabase. It is not executed automatically by Vercel.
- Verify with a test driver and test dhalao: sign in, change availability, trigger a fill level above the threshold, accept/reject/expire a request, mark arrival, upload photo proof, complete the collection, and retry queued work after restoring the network. Do not run root reset or recovery scripts against production data.


## Interactive recruiter demo

Visit https://smart-dhalao-driver-app-suds.vercel.app/demo and select **Enter demo driver session**. This sandbox deliberately uses synthetic data in browser memory, not a production Supabase user. Try the 80% threshold, accept or reject, change the selected demo driver, simulate arrival, attach sample proof and complete the collection. No real driver information or production assignments are accessed. The operational backend remains separate; the audited backend migration candidate is on the `fix/audit-hardened` branch pending production verification.
