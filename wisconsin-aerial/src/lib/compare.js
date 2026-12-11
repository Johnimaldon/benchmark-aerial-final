// Browser side of the processing: loads images, lines them up (align.js), finds
// what changed (change.js), and draws the results to images the UI can show.
import { alignImages, warpRGBA, invertH, multiplyH, makeGray } from "./align";
import { detectChange } from "./change";

const WORK_EDGE = 1000;   // longest side used for finding/matching features
const OUT_EDGE = 1280;    // longest side of the images shown in compare/report

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // stored photos come from Supabase Storage (CORS-enabled)
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't read that image."));
    img.src = src;
  });
}

function drawToCanvas(img, maxEdge) {
  const s = Math.min(1, maxEdge / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * s));
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * s));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").drawImage(img, 0, 0, w, h);
  return c;
}

function grayFromCanvas(c) {
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  const g = new Float32Array(c.width * c.height);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return makeGray(c.width, c.height, g);
}

function rgbaToUrl(data, w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  return c.toDataURL("image/jpeg", 0.9);
}

function maskToUrl(mask, w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  const out = ctx.createImageData(w, h);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    out.data[i * 4] = 255; out.data[i * 4 + 1] = 93; out.data[i * 4 + 2] = 46; out.data[i * 4 + 3] = 190;
  }
  ctx.putImageData(out, 0, 0);
  return c.toDataURL("image/png");
}

const yieldToBrowser = () => new Promise((r) => setTimeout(r, 0));

// Compares an earlier image (A) with a later one (B). B is warped onto A so both
// show the same ground, then compared. Result:
//   aligned: true when the images were lined up; false means they couldn't be,
//            and no change figure is given (percent is null).
//   aUrl / bUrl: the two images in the same frame (bUrl is the warped later image).
//   maskUrl: changed areas in orange, same frame. overlap: share of the frame both cover.
const cache = new Map();
export async function compareImages(srcA, srcB) {
  const key = srcA.length + ":" + srcA.slice(-64) + "|" + srcB.length + ":" + srcB.slice(-64);
  if (cache.has(key)) return cache.get(key);
  const promise = (async () => {
    const [imgA, imgB] = await Promise.all([loadImage(srcA), loadImage(srcB)]);
    const workA = drawToCanvas(imgA, WORK_EDGE), workB = drawToCanvas(imgB, WORK_EDGE);
    await yieldToBrowser();
    const res = alignImages(grayFromCanvas(workA), grayFromCanvas(workB));
    await yieldToBrowser();

    const outA = drawToCanvas(imgA, OUT_EDGE), outB = drawToCanvas(imgB, OUT_EDGE);
    const w = outA.width, h = outA.height;
    const aData = outA.getContext("2d").getImageData(0, 0, w, h).data;
    const base = { width: w, height: h, aUrl: outA.toDataURL("image/jpeg", 0.9), matches: res.matches, inlierCount: res.inlierCount };

    if (!res.ok) {
      // Show B fitted into A's frame for viewing only; no change figure.
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      const s = Math.max(w / outB.width, h / outB.height);
      ctx.drawImage(outB, (w - outB.width * s) / 2, (h - outB.height * s) / 2, outB.width * s, outB.height * s);
      return { ...base, aligned: false, reason: res.reason, bUrl: c.toDataURL("image/jpeg", 0.9), maskUrl: null, percent: null, overlap: null };
    }

    // H was found between the working-size images; scale it to the output sizes.
    const ka = w / workA.width, kb = outB.width / workB.width;
    const Ka = new Float64Array([ka, 0, 0, 0, ka, 0, 0, 0, 1]);
    const KbInv = new Float64Array([1 / kb, 0, 0, 0, 1 / kb, 0, 0, 0, 1]);
    const Hout = multiplyH(Ka, multiplyH(res.H, KbInv));
    const bData = outB.getContext("2d").getImageData(0, 0, outB.width, outB.height).data;
    const warped = warpRGBA(bData, outB.width, outB.height, invertH(Hout), w, h);
    await yieldToBrowser();
    const ch = detectChange(aData, warped.data, warped.valid, w, h);
    return {
      ...base,
      aligned: true,
      bUrl: rgbaToUrl(warped.data, w, h),
      maskUrl: maskToUrl(ch.mask, w, h),
      percent: ch.percent,
      overlap: ch.overlap,
      reason: ch.percent === null ? ch.reason : null,
    };
  })();
  cache.set(key, promise);
  promise.catch(() => cache.delete(key));
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return promise;
}

// Makes the copy of a photo the app keeps: longest side maxEdge, JPEG. A 48 MP
// Air 3S frame (~15 MB) becomes roughly 0.5 MB, which is what makes saving a whole
// flight possible. EXIF orientation is applied.
export async function makeWorkingCopy(file, maxEdge = 2048, quality = 0.85) {
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try { source = await loadImage(url); } finally { URL.revokeObjectURL(url); }
  }
  const sw = source.width, sh = source.height;
  const s = Math.min(1, maxEdge / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.round(sw * s); c.height = Math.round(sh * s);
  c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
  if (source.close) source.close();
  return { dataUrl: c.toDataURL("image/jpeg", quality), width: sw, height: sh };
}

// Tiny 64x48 colour thumbnail of an image, for a cheap look-alike score between
// photos that have no GPS (see thumbDistance).
export async function thumbnailVector(src) {
  const img = await loadImage(src);
  const c = document.createElement("canvas");
  c.width = 64; c.height = 48;
  c.getContext("2d").drawImage(img, 0, 0, 64, 48);
  return c.getContext("2d").getImageData(0, 0, 64, 48).data;
}

export function thumbDistance(da, db) {
  let s = 0;
  for (let i = 0; i < da.length; i += 4) s += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
  return s / (64 * 48);
}
