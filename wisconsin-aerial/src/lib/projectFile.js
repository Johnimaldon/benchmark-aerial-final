// Project files: one project, with its flights, photos, orthos and notes, saved as
// a single file. This is the free way to move a project between devices (or hand
// it to a client) when cloud sync isn't set up, and a backup when it is.
//
// Every image and video is embedded in the file, so it opens with no account and
// no internet connection beyond loading the portal itself.

import { cleanAnnotations, cleanScales, remapAnnotations, remapScales, remapKey, newId as newMarkId } from "./annotations.js";
import { normalizeLayout, remapLayout } from "./reportLayout.js";

export const PROJECT_FILE_FORMAT = "wisconsin-aerial-project";
export const PROJECT_FILE_VERSION = 1;
export const PROJECT_FILE_EXT = ".waproject.json";

async function toDataUrl(src) {
  if (!src || typeof src !== "string") return src;
  if (src.startsWith("data:")) return src;
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Couldn't download a photo to include in the file (${res.status}).`);
  const blob = await res.blob();
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error("Couldn't read a photo to include in the file."));
    r.readAsDataURL(blob);
  });
}

async function embedList(items, key) {
  const out = [];
  for (const it of items || []) {
    const { path, ...rest } = it;
    out.push({ ...rest, [key]: await toDataUrl(it[key]) });
  }
  return out;
}

// Builds the file contents for one project. Photos stored in the cloud are
// downloaded and embedded, so this can take a little while on a big project.
export async function buildProjectFile(site, onProgress) {
  const { icon, ...rest } = site;
  const weeks = site._weeks || [];
  const outWeeks = [];
  for (let i = 0; i < weeks.length; i++) {
    onProgress?.(i, weeks.length);
    const w = weeks[i];
    const photos = await embedList(w.photos, "dataUrl");
    const media = await embedList(w.media, "url");
    // The flight's cover image: reuse its first photo when it is the same picture.
    const dataUrl = w.dataUrl && photos[0] && w.dataUrl === w.photos?.[0]?.dataUrl
      ? photos[0].dataUrl
      : await toDataUrl(w.dataUrl);
    outWeeks.push({ ...w, photos, media, dataUrl });
  }
  onProgress?.(weeks.length, weeks.length);
  const listing = rest.listing
    ? { ...rest.listing, photos: await embedList(rest.listing.photos, "dataUrl") }
    : rest.listing;
  return {
    format: PROJECT_FILE_FORMAT,
    version: PROJECT_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    site: { ...rest, listing, _weeks: outWeeks },
  };
}

export function projectFileName(site, date = new Date()) {
  const day = date.toISOString().slice(0, 10);
  const base = String(site.id || site.name || "project").replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "project";
  return `${base}-${day}${PROJECT_FILE_EXT}`;
}

export function downloadJson(obj, fileName) {
  const blob = new Blob([JSON.stringify(obj)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return blob.size;
}

// Checks a parsed project file and returns its project, or throws with a reason a
// person can act on. Only data: URLs are accepted for images, so opening a file
// never makes the browser fetch anything from elsewhere.
export function readProjectFile(parsed) {
  if (!parsed || parsed.format !== PROJECT_FILE_FORMAT || !parsed.site) {
    throw new Error("That isn't a Wisconsin Aerial project file.");
  }
  if (typeof parsed.version !== "number" || parsed.version > PROJECT_FILE_VERSION) {
    throw new Error("This project file was made by a newer version of the portal. Reload the page and try again.");
  }
  const s = parsed.site;
  if (typeof s.id !== "string" || typeof s.name !== "string" || !Array.isArray(s._weeks)) {
    throw new Error("This project file is incomplete or damaged.");
  }
  const safe = (u) => (typeof u === "string" && u.startsWith("data:") ? u : undefined);
  const cleanList = (items, key) => (Array.isArray(items) ? items : [])
    .filter((it) => it && typeof it === "object")
    .map(({ path, ...it }) => ({ ...it, [key]: safe(it[key]) }))
    .filter((it) => it[key]);
  const weeks = s._weeks.filter((w) => w && typeof w === "object").map((w) => ({
    ...w,
    photos: cleanList(w.photos, "dataUrl"),
    media: cleanList(w.media, "url"),
    dataUrl: safe(w.dataUrl),
  }));
  const listing = s.listing && typeof s.listing === "object"
    ? { ...s.listing, photos: cleanList(s.listing.photos, "dataUrl") }
    : s.listing ?? null;
  return {
    ...s,
    listing,
    _weeks: weeks,
    annotations: cleanAnnotations(s.annotations),
    scales: cleanScales(s.scales),
    report: s.report && typeof s.report === "object" ? normalizeLayout(s.report, s.mode) : null,
    exportedAt: parsed.exportedAt || null,
  };
}

export async function parseProjectFile(file) {
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("That file couldn't be read as a project file.");
  }
  return readProjectFile(parsed);
}

// Gives an imported project (and its flights) new ids so it can sit beside an
// existing copy without either overwriting the other.
export function asCopy(site, newId, newAccessCode) {
  const stamp = Date.now().toString(36);
  const weeks = site._weeks || [];
  const newIds = weeks.map((_, i) => `${newId}-flight-${stamp}-${i}`);
  const idMap = new Map(weeks.map((w, i) => [w.id, newIds[i]]).filter(([old]) => old));
  // Markup, scales and report pictures point at flights by id (or "n<number>" for
  // flights saved before ids existed), so they follow the renamed flights.
  const keyMap = new Map(idMap);
  weeks.forEach((w, i) => { if (!w.id && w.n != null) keyMap.set(`n${w.n}`, newIds[i]); });
  const annotations = remapAnnotations(site.annotations, keyMap)
    .map((a) => ({ ...a, id: newMarkId("a"), comments: (a.comments || []).map((c) => ({ ...c, id: newMarkId("c") })) }));
  return {
    ...site,
    annotations,
    scales: remapScales(site.scales, keyMap),
    report: site.report ? remapLayout(site.report, (k) => remapKey(k, keyMap)) : site.report,
    id: newId,
    name: `${site.name} (imported)`,
    accessCode: newAccessCode,
    _weeks: weeks.map((w, i) => ({
      ...w,
      id: newIds[i],
      // Keep each photo's stored comparison pointing at the renamed earlier flight.
      photos: (w.photos || []).map((p) => (p.compare?.flightId && idMap.has(p.compare.flightId)
        ? { ...p, compare: { ...p.compare, flightId: idMap.get(p.compare.flightId) } }
        : p)),
    })),
  };
}
