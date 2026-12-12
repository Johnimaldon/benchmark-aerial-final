// Self-checks for the image-processing code. Runs in plain Node with no install:
//   node scripts/test-processing.mjs
// Builds synthetic "site" images, moves/rotates/rescales one by a known amount,
// changes a known patch, and checks that alignment recovers the movement and change
// detection finds the patch. Also checks EXIF/XMP GPS parsing and GPS matching.
import { alignImages, applyH, warpRGBA, invertH, makeGray } from "../src/lib/align.js";
import { detectChange } from "../src/lib/change.js";
import { readJpegMeta } from "../src/lib/exif.js";
import { distanceM, matchSiteByGps, pairByGps } from "../src/lib/geo.js";

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
  if (!ok) failures++;
};

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A busy aerial-ish scene: ground texture, "buildings", "roads", "stockpiles".
function makeScene(w, h, seed) {
  const r = rng(seed);
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const n = 110 + r() * 30;
    rgba[i * 4] = n; rgba[i * 4 + 1] = n * 0.95; rgba[i * 4 + 2] = n * 0.85; rgba[i * 4 + 3] = 255;
  }
  const rect = (x0, y0, rw, rh, c) => {
    for (let y = Math.max(0, y0); y < Math.min(h, y0 + rh); y++) for (let x = Math.max(0, x0); x < Math.min(w, x0 + rw); x++) {
      const i = (y * w + x) * 4; rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2];
    }
  };
  for (let k = 0; k < 140; k++) {
    const rw = 8 + r() * 60, rh = 8 + r() * 60;
    rect(Math.floor(r() * w), Math.floor(r() * h), Math.floor(rw), Math.floor(rh), [r() * 255, r() * 255, r() * 255]);
  }
  for (let k = 0; k < 6; k++) rect(0, Math.floor(r() * h), w, 6, [60, 60, 60]);
  return rgba;
}

function grayOf(rgba, w, h) {
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  return makeGray(w, h, g);
}

