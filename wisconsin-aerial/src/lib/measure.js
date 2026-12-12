// Measuring on an image. JPG and PNG exports carry no scale, so every image that is
// measured needs one set by hand, in one of three ways:
//   known:  a line drawn over something whose real length was measured on site;
//   height: the flight height and the camera (straight-down photos, or an estimate
//           for an orthomosaic exported at full resolution);
//   gsd:    the ground resolution (cm per pixel) that the mapping software reports.
//
// A scale is stored as the ground distance across the full width of the image
// (groundWidthM) plus the image's height-to-width ratio (aspect). Points are stored
// as fractions of the image's width and height (0 to 1), so measurements don't
// depend on the size the image is shown or stored at.

export const M_PER_FT = 0.3048;
const FULL_FRAME_DIAGONAL_MM = Math.hypot(36, 24); // 43.27 mm

export const CAMERAS = [
  { id: "air3s-wide", label: "DJI Air 3S, main camera (24 mm)", f35: 24 },
  { id: "air3s-tele", label: "DJI Air 3S, 70 mm camera", f35: 70 },
];

// How far from straight down a photo may point and still be measured from flight
// height. Further off, the scale changes across the photo too much.
export const MAX_TILT_DEG = 5;

export function isStraightDown(gimbalPitch) {
  return Number.isFinite(gimbalPitch) && Math.abs(gimbalPitch + 90) <= MAX_TILT_DEG;
}

// Width of a 35 mm-equivalent frame cropped to the image's shape, in mm. Focal lengths
// quoted as "35 mm equivalent" match the diagonal of a 36 x 24 mm frame.
function equivalentWidthMm(imgW, imgH) {
  return FULL_FRAME_DIAGONAL_MM * imgW / Math.hypot(imgW, imgH);
}

// Ground covered across a straight-down photo, flat ground assumed.
export function groundWidthFromHeight({ heightM, f35, imgW, imgH }) {
  if (!(heightM > 0) || !(f35 > 0) || !(imgW > 0) || !(imgH > 0)) return null;
  return heightM * equivalentWidthMm(imgW, imgH) / f35;
}

// Ground covered across an orthomosaic exported at the photos' own resolution:
// ground per photo pixel (from height and camera) times the export's width in pixels.
export function orthoWidthFromHeight({ heightM, f35, photoW, photoH, exportW }) {
  const photoGround = groundWidthFromHeight({ heightM, f35, imgW: photoW, imgH: photoH });
  if (!photoGround || !(exportW > 0)) return null;
  return (photoGround / photoW) * exportW;
}

export function groundWidthFromGsd({ gsdM, exportW }) {
  if (!(gsdM > 0) || !(exportW > 0)) return null;
  return gsdM * exportW;
}

// Length of a segment in "image widths": x is a fraction of the width, y of the
// height, and aspect = height / width.
function normLength(a, b, aspect) {
  return Math.hypot(b[0] - a[0], (b[1] - a[1]) * aspect);
}

export function groundWidthFromKnown({ points, lengthM, aspect }) {
  if (!Array.isArray(points) || points.length < 2 || !(lengthM > 0) || !(aspect > 0)) return null;
  const d = normLength(points[0], points[1], aspect);
  if (!(d > 1e-6)) return null;
  return lengthM / d;
}

export function makeScale(method, groundWidthM, aspect, detail = {}) {
  if (!(groundWidthM > 0) || !(aspect > 0)) return null;
  return { method, groundWidthM, aspect, detail, setAt: new Date().toISOString() };
}

export function isValidScale(scale) {
  return !!scale && scale.groundWidthM > 0 && scale.aspect > 0 && ["known", "height", "gsd"].includes(scale.method);
}

// Sum of segment lengths along the points, in metres.
export function pathLengthM(points, scale, closed = false) {
  if (!isValidScale(scale) || !Array.isArray(points) || points.length < 2) return null;
  let total = 0;
  for (let i = 1; i < points.length; i++) total += normLength(points[i - 1], points[i], scale.aspect);
  if (closed && points.length > 2) total += normLength(points[points.length - 1], points[0], scale.aspect);
  return total * scale.groundWidthM;
}

