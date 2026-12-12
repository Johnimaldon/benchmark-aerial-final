// Markup on project images: pins with a note and an issue tag, and saved distance
// and area measurements. Clients see the ones marked for them and can comment.
//
// Shape kept in the app (local storage, project files and, mapped from tables, the
// cloud):
//   { id, imageKey, kind: "pin" | "distance" | "area", points: [[x, y], ...] (0 to 1),
//     title, note, tag, status: "open" | "resolved", clientVisible, createdAt, updatedAt,
//     comments: [{ id, role: "pilot" | "client", name, body, at }] }

export const TAGS = [
  { id: "issue", label: "Issue", color: "#E5484D" },
  { id: "safety", label: "Safety", color: "#F76B15" },
  { id: "quality", label: "Quality", color: "#B8860B" },
  { id: "progress", label: "Progress", color: "#1C9A5B" },
  { id: "question", label: "Question", color: "#8E4EC6" },
  { id: "note", label: "Note", color: "#1C64D6" },
];

export const MEASURE_COLOR = "#0EA5B7";

export function tagInfo(id) {
  return TAGS.find((t) => t.id === id) || TAGS[TAGS.length - 1];
}

export function annotationColor(a) {
  return a.kind === "pin" ? tagInfo(a.tag).color : MEASURE_COLOR;
}

export function newId(prefix = "a") {
  const rand = (typeof crypto !== "undefined" && crypto.randomUUID)
    ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

const KINDS = ["pin", "distance", "area"];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanPoints(points, kind) {
  if (!Array.isArray(points)) return null;
  const out = points
    .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .slice(0, 200)
    .map((p) => [clamp01(p[0]), clamp01(p[1])]);
  const min = kind === "pin" ? 1 : kind === "distance" ? 2 : 3;
  return out.length >= min ? out : null;
}

function cleanComment(c) {
  if (!c || typeof c !== "object") return null;
  const body = str(c.body, 2000).trim();
  if (!body) return null;
  return {
    id: str(c.id, 80) || newId("c"),
    role: c.role === "client" ? "client" : "pilot",
    name: str(c.name, 80),
    body,
    at: str(c.at, 40) || new Date().toISOString(),
  };
}

// Keeps only well-formed annotations. Used on anything read from a file or the cloud.
export function cleanAnnotation(a) {
  if (!a || typeof a !== "object" || !KINDS.includes(a.kind)) return null;
  const points = cleanPoints(a.points, a.kind);
  if (!points || typeof a.imageKey !== "string" || !a.imageKey) return null;
  return {
    id: str(a.id, 80) || newId(),
    imageKey: a.imageKey.slice(0, 300),
    kind: a.kind,
    points,
    title: str(a.title, 120),
    note: str(a.note, 4000),
    tag: TAGS.some((t) => t.id === a.tag) ? a.tag : (a.kind === "pin" ? "note" : "note"),
    status: a.status === "resolved" ? "resolved" : "open",
    clientVisible: a.clientVisible !== false,
    createdAt: str(a.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(a.updatedAt, 40) || str(a.createdAt, 40) || new Date().toISOString(),
    comments: (Array.isArray(a.comments) ? a.comments : []).map(cleanComment).filter(Boolean).slice(0, 500),
  };
}

export function cleanAnnotations(list) {
  return (Array.isArray(list) ? list : []).map(cleanAnnotation).filter(Boolean).slice(0, 2000);
}

export function forClient(list) {
  return (list || []).filter((a) => a.clientVisible !== false);
}

// Image keys start with the flight's id; a project imported as a copy gets new flight
// ids, so its markup, scales and report picture choices are pointed at the new ones.
export function remapKey(key, idMap) {
  if (typeof key !== "string") return key;
  const i = key.indexOf("|");
  if (i < 0) return key;
  const flight = key.slice(0, i);
  return idMap.has(flight) ? `${idMap.get(flight)}${key.slice(i)}` : key;
}

export function remapAnnotations(list, idMap) {
  return (list || []).map((a) => ({ ...a, imageKey: remapKey(a.imageKey, idMap) }));
}

export function remapScales(scales, idMap) {
  const out = {};
  for (const [k, v] of Object.entries(scales || {})) out[remapKey(k, idMap)] = v;
  return out;
}

// Scales read from a file or the cloud: only plain numbers survive.
export function cleanScales(scales) {
  const out = {};
  if (!scales || typeof scales !== "object") return out;
  for (const [k, s] of Object.entries(scales)) {
    if (!s || typeof s !== "object") continue;
    if (!(s.groundWidthM > 0) || !(s.aspect > 0) || !["known", "height", "gsd"].includes(s.method)) continue;
    const d = s.detail && typeof s.detail === "object" ? s.detail : {};
    const detail = {};
    for (const [dk, dv] of Object.entries(d)) {
      if (typeof dv === "number" && Number.isFinite(dv)) detail[dk] = dv;
      else if (typeof dv === "boolean") detail[dk] = dv;
      else if (typeof dv === "string") detail[dk] = dv.slice(0, 120);
      else if (dk === "points") detail.points = cleanPoints(dv, "distance");
    }
    out[String(k).slice(0, 300)] = {
      method: s.method, groundWidthM: s.groundWidthM, aspect: s.aspect, detail,
      setAt: typeof s.setAt === "string" ? s.setAt.slice(0, 40) : null,
    };
  }
  return out;
}

export function countOpenIssues(list) {
  return (list || []).filter((a) => a.kind === "pin" && a.status !== "resolved").length;
}