// --- Alignment + change detection -------------------------------------------
{
  const W = 800, H = 600;
  const base = makeScene(W, H, 42);

  // "Last week": the scene. "This week": the camera moved/rotated/zoomed slightly,
  // the light changed, a new 100x80 patch appeared, plus noise.
  const ang = (6 * Math.PI) / 180, sc = 1.08, tx = 35, ty = -22;
  const c = Math.cos(ang) * sc, s = Math.sin(ang) * sc;
  // H_true maps "this week" pixel coords -> "last week" pixel coords.
  const Htrue = new Float64Array([c, -s, tx, s, c, ty, 0.00002, 0.00001, 1]);
  const later = warpRGBA(base, W, H, Htrue, W, H).data; // sample last week at Htrue(x)
  const r = rng(9);
  for (let i = 0; i < W * H; i++) {
    for (let k = 0; k < 3; k++) later[i * 4 + k] = later[i * 4 + k] * 0.85 + 20 + (r() - 0.5) * 8;
  }
  // New patch in this week's frame at (420..520, 250..330)
  for (let y = 250; y < 330; y++) for (let x = 420; x < 520; x++) {
    const i = (y * W + x) * 4; later[i] = 240; later[i + 1] = 200; later[i + 2] = 40;
  }

  const t0 = Date.now();
  const res = alignImages(grayOf(base, W, H), grayOf(later, W, H));
  const ms = Date.now() - t0;
  check("alignment succeeds", res.ok, `${res.inlierCount} inliers of ${res.matches} matches, ${ms} ms`);
  if (res.ok) {
    let maxErr = 0;
    for (const [x, y] of [[100, 100], [700, 100], [700, 500], [100, 500], [400, 300]]) {
      const [u1, v1] = applyH(res.H, x, y), [u2, v2] = applyH(Htrue, x, y);
      maxErr = Math.max(maxErr, Math.hypot(u1 - u2, v1 - v2));
    }
    check("recovered movement within 1.5 px", maxErr < 1.5, `max error ${maxErr.toFixed(2)} px`);

    const warped = warpRGBA(later, W, H, invertH(res.H), W, H);
    const ch = detectChange(base, warped.data, warped.valid, W, H);
    const expected = (100 * 80 * sc * sc) / (ch.overlap * W * H) * 100;
    check("change % close to the new patch", Math.abs(ch.percent - expected) < expected * 0.35,
      `got ${ch.percent.toFixed(2)}%, patch is ~${expected.toFixed(2)}% of overlap`);

    const unchangedLater = warpRGBA(base, W, H, Htrue, W, H).data;
    for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) unchangedLater[i * 4 + k] = unchangedLater[i * 4 + k] * 0.85 + 20;
    const w2 = warpRGBA(unchangedLater, W, H, invertH(res.H), W, H);
    const ch2 = detectChange(base, w2.data, w2.valid, W, H);
    check("no change reported when only the light changed", ch2.percent < 0.5, `${ch2.percent.toFixed(2)}%`);

    // A big real change (a new slab covering ~20% of the frame) plus a duller day
    // must not make unchanged coloured things read as change.
    const bigLater = new Uint8ClampedArray(base);
    for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) bigLater[i * 4 + k] = base[i * 4 + k] * 0.88 + 6;
    const inSlab = (x, y) => x >= 150 && x < 550 && y >= 100 && y < 340;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inSlab(x, y)) {
      const i = (y * W + x) * 4; bigLater[i] = 215; bigLater[i + 1] = 215; bigLater[i + 2] = 210;
    }
    const valid = new Uint8Array(W * H).fill(1);
    const ch3 = detectChange(base, bigLater, valid, W, H);
    let fp = 0, outside = 0;
    for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
      if (x >= 146 && x < 554 && y >= 96 && y < 344) continue;
      outside++; if (ch3.mask[y * W + x]) fp++;
    }
    check("a big change doesn't make unchanged ground read as change", fp / outside < 0.005,
      `${((fp / outside) * 100).toFixed(2)}% of unchanged ground flagged`);
  }

  const other = makeScene(W, H, 1234);
  const bad = alignImages(grayOf(base, W, H), grayOf(other, W, H));
  check("unrelated images are refused, not forced", !bad.ok, bad.reason || "");
}

// --- EXIF / XMP -------------------------------------------------------------
function buildJpeg({ lat, lon, alt, date, rel, yaw }) {
  // Minimal big-endian TIFF: IFD0 -> ExifIFD (DateTimeOriginal) + GPS IFD.
  const bytes = [];
  const u16 = (v) => bytes.push((v >> 8) & 255, v & 255);
  const u32 = (v) => bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const dms = (d) => { d = Math.abs(d); const D = Math.floor(d), M = Math.floor((d - D) * 60), S = ((d - D) * 60 - M) * 60; return [[D, 1], [M, 1], [Math.round(S * 10000), 10000]]; };
  // Layout offsets (relative to TIFF start)
  const ifd0 = 8, ifd0Size = 2 + 2 * 12 + 4;
  const exifIfd = ifd0 + ifd0Size, exifSize = 2 + 12 + 4;
  const dateAt = exifIfd + exifSize;
  const gpsIfd = dateAt + 20, gpsSize = 2 + 6 * 12 + 4;
  const latAt = gpsIfd + gpsSize, lonAt = latAt + 24, altAt = lonAt + 24;
  bytes.push(0x4d, 0x4d); u16(42); u32(ifd0);
  u16(2);
  u16(0x8769); u16(4); u32(1); u32(exifIfd);
  u16(0x8825); u16(4); u32(1); u32(gpsIfd);
  u32(0);
  u16(1); u16(0x9003); u16(2); u32(20); u32(dateAt); u32(0);
  for (const ch of (date + "\0").padEnd(20, "\0")) bytes.push(ch.charCodeAt(0));
  u16(6);
  u16(1); u16(2); u32(2); bytes.push(lat < 0 ? 83 : 78, 0, 0, 0);
  u16(2); u16(5); u32(3); u32(latAt);
  u16(3); u16(2); u32(2); bytes.push(lon < 0 ? 87 : 69, 0, 0, 0);
  u16(4); u16(5); u32(3); u32(lonAt);
  u16(5); u16(1); u32(1); bytes.push(0, 0, 0, 0);
  u16(6); u16(5); u32(1); u32(altAt);
  u32(0);
  for (const [n, d] of dms(lat)) { u32(n); u32(d); }
  for (const [n, d] of dms(lon)) { u32(n); u32(d); }
  u32(Math.round(alt * 100)); u32(100);
  const tiff = bytes;
  const exifSeg = [..."Exif\0\0"].map((c) => c.charCodeAt(0)).concat(tiff);
  const xmp = `http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description drone-dji:RelativeAltitude="+${rel}" drone-dji:GimbalYawDegree="${yaw}" drone-dji:GimbalPitchDegree="-90.0"/></x:xmpmeta>`;
  const xmpSeg = [...xmp].map((c) => c.charCodeAt(0));
  const seg = (marker, body) => [0xff, marker, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body];
  return new Uint8Array([0xff, 0xd8, ...seg(0xe1, exifSeg), ...seg(0xe1, xmpSeg), 0xff, 0xda, 0, 2, 0xff, 0xd9]).buffer;
}

