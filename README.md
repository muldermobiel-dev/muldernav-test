# MulderNav 0.71 · Cinematic Mobility

The original six-second navy/cyan startup sequence and cinematic noise sweep, bass impact and tail are restored. Android includes a local copy of the same effect. Mute and replay remain available in Settings.

The Mobility screens include route stops, cloud places/preferences, trip details/exports, nearby places, parking timers, community reports, company work orders, opt-in fleet location sharing, package administration and the Vision camera lab. Payments, official live traffic/speed cameras and validated lane/distance assistance are not connected.

The Android update adds microphone permission requested when recording, the system file picker, local CSV/video export through Android's save picker, and native printing/PDF. Existing Android Auto source is retained; on-road/car-host behavior still requires device testing.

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

Regression checks cover asset serving, authentication boundaries, route input validation and script syntax. Browser testing verified a real Utrecht Centraal–Amsterdam Centraal route and switching vehicle profiles.

This remains test navigation without live traffic. Tractor and waterways are not connected; professional profiles are limited tests. Vision Pro is experimental without active sign, lane or distance detection. The cloud browser has no WebGL; 3D rendering and real Android GPS, speech and background behavior require device testing.
