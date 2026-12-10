# AEGIS-ONE

Emergency supply and hazard-aware dispatch demo for Bengaluru.

## Run

```bash
npm ci
npm run dev
```

Open `http://localhost:5173/`.

## Validate

```bash
npm test
npm run lint
npm run build
```

## Google Maps

The app uses Google Maps JavaScript API when `VITE_GOOGLE_MAPS_API_KEY` is configured, and the backup map otherwise.

1. Enable the Google Maps JavaScript API and billing for a Google Cloud project.
2. Create a browser key restricted to the app's local and deployed HTTP referrers.
3. For local development, copy `.env.example` to `.env.local` and set `VITE_GOOGLE_MAPS_API_KEY`.
4. For GitHub Pages, add the same key as the repository Actions secret `VITE_GOOGLE_MAPS_API_KEY`.

The key is included in the browser bundle by design. Restrict it by referrer and API; do not use an unrestricted key.

## Build

```bash
npm run build
npm run preview
```

## GitHub Pages deployment

- Set the repository's Pages source to **GitHub Actions**.
- Push to `main` or run the `Deploy AEGIS-ONE to GitHub Pages` workflow manually.
- The workflow uses Node 22 and runs install, lint, tests, and build before deployment.
- The Vite base path switches to the repository subpath automatically in GitHub Actions.
- Google Maps is optional; without the `VITE_GOOGLE_MAPS_API_KEY` Actions secret, the Leaflet backup map is used.

## Vercel deployment

- Import the repository in Vercel with the Vite preset, build command `npm run build`, and output directory `dist`.
- Vite serves from `/` outside GitHub Actions, which is the correct base for Vercel.
- This app has no client-side URL router, so Vercel's default SPA rewrite is sufficient; a catch-all rewrite is not required.
- `VITE_GOOGLE_MAPS_API_KEY` is optional. If it is unset or invalid, the app falls back to the Leaflet map.

## Runtime limitations

This project currently uses demo data and browser-local storage. Offline updates are retained on the current device; no backend or remote synchronization is configured. Do not use it as a live emergency dispatch system without a secured backend, authentication, and operational validation.

## Features

- Google Maps JavaScript API map when configured, with a Leaflet backup map and tactical vector grid
- Live depots, fleet, routes, hazards, and SOS markers
- Road-collapse rerouting simulation
- Offline field queue persisted in `localStorage`
- AI-assisted SOS triage drawer and priority-ranked queue
- Restock controls, incident dispatch, audit stream, and toast alerts
