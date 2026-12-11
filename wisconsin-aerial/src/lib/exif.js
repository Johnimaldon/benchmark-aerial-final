// Reads the flight metadata a DJI drone writes into each JPEG: GPS position and
// altitude (standard EXIF), capture time, and DJI's own XMP fields (height above the
// takeoff point, gimbal angles). No dependencies; only the first part of each file
// is read, since metadata sits before the image data.

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function readIfd(view, tiffStart, offset, little) {
  const entries = {};
  if (tiffStart + offset + 2 > view.byteLength) return entries;
  const count = view.getUint16(tiffStart + offset, little);
  for (let i = 0; i < count; i++) {
    const p = tiffStart + offset + 2 + i * 12;
    if (p + 12 > view.byteLength) break;
    const tag = view.getUint16(p, little);
    const type = view.getUint16(p + 2, little);
    const n = view.getUint32(p + 4, little);
    const size = (TYPE_SIZE[type] || 1) * n;
    const valueAt = size <= 4 ? p + 8 : tiffStart + view.getUint32(p + 8, little);
    if (valueAt + size > view.byteLength) continue;
    entries[tag] = readValue(view, valueAt, type, n, little);
  }
  return entries;
}

function readValue(view, at, type, n, little) {
  const vals = [];
  for (let i = 0; i < n; i++) {
    switch (type) {
      case 1: case 7: vals.push(view.getUint8(at + i)); break;
      case 2: vals.push(view.getUint8(at + i)); break;
      case 3: vals.push(view.getUint16(at + i * 2, little)); break;
      case 4: vals.push(view.getUint32(at + i * 4, little)); break;
      case 9: vals.push(view.getInt32(at + i * 4, little)); break;
      case 5: {
        const num = view.getUint32(at + i * 8, little), den = view.getUint32(at + i * 8 + 4, little);
        vals.push(den ? num / den : 0);
        break;
      }
      case 10: {
        const num = view.getInt32(at + i * 8, little), den = view.getInt32(at + i * 8 + 4, little);
        vals.push(den ? num / den : 0);
        break;
      }
      default: vals.push(null);
    }
  }
  if (type === 2) return String.fromCharCode(...vals).replace(/\0+$/, "").trim();
  return n === 1 ? vals[0] : vals;
}

function dmsToDeg(dms, ref) {
  if (!Array.isArray(dms) || dms.length < 3) return null;
  const deg = dms[0] + dms[1] / 60 + dms[2] / 3600;
  if (!Number.isFinite(deg)) return null;
  return ref === "S" || ref === "W" ? -deg : deg;
}

function parseTiff(view, start) {
  const order = view.getUint16(start);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return {};
  const ifd0 = readIfd(view, start, view.getUint32(start + 4, little), little);
  const exif = ifd0[0x8769] ? readIfd(view, start, ifd0[0x8769], little) : {};
  const gps = ifd0[0x8825] ? readIfd(view, start, ifd0[0x8825], little) : {};
  const out = { make: ifd0[0x010f] || null, model: ifd0[0x0110] || null };
  const lat = dmsToDeg(gps[2], gps[1]);
  const lon = dmsToDeg(gps[4], gps[3]);
  if (lat !== null && lon !== null && !(lat === 0 && lon === 0)) {
    out.lat = lat; out.lon = lon;
  }
  if (typeof gps[6] === "number") out.altitude = gps[5] === 1 ? -gps[6] : gps[6];
  const dt = exif[0x9003] || exif[0x9004] || ifd0[0x0132];
  if (typeof dt === "string") {
    const m = dt.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (m) out.takenAt = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  }
  if (exif[0xa002] && exif[0xa003]) { out.width = exif[0xa002]; out.height = exif[0xa003]; }
  return out;
}

function xmpNumber(xmp, name) {
  const re = new RegExp(`drone-dji:${name}\\s*=\\s*"([+-]?[0-9.]+)"|<drone-dji:${name}>\\s*([+-]?[0-9.]+)\\s*<`);
  const m = xmp.match(re);
  if (!m) return null;
  const v = parseFloat(m[1] ?? m[2]);
  return Number.isFinite(v) ? v : null;
}

function parseXmp(text) {
  const out = {};
  const rel = xmpNumber(text, "RelativeAltitude");
  if (rel !== null) out.relAltitude = rel;
  const abs = xmpNumber(text, "AbsoluteAltitude");
  if (abs !== null) out.absAltitude = abs;
  const pitch = xmpNumber(text, "GimbalPitchDegree");
  if (pitch !== null) out.gimbalPitch = pitch;
  const yaw = xmpNumber(text, "GimbalYawDegree") ?? xmpNumber(text, "FlightYawDegree");
  if (yaw !== null) out.gimbalYaw = yaw;
  const lat = xmpNumber(text, "GpsLatitude") ?? xmpNumber(text, "GpsLatitudeDegree");
  const lon = xmpNumber(text, "GpsLongitude") ?? xmpNumber(text, "GpsLongtitude");
  if (lat !== null && lon !== null && !(lat === 0 && lon === 0)) { out.xmpLat = lat; out.xmpLon = lon; }
  return out;
}

// buffer: ArrayBuffer holding at least the start of a JPEG file.
export function readJpegMeta(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return {};
  let meta = {};
  let p = 2;
  while (p + 4 <= view.byteLength) {
    if (view.getUint8(p) !== 0xff) break;
    const marker = view.getUint8(p + 1);
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { p += 2; continue; }
    if (marker === 0xda || marker === 0xd9) break; // image data starts: no more metadata
    const len = view.getUint16(p + 2);
    const segStart = p + 4, segEnd = Math.min(view.byteLength, p + 2 + len);
    if (marker === 0xe1 && segEnd - segStart > 6) {
      const head = String.fromCharCode(...new Uint8Array(buffer, segStart, Math.min(29, segEnd - segStart)));
      if (head.startsWith("Exif\0\0")) {
        meta = { ...meta, ...parseTiff(view, segStart + 6) };
      } else if (head.startsWith("http://ns.adobe.com/xap/1.0/")) {
        const text = new TextDecoder("utf-8").decode(new Uint8Array(buffer, segStart, segEnd - segStart));
        meta = { ...meta, ...parseXmp(text) };
      }
    }
    p += 2 + len;
  }
  if (meta.lat === undefined && meta.xmpLat !== undefined) { meta.lat = meta.xmpLat; meta.lon = meta.xmpLon; }
  delete meta.xmpLat; delete meta.xmpLon;
  return meta;
}

// Browser helper: reads just the first 512 KB of a File/Blob.
export async function readFileMeta(file) {
  try {
    const buf = await file.slice(0, 512 * 1024).arrayBuffer();
    return readJpegMeta(buf);
  } catch {
    return {};
  }
}
