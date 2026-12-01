# MulderNav 0.72 · Your daily journey

The 0.72 web update adds My Day, editable/reorderable multi-stop routes and return trips, expenses with compressed receipt photos, period-aware trip totals, work-order audit history and company/team administration. It loads inside the existing Android 0.71 wrapper; no reinstall is needed.

The original six-second navy/cyan startup sequence and cinematic noise sweep, bass impact and tail are restored. Android includes a local copy of the same effect. Mute and replay remain available in Settings.

The Mobility screens include route stops, cloud places/preferences, trip details/exports, nearby places, parking timers, community reports, company work orders, opt-in fleet location sharing, package administration and the Vision camera lab. Payments, official live traffic/speed cameras and validated lane/distance assistance are not connected.

The Android 0.71 wrapper adds microphone permission requested when recording, the system file picker, local CSV/video export through Android's save picker, and native printing/PDF. Existing Android Auto source is retained; on-road/car-host behavior still requires device testing.

The existing MulderNav test application, with one responsive interface for the web app and Android wrapper. Account, routing, Vision Pro, voice, trips and business APIs remain in place.

Run `npm install`, then `npm start`. Local development: `npm run dev -- --port 4173`. Regression checks: `npm test`.

## Interface

- A large map with a destination panel on desktop and a compact panel with bottom navigation on mobile.
- Search, saved home/work addresses, favorites, recent destinations and vehicle profiles use the existing data and providers.
- Route previews show duration, distance, arrival time, alternatives, a save action and a start action.
- Navigation emphasizes the next maneuver, distance, arrival time and GPS speed. Maps fall back to 2D when WebGL is unavailable.
- Account, personalization, voice, Vision Pro, trips and business screens share the same visual language.

## Source layout

- `server.js`: API, database persistence and asset serving.
- `public/index.html`: application structure.
- `public/assets/navigation.js`: existing navigation, accounts and modules.
- `public/assets/signature.js` and `signature.css`: responsive shell and presentation.
- `public/assets/legacy.css`: retained styles for existing modules.
- `android/`: Android wrapper with Dutch native speech and persistent cookies.

`DATABASE_URL` enables account and business data persistence. `VALHALLA_URL` enables the limited professional routing test. The existing test service is https://muldernav-test.onrender.com.

## Verification and limitations

The 28 regression checks cover account boundaries, sequential work-order transitions, immutable delivery proofs, receipt ownership/amounts, role changes and offboarding, revoked invitations/access, trip deletion tombstones, route-leg arrival normalization, selected-period totals, asset serving and script syntax. Browser QA used an isolated in-memory team: completing and signing a work order, saving a EUR 12.34 parking expense, downloading/inspecting its CSV, editing stop order and calculating a real Utrecht–Amsterdam–Amersfoort route. End-to-end photo selection in the cloud browser was interrupted; native Android photo selection and PDF require device testing. No QA data is included in production.

This remains test navigation without live traffic. Tractor and waterways are not connected; professional profiles are limited tests. Vision Pro has an experimental manual sign scan; validated lane and distance warnings are not connected. The cloud browser has no WebGL; 3D rendering and real Android GPS, speech and background behavior require device testing.

## Daily administration

- My Day combines the current day’s trips, next assigned jobs, active parking timer and current month’s expense total.
- Route points can be reordered, removed, reversed or extended with a return to the start. Existing saved plans are edited in place or copied. Addresses support keyboard selection.
- Expense amounts are stored as integer cents. Receipts belong to their account and may be linked only to that account’s trips. Photo compression stays in the client before upload; receipt storage is bounded. CSV/PDF exports follow the selected period and filters.
- Work orders keep actor/time/status history, notes, cancellation reason and immutable signed proof. Only the assigned driver advances execution, and company access is checked on every operation. Legacy Android/web proof/status API routes forward to the same handlers.
- Owners can manage planner/driver roles and remove members once open jobs are resolved. Removal stops fleet sharing. New invitation codes are single-use, expire after seven days and can be revoked. Existing legacy invitations retain their original usage limit.
- Trip deletion creates server tombstones, preventing an old device from uploading the removed trip again. Local deletions queue until synchronization succeeds. Admin grants and unused activation codes can be revoked.
