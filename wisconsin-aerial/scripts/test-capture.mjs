// Self-checks for single-visit capture rules. Run: node scripts/test-capture.mjs
import { photoListIsComplete, guessFileRole } from "../src/lib/capture.js";
const ok = (c, m) => { if (!c) { console.log("FAIL", m); process.exitCode = 1; } else console.log("PASS", m); };

ok(!photoListIsComplete({ dataUrl: "data:x" }), "older flight with no photo list falls back to its cover image");
ok(!photoListIsComplete({ photos: [], media: [] }), "empty flight falls back to its cover image");
ok(photoListIsComplete({ photos: [], media: [{ type: "ortho", url: "data:x" }] }), "ortho-only capture has no photos on purpose");
ok(photoListIsComplete({ photos: [{ dataUrl: "data:x" }] }), "flight with photos uses them");

const dji = { make: "DJI", lat: 43.07, lon: -89.4, takenAt: "2026-12-01T10:00:00" };
ok(guessFileRole({ name: "DJI_0001.JPG", type: "image/jpeg", size: 12e6 }, dji) === "photo", "drone JPEG is a photo");
ok(guessFileRole({ name: "DJI_0002.JPG", type: "image/jpeg", size: 12e6 }, {}) === "photo", "JPEG without GPS is still a photo");
ok(guessFileRole({ name: "site_orthomosaic.jpg", type: "image/jpeg", size: 30e6 }, {}) === "ortho", "named ortho export is an ortho");
ok(guessFileRole({ name: "Smith lot.png", type: "image/png", size: 8e6 }, {}) === "ortho", "PNG export without camera data is an ortho");
ok(guessFileRole({ name: "export.jpg", type: "image/jpeg", size: 40e6 }, {}) === "ortho", "huge JPEG without camera data is an ortho");
ok(guessFileRole({ name: "DJI_PANO_0001.jpg", type: "image/jpeg", size: 20e6 }, dji) === "panorama", "named panorama is a panorama");
ok(guessFileRole({ name: "screenshot.png", type: "image/png", size: 1e6 }, { make: "DJI" }) === "photo", "PNG with drone make stays a photo");
