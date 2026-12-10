# AEGIS-ONE

Production-grade emergency supply and hazard-aware dispatch command center for Bengaluru.

## Run

```bash
npm install
npm run dev
```

Open the local Vite URL (normally `http://localhost:5173/`).

## Build

```bash
npm run build
npm run preview
```

## Features

- Leaflet dark-tile Bengaluru operations map with tactical vector grid
- Live depots, fleet, routes, hazards, and SOS markers
- Road-collapse rerouting simulation
- Offline field queue persisted in `localStorage`
- AI-assisted SOS triage drawer and priority-ranked queue
- Restock controls, incident dispatch, audit stream, and toast alerts
