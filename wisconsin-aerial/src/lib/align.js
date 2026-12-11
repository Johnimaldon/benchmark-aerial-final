// Feature-based image registration, in plain JavaScript (no dependencies).
//
// Lines up two photos of the same place taken on different days, so that the
// change-detection step compares the same ground in both, not whatever ends up
// under the same pixel. It is a compact version of the standard approach used by
// OpenCV's ORB + findHomography:
//
//   1. Find corners (Harris) on an image pyramid, spread across the frame.
//   2. Describe each corner with a rotation-aware 256-bit binary descriptor (rBRIEF).
//   3. Match descriptors between the two photos (Hamming distance, ratio test,
//      cross-check).
//   4. Fit a homography with RANSAC, then refine it on all inliers.
//
// A homography is exact for a flat scene or for a camera that only rotated, and a
// good approximation for a drone shooting a construction site from 200+ ft, which is
// why orthomosaics and repeat-waypoint stills both register well with it. Tall
// structures close to the camera will show some parallax that no 2D warp can remove.
//
// Everything here works on grayscale images: { data: Float32Array, width, height },
// values 0-255. That keeps it testable in Node and independent of the DOM.

/* ------------------------------------------------------------------ */
/*  Basic image ops                                                    */
/* ------------------------------------------------------------------ */

export function makeGray(width, height, data) {
  return { width, height, data: data || new Float32Array(width * height) };
}

export function resizeGray(img, w, h) {
  const out = new Float32Array(w * h);
  const sx = img.width / w, sy = img.height / h;
  // Area-average when shrinking a lot, bilinear otherwise.
  if (sx >= 2 || sy >= 2) {
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor(y * sy), y1 = Math.min(img.height, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
      for (let x = 0; x < w; x++) {
        const x0 = Math.floor(x * sx), x1 = Math.min(img.width, Math.max(x0 + 1, Math.floor((x + 1) * sx)));
        let s = 0, n = 0;
        for (let yy = y0; yy < y1; yy++) {
          const row = yy * img.width;
          for (let xx = x0; xx < x1; xx++) { s += img.data[row + xx]; n++; }
        }
        out[y * w + x] = n ? s / n : 0;
      }
    }
    return makeGray(w, h, out);
  }
  for (let y = 0; y < h; y++) {
    const fy = Math.min(img.height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(img.height - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(img.width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(img.width - 1, x0 + 1), tx = fx - x0;
      const a = img.data[y0 * img.width + x0], b = img.data[y0 * img.width + x1];
      const c = img.data[y1 * img.width + x0], d = img.data[y1 * img.width + x1];
      out[y * w + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    }
  }
  return makeGray(w, h, out);
}

export function gaussianBlur(img, sigma) {
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const { width: w, height: h, data } = img;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
        s += data[row + xx] * k[i + r];
      }
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i;
        s += tmp[yy * w + x] * k[i + r];
      }
      out[y * w + x] = s;
    }
  }
  return makeGray(w, h, out);
}

/* ------------------------------------------------------------------ */
/*  Corner detection (Harris), spread across the frame                 */
/* ------------------------------------------------------------------ */

const BORDER = 20; // descriptor patch radius (15) rotated by any angle stays inside

function harrisResponse(img) {
  const { width: w, height: h, data } = img;
  const ixx = new Float32Array(w * h), iyy = new Float32Array(w * h), ixy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = (data[i - w + 1] + 2 * data[i + 1] + data[i + w + 1]) - (data[i - w - 1] + 2 * data[i - 1] + data[i + w - 1]);
      const gy = (data[i + w - 1] + 2 * data[i + w] + data[i + w + 1]) - (data[i - w - 1] + 2 * data[i - w] + data[i - w + 1]);
      ixx[i] = gx * gx; iyy[i] = gy * gy; ixy[i] = gx * gy;
    }
  }
  const sxx = gaussianBlur(makeGray(w, h, ixx), 1.5).data;
  const syy = gaussianBlur(makeGray(w, h, iyy), 1.5).data;
  const sxy = gaussianBlur(makeGray(w, h, ixy), 1.5).data;
  const r = new Float32Array(w * h);
  for (let i = 0; i < r.length; i++) {
    const det = sxx[i] * syy[i] - sxy[i] * sxy[i];
    const tr = sxx[i] + syy[i];
    r[i] = det - 0.04 * tr * tr;
  }
  return r;
}

