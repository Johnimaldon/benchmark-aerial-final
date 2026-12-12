// Small rules about what a capture holds, shared by the app and the cloud sync code.
import { hasGps } from "./geo.js";

// True when a flight's photo list is the whole story, even when it's empty: a
// capture saved with only an orthomosaic has no loose photos on purpose, and its
// cover image (the ortho) must not be shown or stored as a photo. Older flights
// that have no photo list fall back to their single cover image.
export function photoListIsComplete(week) {
  return Array.isArray(week?.photos) && (week.photos.length > 0 || (week.media || []).length > 0);
}

// Best guess at what a dropped file is. JPEGs straight off the drone carry the
// camera make, GPS or a capture time; an orthomosaic exported from mapping software
// usually has none of those and is often a PNG or named for what it is. The guess
// can be changed on each file before processing.
export function guessFileRole(file, meta) {
  const name = String(file?.name || "").toLowerCase();
  if (/ortho|mosaic|stitch/.test(name)) return "ortho";
  if (/pano/.test(name)) return "panorama";
  const fromDrone = /dji/i.test(meta?.make || "") || hasGps(meta) || !!meta?.takenAt;
  if (!fromDrone && (file?.type === "image/png" || (file?.size || 0) > 25e6)) return "ortho";
  return "photo";
}