{
  const meta = readJpegMeta(buildJpeg({ lat: 43.0389, lon: -87.9065, alt: 312.4, date: "2026:12:10 14:03:22", rel: 120.1, yaw: -35.5 }));
  check("reads GPS latitude", Math.abs(meta.lat - 43.0389) < 1e-5, String(meta.lat));
  check("reads GPS longitude (west is negative)", Math.abs(meta.lon + 87.9065) < 1e-5, String(meta.lon));
  check("reads altitude", Math.abs(meta.altitude - 312.4) < 0.01, String(meta.altitude));
  check("reads capture time", meta.takenAt === "2026-12-10T14:03:22", meta.takenAt);
  check("reads DJI height above takeoff", meta.relAltitude === 120.1, String(meta.relAltitude));
  check("reads DJI gimbal heading", meta.gimbalYaw === -35.5, String(meta.gimbalYaw));
  check("non-JPEG gives empty result", Object.keys(readJpegMeta(new Uint8Array([1, 2, 3, 4]).buffer)).length === 0);
}

// --- GPS matching -----------------------------------------------------------
{
  const d = distanceM(43.0389, -87.9065, 43.0399, -87.9065);
  check("distance of 0.001 deg latitude is about 111 m", Math.abs(d - 111.2) < 1, d.toFixed(1));
  const sites = [
    { id: "far", lat: 44.5, lon: -88.0 },
    { id: "near", lat: 43.0390, lon: -87.9060, geofenceRadiusM: 250 },
    { id: "nopin", lat: 0, lon: 0 },
  ];
  const pts = [{ lat: 43.0392, lon: -87.9062 }, { lat: 43.0386, lon: -87.9058 }, { lat: 43.0391, lon: -87.9066 }];
  const m = matchSiteByGps(pts, sites);
  check("matches the batch to the nearby project", m.matched && m.best.site.id === "near", `${m.best && m.best.distanceM.toFixed(0)} m`);
  const m2 = matchSiteByGps([{ lat: 45.9, lon: -89.5 }], sites);
  check("doesn't match a batch far from every project", !m2.matched);
  const m3 = matchSiteByGps([{}], sites);
  check("no GPS gives no match", !m3.matched && !m3.centre);
  const pairs = pairByGps(
    [{ lat: 43.0390, lon: -87.9060, gimbalYaw: 0 }, { lat: 43.0395, lon: -87.9060, gimbalYaw: 90 }],
    [{ lat: 43.03951, lon: -87.90601, gimbalYaw: 88 }, { lat: 43.03901, lon: -87.90601, gimbalYaw: 2 }, { lat: 43.0390, lon: -87.9060, gimbalYaw: 180 }],
  );
  check("pairs photos taken from the same spot and heading",
    pairs.length === 2 && pairs[0].b === 1 && pairs[1].b === 0, JSON.stringify(pairs.map((p) => [p.a, p.b])));
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