// Local maxima of the Harris response, bucketed into a grid so corners cover the
// whole frame instead of piling up on one busy area (a rebar stack, a fence line).
export function detectCorners(img, maxPoints) {
  const { width: w, height: h } = img;
  if (w <= 2 * BORDER + 2 || h <= 2 * BORDER + 2) return [];
  const r = harrisResponse(img);
  let maxR = 0;
  for (let i = 0; i < r.length; i++) if (r[i] > maxR) maxR = r[i];
  if (maxR <= 0) return [];
  const thresh = maxR * 1e-4;
  const gx = 8, gy = Math.max(4, Math.round((8 * h) / w));
  const cells = Array.from({ length: gx * gy }, () => []);
  for (let y = BORDER; y < h - BORDER; y++) {
    for (let x = BORDER; x < w - BORDER; x++) {
      const i = y * w + x, v = r[i];
      if (v <= thresh) continue;
      if (v < r[i - 1] || v < r[i + 1] || v < r[i - w] || v < r[i + w] ||
          v < r[i - w - 1] || v < r[i - w + 1] || v < r[i + w - 1] || v < r[i + w + 1]) continue;
      const cx = Math.min(gx - 1, Math.floor((x * gx) / w)), cy = Math.min(gy - 1, Math.floor((y * gy) / h));
      cells[cy * gx + cx].push({ x, y, score: v });
    }
  }
  const perCell = Math.max(2, Math.ceil((maxPoints * 1.5) / cells.length));
  let pts = [];
  for (const c of cells) {
    c.sort((a, b) => b.score - a.score);
    pts.push(...c.slice(0, perCell));
  }
  pts.sort((a, b) => b.score - a.score);
  return pts.slice(0, maxPoints);
}

/* ------------------------------------------------------------------ */
/*  rBRIEF descriptors                                                 */
/* ------------------------------------------------------------------ */

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 256 point pairs, Gaussian-distributed around the corner (sigma = patch/5 as in
// the BRIEF paper), clipped to radius 13 so they stay inside the 15 px patch after
// rotation. Fixed seed, so descriptors are comparable across sessions.
const PATTERN = (() => {
  const rnd = seededRandom(0xb1e5);
  const gauss = () => {
    let u = 0, v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const p = new Float32Array(256 * 4);
  for (let i = 0; i < 256 * 4; i++) {
    let s;
    do { s = gauss() * 6.2; } while (Math.abs(s) > 13);
    p[i] = s;
  }
  return p;
})();

function orientation(img, x, y) {
  const { width: w, data } = img;
  let m01 = 0, m10 = 0;
  for (let dy = -15; dy <= 15; dy++) {
    const span = Math.floor(Math.sqrt(225 - dy * dy));
    const row = (y + dy) * w;
    for (let dx = -span; dx <= span; dx++) {
      const v = data[row + x + dx];
      m10 += dx * v; m01 += dy * v;
    }
  }
  return Math.atan2(m01, m10);
}

function describe(smooth, kp) {
  const { width: w, data } = smooth;
  const c = Math.cos(kp.angle), s = Math.sin(kp.angle);
  const d = new Uint32Array(8);
  for (let i = 0; i < 256; i++) {
    const x1 = PATTERN[i * 4], y1 = PATTERN[i * 4 + 1], x2 = PATTERN[i * 4 + 2], y2 = PATTERN[i * 4 + 3];
    const ax = Math.round(kp.lx + c * x1 - s * y1), ay = Math.round(kp.ly + s * x1 + c * y1);
    const bx = Math.round(kp.lx + c * x2 - s * y2), by = Math.round(kp.ly + s * x2 + c * y2);
    if (data[ay * w + ax] < data[by * w + bx]) d[i >> 5] |= 1 << (i & 31);
  }
  return d;
}

function popcount(v) {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24);
}

function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < 8; i++) d += popcount(a[i] ^ b[i]);
  return d;
}