// Area inside the polygon (shoelace formula), in square metres.
export function areaM2(points, scale) {
  if (!isValidScale(scale) || !Array.isArray(points) || points.length < 3) return null;
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    s += x1 * y2 - x2 * y1;
  }
  const w = scale.groundWidthM, h = scale.groundWidthM * scale.aspect;
  return Math.abs(s) / 2 * w * h;
}

function trimNumber(v, digits) {
  return v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function formatLength(m, units = "imperial") {
  if (!Number.isFinite(m)) return "—";
  if (units === "metric") return m >= 1000 ? `${trimNumber(m / 1000, 2)} km` : `${trimNumber(m, m < 10 ? 2 : 1)} m`;
  const ft = m / M_PER_FT;
  if (ft >= 5280 * 0.5) return `${trimNumber(ft / 5280, 2)} mi`;
  return `${trimNumber(ft, ft < 10 ? 1 : 0)} ft`;
}

export function formatArea(m2, units = "imperial") {
  if (!Number.isFinite(m2)) return "—";
  if (units === "metric") return m2 >= 10000 ? `${trimNumber(m2 / 10000, 2)} ha` : `${trimNumber(m2, 0)} m²`;
  const sqft = m2 / (M_PER_FT * M_PER_FT);
  const acres = sqft / 43560;
  if (acres < 0.25) return `${trimNumber(sqft, 0)} sq ft`;
  const a = trimNumber(acres, 2);
  return `${trimNumber(sqft, 0)} sq ft (${a} acre${a === "1" ? "" : "s"})`;
}

export const LENGTH_UNITS = [
  { id: "ft", label: "feet", m: M_PER_FT },
  { id: "in", label: "inches", m: 0.0254 },
  { id: "yd", label: "yards", m: 0.9144 },
  { id: "m", label: "meters", m: 1 },
  { id: "cm", label: "centimeters", m: 0.01 },
];

export function toMeters(value, unitId) {
  const u = LENGTH_UNITS.find((x) => x.id === unitId);
  const v = typeof value === "string" ? parseFloat(value.replace(/,/g, "")) : value;
  if (!u || !Number.isFinite(v) || v <= 0) return null;
  return v * u.m;
}

// One plain sentence on where a scale came from, for the screen and the PDF.
export function describeScale(scale, units = "imperial") {
  if (!isValidScale(scale)) return "No scale set, so nothing on this image can be measured yet.";
  const d = scale.detail || {};
  const when = scale.setAt ? ` Set ${new Date(scale.setAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.` : "";
  if (scale.method === "known") {
    const len = Number.isFinite(d.lengthM) ? formatLength(d.lengthM, units) : "a measured length";
    const what = d.label ? ` (${d.label})` : "";
    return `Scale from a known length: ${len}${what} marked on this image.${when}`;
  }
  if (scale.method === "height") {
    const h = Number.isFinite(d.heightM) ? formatLength(d.heightM, units) : "the flight height";
    const cam = CAMERAS.find((c) => c.id === d.camera)?.label || "the camera";
    const base = d.forOrtho
      ? `Estimated from a ${h} flight height and ${cam}, assuming the orthomosaic was exported at full resolution.`
      : `Estimated from a ${h} flight height and ${cam}, for a straight-down photo over flat ground.`;
    return `${base}${when}`;
  }
  const gsd = Number.isFinite(d.gsdM) ? `${trimNumber(d.gsdM * 100, 2)} cm per pixel` : "the reported ground resolution";
  return `Scale from the mapping software's ground resolution (${gsd}).${when}`;
}

// How far to trust a measurement, in a few words.
export function scaleConfidence(scale) {
  if (!isValidScale(scale)) return null;
  if (scale.method === "known") return "Good near the line it was set on";
  if (scale.method === "gsd") return "Good";
  return "Estimate";
}

// The value of a saved distance or area mark, or null when its image has no scale.
export function measurementText(a, scale, units = "imperial") {
  if (!a || !isValidScale(scale)) return null;
  if (a.kind === "distance") return formatLength(pathLengthM(a.points, scale), units);
  if (a.kind === "area") {
    const area = areaM2(a.points, scale);
    const perim = pathLengthM(a.points, scale, true);
    return `${formatArea(area, units)}, ${formatLength(perim, units)} around`;
  }
  return null;
}

// Typical photo size of each camera, used for an orthomosaic estimate when no photo
// from the flight says otherwise.
export const DEFAULT_PHOTO_SIZE = { w: 8192, h: 6144 };
