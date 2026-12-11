// Change detection between two captures that are already lined up (see align.js).
//
// Plain JavaScript, no DOM, so it can be tested in Node. Steps:
//   1. Only pixels both captures actually cover count (the "overlap"), shrunk a few
//      pixels so the warped image's edge doesn't read as change.
//   2. Brightness/contrast of the later capture is matched to the earlier one per
//      colour channel over the overlap, so a sunnier day isn't reported as change.
//   3. Both are blurred slightly, so a pixel or two of leftover misalignment and
//      sensor noise don't light up every edge.
//   4. The colour distance per pixel is thresholded against the image's own noise
//      level (median + 4 x robust spread), with a floor and a ceiling.
//   5. Isolated specks are removed (morphological opening).
//
// The result is the share of the overlapping ground that looks different. Moving
// shadows, parked vehicles and people show up as change too; this is visual change,
// not a survey measurement.

function boxBlurRGB(src, w, h, r) {
  // Two passes of a separable box blur on RGB (alpha ignored).
  const tmp = new Float32Array(w * h * 3), out = new Float32Array(w * h * 3);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[(y * w + Math.min(w - 1, Math.max(0, i))) * 3 + c];
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 3 + c] = s / n;
        const add = Math.min(w - 1, x + r + 1), rem = Math.max(0, x - r);
        s += src[(y * w + add) * 3 + c] - src[(y * w + rem) * 3 + c];
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += tmp[(Math.min(h - 1, Math.max(0, i)) * w + x) * 3 + c];
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * 3 + c] = s / n;
        const add = Math.min(h - 1, y + r + 1), rem = Math.max(0, y - r);
        s += tmp[(add * w + x) * 3 + c] - tmp[(rem * w + x) * 3 + c];
      }
    }
  }
  return out;
}

function erode(mask, w, h, r) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      let keep = 1;
      for (let dy = -r; dy <= r && keep; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) { keep = 0; break; }
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w || !mask[yy * w + xx]) { keep = 0; break; }
        }
      }
      out[y * w + x] = keep;
    }
  }
  return out;
}

function dilate(mask, w, h, r) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx >= 0 && xx < w) out[yy * w + xx] = 1;
        }
      }
    }
  }
  return out;
}

function median(values) {
  if (!values.length) return 0;
  const a = Float32Array.from(values).sort();
  return a[Math.floor(a.length / 2)];
}

// rgbaA, rgbaB: Uint8ClampedArray RGBA of identical size (B already warped into A's
// frame). validB: Uint8Array, 1 where B has data. Returns null when the overlap is
// too small to say anything.
export function detectChange(rgbaA, rgbaB, validB, w, h, { minOverlap = 0.15 } = {}) {
  const N = w * h;
  const overlap = erode(validB, w, h, 3);
  let count = 0;
  for (let i = 0; i < N; i++) count += overlap[i];
  if (count < N * minOverlap) return { percent: null, overlap: count / N, mask: new Uint8Array(N), reason: "The two captures barely overlap." };

  // Per-channel gain/offset so B's exposure matches A over the shared area.
  const a = new Float32Array(N * 3), b = new Float32Array(N * 3);
  const meanA = [0, 0, 0], meanB = [0, 0, 0], varA = [0, 0, 0], varB = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 3; c++) {
      a[i * 3 + c] = rgbaA[i * 4 + c];
      b[i * 3 + c] = rgbaB[i * 4 + c];
      if (overlap[i]) { meanA[c] += rgbaA[i * 4 + c]; meanB[c] += rgbaB[i * 4 + c]; }
    }
  }
  for (let c = 0; c < 3; c++) { meanA[c] /= count; meanB[c] /= count; }
  for (let i = 0; i < N; i++) {
    if (!overlap[i]) continue;
    for (let c = 0; c < 3; c++) {
      varA[c] += (rgbaA[i * 4 + c] - meanA[c]) ** 2;
      varB[c] += (rgbaB[i * 4 + c] - meanB[c]) ** 2;
    }
  }
  const gain = [0, 1, 2].map((c) => Math.sqrt(varA[c] / count) / Math.max(1, Math.sqrt(varB[c] / count)));
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 3; c++) b[i * 3 + c] = (b[i * 3 + c] - meanB[c]) * gain[c] + meanA[c];
  }

  const ra = boxBlurRGB(boxBlurRGB(a, w, h, 1), w, h, 1);
  const rb = boxBlurRGB(boxBlurRGB(b, w, h, 1), w, h, 1);

  const dist = new Float32Array(N);
  const sample = [];
  const stride = Math.max(1, Math.floor(count / 50000));
  let k = 0;
  for (let i = 0; i < N; i++) {
    if (!overlap[i]) continue;
    const dr = ra[i * 3] - rb[i * 3], dg = ra[i * 3 + 1] - rb[i * 3 + 1], db = ra[i * 3 + 2] - rb[i * 3 + 2];
    dist[i] = Math.sqrt(dr * dr + dg * dg + db * db);
    if (k++ % stride === 0) sample.push(dist[i]);
  }
  const med = median(sample);
  const mad = median(sample.map((v) => Math.abs(v - med)));
  const threshold = Math.min(90, Math.max(35, med + 4 * 1.4826 * mad));

  let raw = new Uint8Array(N);
  for (let i = 0; i < N; i++) raw[i] = overlap[i] && dist[i] > threshold ? 1 : 0;
  const mask = dilate(erode(raw, w, h, 1), w, h, 1);
  let changed = 0;
  for (let i = 0; i < N; i++) if (mask[i] && overlap[i]) changed++; else mask[i] = 0;

  return { percent: (changed / count) * 100, overlap: count / N, mask, threshold };
}