// Corners + descriptors on a 5-level pyramid (scale step 1.25), so a photo taken a
// bit higher or lower than last week's still matches. Keypoint x/y are returned in
// the coordinates of the input image.
export function extractFeatures(img, maxPoints = 1200) {
  const feats = [];
  const levels = 5, step = 1.25;
  let areaSum = 0;
  for (let l = 0; l < levels; l++) areaSum += 1 / Math.pow(step, 2 * l);
  for (let l = 0; l < levels; l++) {
    const scale = 1 / Math.pow(step, l);
    const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
    if (w < 2 * BORDER + 16 || h < 2 * BORDER + 16) break;
    const level = l === 0 ? img : resizeGray(img, w, h);
    const want = Math.round((maxPoints * (scale * scale)) / areaSum);
    const corners = detectCorners(gaussianBlur(level, 0.8), want);
    const smooth = gaussianBlur(level, 2);
    for (const k of corners) {
      const kp = { lx: k.x, ly: k.y, x: k.x / scale, y: k.y / scale, level: l, angle: orientation(smooth, k.x, k.y) };
      kp.desc = describe(smooth, kp);
      feats.push(kp);
    }
  }
  return feats;
}

// Mutual nearest neighbours by Hamming distance, with Lowe's ratio test.
export function matchFeatures(fa, fb, { maxDist = 64, ratio = 0.8 } = {}) {
  if (!fa.length || !fb.length) return [];
  const bestForB = new Int32Array(fb.length).fill(-1);
  const bestDistForB = new Int32Array(fb.length).fill(257);
  const forward = [];
  for (let i = 0; i < fa.length; i++) {
    let best = 257, second = 257, bj = -1;
    const da = fa[i].desc;
    for (let j = 0; j < fb.length; j++) {
      const d = hamming(da, fb[j].desc);
      if (d < best) { second = best; best = d; bj = j; }
      else if (d < second) second = d;
      if (d < bestDistForB[j]) { bestDistForB[j] = d; bestForB[j] = i; }
    }
    forward.push({ bj, best, second });
  }
  const matches = [];
  for (let i = 0; i < fa.length; i++) {
    const { bj, best, second } = forward[i];
    if (bj < 0 || best > maxDist) continue;
    if (second < 257 && best > ratio * second) continue;
    if (bestForB[bj] !== i) continue;
    matches.push({ a: i, b: bj, dist: best });
  }
  return matches;
}

/* ------------------------------------------------------------------ */
/*  Homography: DLT + RANSAC                                           */
/* ------------------------------------------------------------------ */

export function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

export function multiplyH(A, B) {
  const o = new Float64Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  }
  return o;
}

export function invertH(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), Cc = d * h - e * g;
  const det = a * A + b * B + c * Cc;
  if (!det || !Number.isFinite(det)) return null;
  const inv = new Float64Array([
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    Cc, -(a * h - b * g), a * e - b * d,
  ]);
  for (let k = 0; k < 9; k++) inv[k] /= det;
  return inv;
}

function normalizer(pts) {
  let mx = 0, my = 0;
  for (const p of pts) { mx += p[0]; my += p[1]; }
  mx /= pts.length; my /= pts.length;
  let md = 0;
  for (const p of pts) md += Math.hypot(p[0] - mx, p[1] - my);
  md /= pts.length;
  const s = md > 0 ? Math.SQRT2 / md : 1;
  return new Float64Array([s, 0, -s * mx, 0, s, -s * my, 0, 0, 1]);
}

function solveLinear(M, rhs, n) {
  // Gaussian elimination with partial pivoting on an n x n system.
  const A = M.slice(), b = rhs.slice();
  for (let col = 0; col < n; col++) {
    let piv = col, mv = Math.abs(A[col * n + col]);
    for (let r = col + 1; r < n; r++) { const v = Math.abs(A[r * n + col]); if (v > mv) { mv = v; piv = r; } }
    if (mv < 1e-12) return null;
    if (piv !== col) {
      for (let k = 0; k < n; k++) { const t = A[col * n + k]; A[col * n + k] = A[piv * n + k]; A[piv * n + k] = t; }
      const t = b[col]; b[col] = b[piv]; b[piv] = t;
    }
    for (let r = col + 1; r < n; r++) {
      const f = A[r * n + col] / A[col * n + col];
      if (!f) continue;
      for (let k = col; k < n; k++) A[r * n + k] -= f * A[col * n + k];
      b[r] -= f * b[col];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r * n + k] * x[k];
    x[r] = s / A[r * n + r];
  }
  return x;
}

