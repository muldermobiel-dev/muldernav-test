# MulderNav 0.80 · Independent PHP/MySQL hosting and Android domain migration

`hosting/` is the independent PHP 8.2+/MySQL installation for **https://nav.eetbijmulders.nl**. It contains account/session handling, compatible scrypt password imports, account-scoped vehicles/trips/receipts/plans, work orders, teams, tracking consent, access grants, nearby searches, NDW traffic and validated routing. Data mutations use InnoDB transactions and a row lock; failures roll back. PHP requests use an explicit front controller so Apache rewrites are optional. Configuration and caches live outside the document root. Setup requires a private installation key and creates/imports the administrator only into an empty installation.

The existing Node service remains the test environment. Its owner-only migration download requires the real administrator password and exports accounts and application data without active sessions, recovery secrets or live shared positions. The PHP installer imports that download before setup. See [installation instructions](hosting/INSTALLATIE.md).

Android 0.80 uses a shared server selector for the phone and Android Auto. At process start it checks the exact HTTPS PHP health endpoint, expected origin and completed database installation. It then uses the new origin for web bridges, cookies and native requests. Until installation is ready it uses the previous test service for that session; after the first successful switch it never falls back to the old server. Starting a cached route from another server requires recalculation. No server change happens mid-session. New-origin cookies and browser storage are separate; imported accounts sign in once on the new domain.

Build the website into an empty directory with `node scripts/prepare-hosting.js /absolute/destination`. That assembly step is for preparing the package; the deployed site runs with PHP/MySQL only. Public assets and native signing keys are kept separate. CI runs PHP 8.2 checks against MySQL 8.4 as well as native debug/release tests. Physical phone/Android Auto behavior and the owner's actual hosting configuration still require verification after installation.

# MulderNav 0.79 · Vehicle routing restrictions and usable alternatives

Route requests now resolve the explicitly selected saved vehicle before legacy profile data. All planning, saved journeys, traffic rerouting and car snapshots share those settings. The vehicle editor uses a positive “Veerponten toestaan” control: off stores a ferry exclusion, and old profile editors open this same form. Previews display the actual vehicle, weight, height and ferry rule.

The routing service requests hard ferry/toll/highway exclusions in addition to costing penalties, and checks returned trip, leg and maneuver flags. Known RWS restrictions add a narrow geometric exclusion across the Merwedebrug for trucks and touring coaches from 18 July 2026 in both directions. Its center comes from the official RWS map, not a guessed coordinate. Cars and vans do not inherit this category ban. Sources: https://www.rijkswaterstaat.nl/wegen/wegenoverzicht/a27/merwedebrug and its linked ArcGIS map. This overlay was checked 4 December 2026 and needs maintenance when the ban changes; it is not a complete national restriction database.

If a host ignores exclusions, the response is rejected. Ferry sections can be excluded for a bounded recovery request. Alternative probes avoid short sections of long roads, retain all mandatory stops/dimensions/exclusions, and deduplicate matching geometry. Real-provider QA from the public village center of Poederoijen to Valeriaan, IJsselstein, using a sample 40 t / 4 m truck with ferries excluded returned A2 (48.4 km) and A2–A15–A27 (72.3 km). Neither crossed the Merwedebrug or reported a ferry. These are sample-profile results, not a promise of current travel times or validated legality on every road.

Web navigation and Android Auto 0.79 require a recent route check for the current vehicle before starting a cached preview. Native stale-route recalculation retains pending stops. Web checks cover bridge crossings in both directions, maneuver/leg ferry flags, profile restoration, unchanged restrictions during recovery/alternatives, and stale preview rejection. Native tests cover cached preview eligibility. Road data coverage, actual GPS movement and a real Android Auto host still require device verification.

The 0.77 display controller moves the vehicle and camera together on a single animation frame between GPS fixes. It follows the measured route through bends, turns bearing across north using the short arc and retargets from the current display position. Guidance, speed, route reviews and trip recording continue to use original GPS fixes. Missing GPS never causes indefinite prediction. Long gaps and major relocations reset the display; leaving navigation or hiding the page cancels animation. The route renderer also reads the current display pose, so route refreshes cannot jump the marker ahead of the camera. Leaflet movement no longer rebuilds traffic overlays every animation frame.

