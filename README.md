# Smart Dhalao Management and Driver Application (SUDS)

A GPS-enabled waste collection driver application developed during my internship at the **Centre for Rural Development and Technology (CRDT), IIT Delhi**, in collaboration with the **Municipal Corporation of Delhi (MCD)**.

The project explores how sensor-based fill monitoring, location-aware vehicle dispatch and digital collection records can improve municipal waste collection.

[Production driver portal](https://smart-dhalao-driver-app-suds.vercel.app/) · [Repository](https://github.com/mahisharma02/Smart-Dhalao-Driver-App-SUDS-) · [Project status](#verification-and-release-status)

## Explore the application

The driver portal requires an existing, approved driver account. **No production account credentials are published.** For reviewers and recruiters, this app includes a standalone interactive [demo at /demo](https://smart-dhalao-driver-app-suds.vercel.app/demo). It is separate from the real-driver portal; the audited operational backend candidate is not promoted to production.

| Access | Instructions |
|---|---|
| Local demo (recommended for reviewers) | Start the app, visit [http://localhost:5173/demo](http://localhost:5173/demo), select **Enter demo driver session** or use the two sample sign-ins below. |
| Production driver portal | Sign in at the live URL with an approved driver account issued by the administrator. Contact the project owner for access. |
| Hosted review environment | Vercel preview deployments may require Vercel sign-in. The public production URL provides the separate demo path after deployment. |

Public demo-only credentials (use **/demo**, not /login):

| Persona | Email | Sample password |
|---|---|---|
| Demo driver 1 | demo.driver1@example.test | Demo1234! |
| Demo driver 2 | demo.driver2@example.test | Demo1234! |

The credentials only select synthetic personas in the browser and do not represent Supabase accounts.

The demo uses **synthetic data held only in browser memory**. It demonstrates the workflow without querying the live database or requesting real location, uploading personal photos, or dispatching real drivers. The production system has its own authentication, storage and backend.

## Screenshots

The following are actual browser screenshots captured from the candidate branch. Screens other than driver login show the isolated demo, not a live municipal collection.

<table>
<tr><th>Driver login</th><th>Driver dashboard (demo)</th><th>Assignment request (demo)</th></tr>
<tr>
<td><img src="docs/screenshots/driver-login.png" width="220" alt="Driver login page"></td>
<td><img src="docs/screenshots/demo-dashboard.png" width="220" alt="Demo availability and sensor dashboard"></td>
<td><img src="docs/screenshots/demo-assignment.png" width="220" alt="Demo nearest-driver assignment"></td>
</tr>
<tr><th>Collection proof (demo)</th><th>Trip history (demo)</th><th> </th></tr>
<tr>
<td><img src="docs/screenshots/demo-collection.png" width="220" alt="Demo arrival and sample proof confirmation"></td>
<td><img src="docs/screenshots/demo-trip-history.png" width="220" alt="Demo completed collection history"></td>
<td></td>
</tr>
</table>

## Key capabilities

- Driver login, approved-profile access and availability management: Available, Offline and automatically Busy.
- Fill-level threshold monitoring at 80%, nearest eligible driver allocation using Haversine distance and duplicate-assignment safeguards.
- Collection notifications, acceptance, rejection and automatic reassignment on expiry.
- Navigation and location-based arrival, photographic proof, collection completion and dhalao fill-level reset.
- Trip history, monthly completed-task count and driver performance records.
- Mobile-first React UI, offline queue/reconnect handling, Supabase database subscriptions and Android packaging via Capacitor.

## System workflow

```mermaid
flowchart TD
    A[Sensor or simulator reports fill level] --> B{Fill level at least 80%?}
    B -- No --> A
    B -- Yes --> C[Select nearest eligible available driver]
    C --> D[Generate assignment notification]
    D --> E{Driver response}
    E -- Reject or expire --> F[Find next eligible driver]
    F --> D
    E -- Accept --> G[Driver Busy]
    G --> H[Navigation and arrival]
    H --> I[Required collection proof]
    I --> J[Complete collection transaction]
    J --> K[Reset fill to zero, record trip, restore availability]
```

The workflow represents the intended operational design and the audited local candidate. Live service and device verification remain a release gate.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React, JavaScript, Vite, Tailwind CSS |
| Backend | Supabase, PostgreSQL, SQL functions and triggers |
| Authentication | Supabase Auth and row-level security |
| Storage | Supabase Storage for collection proof |
| Notifications | Supabase Realtime and refresh/polling recovery |
| GPS and maps | Haversine distance, browser/Capacitor geolocation, Leaflet |
| Mobile | Capacitor Android, native Gradle project |
| Hosting and CI | Vercel, GitHub Actions |
| Testing | Node test runner, PostgreSQL integration tests, Chromium/Puppeteer |

## Getting started

### Prerequisites

- Node.js 22 and npm
- Git
- Android Studio, Android SDK and JDK 21 only for Android builds
- An isolated Supabase project for real backend development or testing

### Run locally

```bash
git clone https://github.com/mahisharma02/Smart-Dhalao-Driver-App-SUDS-.git
cd Smart-Dhalao-Driver-App-SUDS-
git checkout fix/audit-hardened
npm ci
npm run dev
```

Open **http://localhost:5173/demo** for the isolated demo. Click **Enter demo driver session**, then **Simulate 80% fill**. Accept the request and simulate arrival, attach sample proof and complete the collection. Alternatively, reject or expire it and switch to the next driver. Use Trip history to view completed demo tasks.

### Login with a real test driver

For real integration, an administrator must create and approve a driver account in your own isolated Supabase environment. Then visit `/login` and enter that account's email and password. Never share production user credentials or commit passwords.

Copy the environment template:

```bash
cp .env.example .env.local
```

Set only these browser-safe values for the isolated project:

```dotenv
VITE_SUPABASE_URL=https://YOUR_TEST_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_PUBLISHABLE_KEY
```

Alternatively use `VITE_SUPABASE_ANON_KEY` in place of the publishable key. Leave no production credentials in the repository. The existing public client configuration is a compatibility fallback; use an isolated project for actual developer tests. **Never put a service-role or secret key in a VITE variable.**

## Project structure

```text
.github/workflows/      Android CI build, tests and signing gate
android/                Capacitor Android project and resources
docs/screenshots/       Actual local browser screenshots
public/                 PWA icons and public assets
src/
  components/           Shared UI and route protection
  database/             Historical migrations and audited candidate SQL
  hooks/                Auth, GPS, assignment and notification state
  pages/                Driver portal screens and isolated demo
  services/             Database, storage and offline workflow
  supabase/             Browser client and public-config validation
  utils/                Validation, formatting and demo workflow
supabase/migrations/    Existing Supabase migration history
tests/                  Unit, isolated database and browser integration tests
```

## Testing

Run the following on a development machine (Linux/WSL recommended for the integration scripts):

```bash
npm test                 # Unit regression and demo reducer tests
npm run test:db          # Isolated real PostgreSQL integration tests
npm run test:browser     # Chromium + local PostgreSQL transport adapter
npm run build            # Production-mode Vite bundle
```

The demo has a separate browser test. With the build served locally on port 4192, run:

```bash
npm run preview -- --host 127.0.0.1 --port 4192
# In a second terminal:
node tests/demo-browser.mjs
```

Puppeteer needs Chromium; set `CHROMIUM_PATH` when using a system installation. Tests use synthetic fixtures and do not run against production. The database suite exercises actual local PostgreSQL, while the browser suite simulates Supabase HTTP transport and uses the isolated database. Native Supabase Auth, Storage and Realtime remain separate live-service verification requirements.

## Database migrations and deployment

Historical SQL remains under `src/database/` and `supabase/migrations/`. The audited migrations `phase22_workflow_integrity.sql` and `phase23_audit_integrity_security.sql` require an isolated Supabase staging run and coordinated role/Storage changes before production rollout. Phase 23 requires verified officer and sensor identities with trusted metadata. Do not blindly run historical SQL or migrations against production; existing data and integration compatibility must be reviewed.

### Web (Vercel)

- Framework preset: Vite; build command: `npm run build`; output: `dist`.
- Configure the URL/public key pair in the Vercel environment.
- SPA rewrites are defined in `vercel.json`.
- Vercel deploys the frontend only; it does not automatically execute database migrations.
- Review a staging deployment before promoting the candidate.

### Android

```bash
npm run cap:build
npm run cap:open
```

Or build a local debug APK:

```bash
cd android
./gradlew assembleDebug
```

On Windows use `gradlew.bat assembleDebug`. CI can upload a debug artifact without release signing credentials; it signs and verifies a release only when the required signing secrets are configured. A physical device or emulator is required to validate native GPS, camera, offline behavior and notifications.

## Verification and release status

The audited candidate branch passed 50 isolated PostgreSQL cases (five repeated runs), 16 Chromium integration cases and 9 original unit regression tests. Six additional demo reducer tests and a browser demo scenario passed separately. A production-mode web build succeeded.

The production database migrations and audited operational backend release have **not** been applied. The demo-only route is independent. Real Supabase Auth/Storage/Realtime, external sensor/officer integration and Android APK behavior require final verification. Do not describe this candidate as a fully production-certified system.

## Security and privacy

- Never publish real driver accounts, service-role keys, municipal records or personal collection photos.
- Keep secrets in private environment variables or repository secrets; rotate any previously exposed credentials. Removing files from a Git tree does not erase prior commits.
- Use a separate test environment and synthetic data. Do not disrupt operational dispatch.
- See [SECURITY.md](SECURITY.md) for reporting and deployment precautions.

## Acknowledgements

Developed by **Mahi Sharma** during an internship at **CRDT, IIT Delhi**, in collaboration with MCD, under the supervision of Vivek Kumar Sir and guidance of mentor Himanshu Arora.

The repository represents internship project work and a functional prototype, not an official production certification by IIT Delhi or MCD.