// Least-squares homography mapping src -> dst (h33 fixed to 1), with Hartley
// normalisation for numerical stability. Needs at least 4 points.
export function fitHomography(src, dst) {
  if (src.length < 4) return null;
  const Ts = normalizer(src), Td = normalizer(dst);
  const ATA = new Float64Array(64), ATb = new Float64Array(8);
  const row = new Float64Array(8);
  const add = (r, b) => {
    for (let i = 0; i < 8; i++) {
      ATb[i] += r[i] * b;
      for (let j = 0; j < 8; j++) ATA[i * 8 + j] += r[i] * r[j];
    }
  };
  for (let k = 0; k < src.length; k++) {
    const x = Ts[0] * src[k][0] + Ts[2], y = Ts[4] * src[k][1] + Ts[5];
    const u = Td[0] * dst[k][0] + Td[2], v = Td[4] * dst[k][1] + Td[5];
    row.set([x, y, 1, 0, 0, 0, -x * u, -y * u]); add(row, u);
    row.set([0, 0, 0, x, y, 1, -x * v, -y * v]); add(row, v);
  }
  const h = solveLinear(ATA, ATb, 8);
  if (!h || !h.every(Number.isFinite)) return null;
  const Hn = new Float64Array([h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]);
  const TdInv = invertH(Td);
  if (!TdInv) return null;
  const H = multiplyH(TdInv, multiplyH(Hn, Ts));
  if (!H[8]) return null;
  for (let i = 0; i < 9; i++) H[i] /= H[8];
  return H;
}

function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }

// Rejects warps no repeat drone capture could produce: mirrored, collapsed, folded,
// or scaled by more than 3x either way.
export function homographyIsPlausible(H, width, height) {
  const corners = [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => {
    const w = H[6] * x + H[7] * y + H[8];
    return w > 0 ? applyH(H, x, y) : null;
  });
  if (corners.some((c) => !c || !Number.isFinite(c[0]) || !Number.isFinite(c[1]))) return false;
  for (let i = 0; i < 4; i++) {
    if (cross(corners[i], corners[(i + 1) % 4], corners[(i + 2) % 4]) <= 0) return false; // must stay convex, same winding
  }
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = corners[i], [x2, y2] = corners[(i + 1) % 4];
    area += x1 * y2 - x2 * y1;
  }
  const ratio = Math.abs(area / 2) / (width * height);
  return ratio > 1 / 9 && ratio < 9;
}

function collinear(a, b, c) { return Math.abs(cross(a, b, c)) < 1e-3 * (1 + Math.hypot(b[0] - a[0], b[1] - a[1]) ** 2); }

export function ransacHomography(src, dst, { threshold = 3, iterations = 2000, seed = 7, width, height } = {}) {
  const n = src.length;
  if (n < 4) return null;
  const rnd = seededRandom(seed);
  const t2 = threshold * threshold;
  let bestCount = 0, bestH = null;
  const pick = new Int32Array(4);
  let maxIter = iterations;
  for (let it = 0; it < maxIter; it++) {
    for (let k = 0; k < 4; k++) {
      let r;
      do { r = Math.floor(rnd() * n); } while (pick.slice(0, k).includes(r));
      pick[k] = r;
    }
    const s = Array.from(pick, (i) => src[i]), d = Array.from(pick, (i) => dst[i]);
    if (collinear(s[0], s[1], s[2]) || collinear(s[0], s[1], s[3]) || collinear(s[0], s[2], s[3]) || collinear(s[1], s[2], s[3])) continue;
    const H = fitHomography(s, d);
    if (!H) continue;
    if (width && height && !homographyIsPlausible(H, width, height)) continue;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const [u, v] = applyH(H, src[i][0], src[i][1]);
      const ex = u - dst[i][0], ey = v - dst[i][1];
      if (ex * ex + ey * ey < t2) count++;
    }
    if (count > bestCount) {
      bestCount = count; bestH = H;
      // Standard adaptive stop: enough iterations for 99.9% confidence at this inlier ratio.
      const w = count / n;
      const need = Math.log(0.001) / Math.log(1 - Math.pow(w, 4) + 1e-12);
      if (Number.isFinite(need)) maxIter = Math.min(maxIter, Math.max(200, Math.ceil(need)));
    }
  }
  if (!bestH) return null;

  // Refine on all inliers, re-select inliers, refine again.
  let H = bestH, inliers = [];
  for (let pass = 0; pass < 3; pass++) {
    inliers = [];
    for (let i = 0; i < n; i++) {
      const [u, v] = applyH(H, src[i][0], src[i][1]);
      const ex = u - dst[i][0], ey = v - dst[i][1];
      if (ex * ex + ey * ey < t2) inliers.push(i);
    }
    if (inliers.length < 4) break;
    const refined = fitHomography(inliers.map((i) => src[i]), inliers.map((i) => dst[i]));
    if (!refined || (width && height && !homographyIsPlausible(refined, width, height))) break;
    H = refined;
  }
  let se = 0;
  for (const i of inliers) {
    const [u, v] = applyH(H, src[i][0], src[i][1]);
    se += (u - dst[i][0]) ** 2 + (v - dst[i][1]) ** 2;
  }
  return { H, inliers, inlierCount: inliers.length, rmse: inliers.length ? Math.sqrt(se / inliers.length) : Infinity };
}