Android 0.77 adds actual Android Auto connection and install-source diagnostics. Car App API 1–6 hosts receive a compatible list before navigation; API 7+ keeps the combined map/list preview. The build supplies an APK and AAB for Google Play Internal App Sharing. **Sideloading this Car App Library navigation app is insufficient for a real car:** use a trusted installation source such as Google Play Internal App Sharing or an internal test track. The Android Auto unknown-sources option does not apply to Car App Library apps. See [official vehicle testing requirements](https://developer.android.com/training/cars/testing#test-in-real-vehicles) and [Internal App Sharing](https://support.google.com/googleplay/android-developer/answer/9844679). No working physical car session is claimed.

The six new motion regressions cover 1 Hz interpolation, road corners, heading wrap, mid-frame retargeting, distant roads, stale fixes and lifecycle cancellation. Android tests check merged service discovery and build the actual preview/navigation templates for old and current hosts. The physical Android GPS/GPU and the real Android Auto host still require testing.

The 0.76 web update keeps complete routes visible while choosing. Route details use a compact bottom sheet in portrait and a sidebar in landscape/desktop. All provider alternatives are drawn together in consistent colors, with selectable time labels, start/destination markers, major road references, time differences and reported congestion already included in each total. Tapping a route line, its map label or its card selects the same route; a selected card outside the horizontal viewport scrolls into view. Map bounds include every alternative and use the actual measured sheet/header. Comparison uses a north-up, flat view in MapLibre as well as Leaflet; starting navigation restores the regular guidance route. The overview button refits after manual map movement.

Search has a fixed input above its results, including with reduced viewport height. Returning results no longer clear search mode. Routing has one loading surface with cancellation; a generation guard also invalidates calculations still resolving addresses, waiting or downloading. Official queue markers outside the candidate routes are omitted during comparison, while relevant queues, other incidents and community reports remain. Startup visuals and sound are unchanged.

The 0.75 web update groups map actions so the road-report button cannot cover location controls or the journey panel. Phone controls sit above the active panel. Short portrait and landscape layouts reserve separate space for the masthead, GPS/traffic labels, content and bottom navigation. Route details scroll independently while start and close actions remain visible, including at 320 × 640 and 844 × 390.

Workspace headers, form actions, stats, cards, file inputs and long labels fit narrow screens. Notices occupy their own footer instead of covering form buttons. Generic dialogs have a persistent title/close bar and respect the visible viewport; navigation HUD, lane guidance, traffic status and cockpit controls reserve space based on their rendered heights. Administration is also reachable through the mobile module overview for existing admins. Startup graphics and sound are unchanged.

The 0.74 update reviews the remaining route every minute while navigation is visible and GPS is recent and accurate. It adds forward-looking NDW delay to the remaining ETA. When a returned alternative saves at least 120 seconds and 8% of the current remaining time, it can replace the route without resetting the trip. Stops and mandatory vehicle preferences are retained. Automatic changes pause near an upcoming turn, after moving too far during a request, for three minutes after a switch, and when native car-host navigation owns the trip. Stopping or hiding the app invalidates pending responses. No background-GPS support is claimed.

Traffic routing can be switched off under Traffic & rerouting. The setting is account-scoped, and pending profile changes are marked locally before cloud synchronization. Vehicle and traffic tiles are now searchable from the module overview on narrow screens. Only queue delays actually reported by NDW are used; traffic coverage and alternatives remain limited by the connected public sources.

The 0.73 web repair makes map panels mutually exclusive and dismissible, keeps route actions reachable on phones/tablets, and prevents dismissed route requests from reopening a panel. Expense forms have bottom actions, Dutch decimal input, local draft recovery, idempotent retry IDs and the saved expense's month selected in the overview. Nearby POIs use a category-filtered Photon reverse search with Overpass failover and a labelled stale cache.

Named vehicles synchronize separately with dimensions and mandatory per-vehicle ferry/toll/motorway preferences. Saved routes and recalculations inherit those preferences; provider responses that violate them are rejected. A quick road-report button is available during navigation, and community reports refresh on other maps every 15 seconds. The public NDW situation feed supplies real Dutch queue/incident geometry with source time and stale indicators; reported queue delays are estimated into route alternatives and ETA. The feed is not a complete traffic-speed network.

The web changes also load inside the existing Android 0.71 wrapper. Android Auto diagnostics and host compatibility changes require Android 0.77.
The original six-second navy/cyan startup sequence and cinematic noise sweep, bass impact and tail are restored. Android includes a local copy of the same effect. Mute and replay remain available in Settings.

The Mobility screens include route stops, cloud places/preferences, trip details/exports, nearby places, parking timers, community reports, company work orders, opt-in fleet location sharing, package administration and the Vision camera lab. Payments, an official speed-camera feed and validated lane/distance assistance are not connected.

The Android 0.71 wrapper adds microphone permission requested when recording, the system file picker, local CSV/video export through Android's save picker, and native printing/PDF. Existing Android Auto source is retained; on-road/car-host behavior still requires device testing.

The existing MulderNav test application, with one responsive interface for the web app and Android wrapper. Account, routing, Vision Pro, voice, trips and business APIs remain in place.

Run `npm ci`, then `npm start`. Local development: `npm run dev -- --port 4173`. Regression checks: `npm test`.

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
- `public/assets/ui-polish.js` and `ui-polish.css`: layout measurement, contained dialogs and responsive UI refinements.
- `public/assets/route-overview.js`, `route-choice.js` and `route-choice.css`: comparison metadata, engine-neutral framing, map alternatives and the compact selection/search surfaces.
- `android/`: Android wrapper with Dutch native speech and persistent cookies.

`DATABASE_URL` enables account and business data persistence. `VALHALLA_URL` enables routing with vehicle dimensions and avoid preferences. `OVERPASS_URL` optionally selects an additional nearby POI provider. The default POI providers are public services, with no availability guarantee; larger production use requires a dedicated provider. NDW traffic comes from https://opendata.ndw.nu/actueel_beeld.xml.gz (DATEX II, situation messages). The existing test service is https://muldernav-test.onrender.com.

## Verification and limitations

The 57 regression checks cover account boundaries, work-order transitions/proofs, receipt ownership/amounts/idempotency and rollback, vehicle profile synchronization, role changes, trip deletion tombstones, provider failover/cache, assets/script syntax, NDW validity/parsing, directional queue matching, vehicle costing, rejection of routes violating avoid preferences, remaining-route projection, stale or mixed-publication traffic, alternative thresholds, cache delay updates and late response cancellation.

Browser QA uses an isolated in-memory team and simulated GPS at a public Utrecht test point. It verified Dutch decimal and prior-month expense saves, retained input on a simulated server failure, receipt photo selection/compression/save/readback, responsive route start/close controls at 390 × 844 and 880 × 1024, community reports appearing in a second client, actual nearby parking/fuel results and real multi-stop routes. The 0.74 traffic browser test uses controlled routes, GPS and congestion: the 20-minute route switches to a 7-minute alternative while preserving navigation; with automatic changes disabled the original route remains with a 10-minute reported delay. No test accounts, fake GPS or QA data are shipped.

The 0.76 route UI checks used 390 × 844, 320 × 640, 844 × 390, desktop 1363 × 936, a real provider route at 880 × 900 and search at 390 × 500. Controlled alternatives verified full-geometry framing, distinct labels, selection from a line/label/card, third-card scrolling, a single loader, cancellation, provider-error recovery and comparison cleanup on navigation start. The public Utrecht–Amsterdam provider route also displayed its real road references and NDW delay. The browser has no WebGL: the MapLibre adapter uses the existing pinned 4.7.1 API, but native 3D rendering and a physical Android keyboard still require device verification.

The 0.75 UI audit checked the module screens at phone widths 320 and 390, portrait tablet width 880, desktop 1363 × 936 and landscape 844 × 390, plus the account dialog at reduced height 390 × 500. DOM geometry checks and visual inspection covered map-panel overlap, horizontal overflow, reachable route start/close actions, scrolled expense and vehicle forms, work-order details, settings notices, account registration and Voice Studio. These are browser layout checks using simulated GPS, not physical-device or driving validation.

Tractor and waterways are not connected; professional dimensions remain limited by the routing provider's map coverage. Vision Pro has an experimental manual sign scan; validated lane and distance warnings are not connected. The cloud browser has no WebGL. Real Android GPS, 3D, speech, camera/file picking, native PDF and background behavior require device testing.
## Daily administration

- My Day combines the current day’s trips, next assigned jobs, active parking timer and current month’s expense total.
- Route points can be reordered, removed, reversed or extended with a return to the start. Existing saved plans are edited in place or copied. Addresses support keyboard selection.
- Expense amounts are stored as integer cents. Receipts belong to their account and may be linked only to that account’s trips. Photo compression stays in the client before upload; receipt storage is bounded. CSV/PDF exports follow the selected period and filters.
- Work orders keep actor/time/status history, notes, cancellation reason and immutable signed proof. Only the assigned driver advances execution, and company access is checked on every operation. Legacy Android/web proof/status API routes forward to the same handlers.
- Owners can manage planner/driver roles and remove members once open jobs are resolved. Removal stops fleet sharing. New invitation codes are single-use, expire after seven days and can be revoked. Existing legacy invitations retain their original usage limit.
- Trip deletion creates server tombstones, preventing an old device from uploading the removed trip again. Local deletions queue until synchronization succeeds. Admin grants and unused activation codes can be revoked.
