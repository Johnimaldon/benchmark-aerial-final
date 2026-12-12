# Wisconsin Aerial

A Vite + React + Tailwind app for the Wisconsin Aerial site progress dashboard, client portal, and comparison tools.

## Run it locally

```bash
npm install
npm run dev
```

Then open the local URL Vite prints (usually `http://localhost:5173`).

## Build for production

```bash
npm run build
```

This outputs a static site to `dist/`. Preview the production build with:

```bash
npm run preview
```

## Deploy

The `dist/` folder is plain static HTML/JS/CSS, so it can be deployed to:

- **Vercel / Netlify** — connect the GitHub repo and they'll auto-detect Vite (`npm run build`, output directory `dist`).
- **GitHub Pages** — run `npm run build`, then publish the contents of `dist/` to a `gh-pages` branch (e.g. using the `gh-pages` npm package or a GitHub Actions workflow).
- Any static host — just upload the `dist/` folder.

## Project structure

```
wisconsin-aerial/
├── index.html            # Vite entry HTML
├── package.json
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
└── src/
    ├── main.jsx           # React root render
    ├── index.css          # Tailwind directives
    └── App.jsx            # Main application component
```

## Project types

- **Single visit:** one capture for a one-time client. Drop the flight's photos (and any
  orthomosaic or panorama exported as JPG or PNG) into the Receiving engine and start the
  project right there; no map pin or GPS needed. The client gets a site page with the
  orthomosaic or best photo up top, every image full screen with zoom and download, your
  notes, and a "Site capture report" PDF. If the client comes back for regular flights,
  change the project type to Construction and the capture becomes the first flight.
- **Construction:** repeat flights, lined up and compared week over week.
- **Real estate:** aerial listing photos and a draft MLS description.

## How photo processing works

Everything runs in the browser; there's no processing server. GPS is optional
throughout: it's used when photos carry it and skipped when they don't.

- **Project matching:** the receiving engine reads the GPS position, capture time,
  height above takeoff and gimbal heading that the DJI Air 3S writes into each JPEG
  (`src/lib/exif.js`). The batch is matched to the project whose map pin is closest,
  if it's within the project's radius (`src/lib/geo.js`). No GPS or no nearby pin
  means you pick the project yourself, or start a new one in the same screen.
- **File roles:** each dropped file is marked Photo, Orthomosaic or Panorama, guessed
  from its name and camera data (`src/lib/capture.js`) and changeable before processing.
  A capture can be a single orthomosaic with no loose photos.
- **Web-size copies:** each photo is kept as a 2048 px JPEG (about 0.5 MB instead of
  the 10 to 20 MB original). Orthomosaics and panoramas attached to a flight are kept
  at up to 4096 px.
- **Alignment:** each new photo is paired with the photo taken from the same spot on
  the previous flight (GPS and heading), then lined up on matching features: Harris
  corners, rotation-aware binary descriptors, and a RANSAC homography
  (`src/lib/align.js`). If the two can't be lined up reliably, the app says so and
  gives no change figure.
- **Change detection:** after alignment, exposure is matched and the share of the
  shared ground that looks different is measured (`src/lib/change.js`). Shadows,
  vehicles and lighting can count as change; it is not a survey measurement.
- **Orthomosaics:** the app does not stitch photos into an orthomosaic. Export one
  from your mapping software as JPG or PNG and attach it to the flight; the Ortho
  tab then lines up and compares two flights' orthomosaics the same way. Browsers
  can't display GeoTIFF, so GeoTIFF isn't accepted yet.

Self-checks for this code run in plain Node, with no install:

```bash
node scripts/test-processing.mjs
node scripts/test-capture.mjs
```

## Using the portal without cloud sync

Until cloud sync is set up (see `supabase/README.md`), everything is free and
stays in the browser you use:

- Projects are saved in that browser's own storage (IndexedDB), which holds
  far more than the old 5 MB limit. The portal asks the browser to keep it.
- **Export project file** on a project saves it, with every photo, as one
  `.waproject.json` file. **Import project file** in Admin controls loads it on
  another device. Importing a project you already have offers to replace it.
- To share with a client, send them the project file. They open the portal,
  choose **I have a project file**, and see the same read-only view a code
  would give them. The file is only read in their browser tab; nothing uploads.
- Access codes only work in the browser where the project was made, and the
  portal says so wherever a code is shown.