/* ------------------------------------------------------------------ */
/*  Whole pipeline                                                     */
/* ------------------------------------------------------------------ */

export const MIN_INLIERS = 20;

// Registers image B onto image A. Returns H mapping B pixel coords to A pixel
// coords (both in the coordinates of the grayscale images passed in).
export function alignImages(grayA, grayB, { maxPoints = 1200 } = {}) {
  const fa = extractFeatures(grayA, maxPoints);
  const fb = extractFeatures(grayB, maxPoints);
  const matches = matchFeatures(fa, fb);
  const base = { featuresA: fa.length, featuresB: fb.length, matches: matches.length };
  if (matches.length < MIN_INLIERS) {
    return { ok: false, reason: "Too few matching features between the two images.", ...base, inlierCount: 0 };
  }
  const src = matches.map((m) => [fb[m.b].x, fb[m.b].y]);
  const dst = matches.map((m) => [fa[m.a].x, fa[m.a].y]);
  const diag = Math.hypot(grayA.width, grayA.height);
  const fit = ransacHomography(src, dst, {
    threshold: Math.max(2.5, diag * 0.003),
    width: grayB.width,
    height: grayB.height,
  });
  if (!fit || fit.inlierCount < MIN_INLIERS || fit.inlierCount < matches.length * 0.15) {
    return {
      ok: false,
      reason: "The matching features didn't agree on one consistent alignment.",
      ...base,
      inlierCount: fit ? fit.inlierCount : 0,
    };
  }
  return { ok: true, H: fit.H, inlierCount: fit.inlierCount, rmse: fit.rmse, ...base };
}

// Resamples an RGBA image (B) into A's frame. Hinv maps destination (A-frame)
// pixel coords back to source (B) pixel coords. Returns the warped pixels and a
// mask of where B actually has data (1) vs. falls outside B (0).
export function warpRGBA(src, sw, sh, Hinv, dw, dh) {
  const out = new Uint8ClampedArray(dw * dh * 4);
  const valid = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const w = Hinv[6] * (x + 0.5) + Hinv[7] * (y + 0.5) + Hinv[8];
      if (w <= 0) continue;
      const fx = (Hinv[0] * (x + 0.5) + Hinv[1] * (y + 0.5) + Hinv[2]) / w - 0.5;
      const fy = (Hinv[3] * (x + 0.5) + Hinv[4] * (y + 0.5) + Hinv[5]) / w - 0.5;
      if (fx < 0 || fy < 0 || fx > sw - 1 || fy > sh - 1) continue;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
      const tx = fx - x0, ty = fy - y0;
      const o = (y * dw + x) * 4;
      const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
      for (let c = 0; c < 3; c++) {
        out[o + c] = (src[i00 + c] * (1 - tx) + src[i10 + c] * tx) * (1 - ty) + (src[i01 + c] * (1 - tx) + src[i11 + c] * tx) * ty;
      }
      out[o + 3] = 255;
      valid[y * dw + x] = 1;
    }
  }
  return { data: out, valid };
}
