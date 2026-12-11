// GPS helpers: distance, batch centre, matching a batch to a project, and pairing
// photos from two flights that were taken from the same spot.

const R = 6371008.8; // mean Earth radius, metres

export function distanceM(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function hasGps(p) {
  return p && Number.isFinite(p.lat) && Number.isFinite(p.lon);
}

// Median of latitudes and longitudes: robust to one stray photo taken on the
// drive in.
export function batchCentre(points) {
  const pts = points.filter(hasGps);
  if (!pts.length) return null;
  const med = (arr) => { const a = [...arr].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  return { lat: med(pts.map((p) => p.lat)), lon: med(pts.map((p) => p.lon)), count: pts.length };
}

// A project counts as a match when the batch centre is within its geofence radius
// (default 250 m) plus a margin for a wide mapping flight. Projects without a map
// pin (lat/lon 0 or missing) are skipped, since there's nothing to measure from.
export function matchSiteByGps(points, sites, { marginM = 150 } = {}) {
  const centre = batchCentre(points);
  if (!centre) return { centre: null, best: null, matched: false };
  let best = null;
  for (const s of sites) {
    if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon) || (s.lat === 0 && s.lon === 0)) continue;
    const d = distanceM(centre.lat, centre.lon, s.lat, s.lon);
    if (!best || d < best.distanceM) best = { site: s, distanceM: d };
  }
  if (!best) return { centre, best: null, matched: false };
  const radius = (best.site.geofenceRadiusM || 250) + marginM;
  return { centre, best, matched: best.distanceM <= radius };
}

function angleDiff(a, b) {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

// Greedily pairs each photo in A with the closest unused photo in B taken from
// roughly the same place (within maxDistM) and pointing roughly the same way (when
// both have a gimbal heading). Returns [{ a, b, distanceM }] using array indices.
export function pairByGps(photosA, photosB, { maxDistM = 40, maxYawDeg = 45 } = {}) {
  const cands = [];
  photosA.forEach((pa, i) => {
    if (!hasGps(pa)) return;
    photosB.forEach((pb, j) => {
      if (!hasGps(pb)) return;
      const d = distanceM(pa.lat, pa.lon, pb.lat, pb.lon);
      if (d > maxDistM) return;
      let cost = d;
      if (Number.isFinite(pa.gimbalYaw) && Number.isFinite(pb.gimbalYaw)) {
        const yd = angleDiff(pa.gimbalYaw, pb.gimbalYaw);
        if (yd > maxYawDeg) return;
        cost += yd * 0.3;
      }
      if (Number.isFinite(pa.relAltitude) && Number.isFinite(pb.relAltitude)) cost += Math.abs(pa.relAltitude - pb.relAltitude) * 0.5;
      cands.push({ a: i, b: j, distanceM: d, cost });
    });
  });
  cands.sort((x, y) => x.cost - y.cost);
  const usedA = new Set(), usedB = new Set(), pairs = [];
  for (const c of cands) {
    if (usedA.has(c.a) || usedB.has(c.b)) continue;
    usedA.add(c.a); usedB.add(c.b);
    pairs.push(c);
  }
  return pairs.sort((x, y) => x.a - y.a);
}

export function formatDistance(m) {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}
