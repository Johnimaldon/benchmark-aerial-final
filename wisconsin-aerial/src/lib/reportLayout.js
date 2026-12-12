// The layout of a project's PDF report: which pictures head it and fill its body,
// text boxes, GC or partner logos, and formatting. One layout per project, kept with
// the project (browser storage, project files and the cloud).
//
// The body is an ordered list of blocks. Built-in blocks fill themselves from the
// project (figures, notes, comparison, captures, markup, measurements); text and
// picture blocks hold what the pilot wrote or chose. A project with no saved layout
// gets the default for its type, which matches the standard report.

export const LAYOUT_VERSION = 1;

export const BLOCK_TYPES = {
  stats: { label: "Key figures", modes: ["construction", "oneTime"] },
  summary: { label: "Site summary and notes", modes: ["construction", "oneTime"] },
  comparison: { label: "Before and after comparison", modes: ["construction"] },
  hero: { label: "Main picture", modes: ["oneTime"] },
  flights: { label: "All flight captures", modes: ["construction"] },
  gallery: { label: "Pictures", modes: ["construction", "oneTime", "realEstate"] },
  listing: { label: "Listing description", modes: ["realEstate"] },
  markup: { label: "Notes and issues on the map", modes: ["construction", "oneTime"] },
  measurements: { label: "Measurements", modes: ["construction", "oneTime"] },
  text: { label: "Text box", modes: ["construction", "oneTime", "realEstate"] },
  image: { label: "Picture", modes: ["construction", "oneTime", "realEstate"] },
};

export const ACCENTS = [
  { id: "#1C64D6", label: "Wisconsin Aerial blue" },
  { id: "#0F766E", label: "Teal" },
  { id: "#B45309", label: "Amber" },
  { id: "#B91C1C", label: "Red" },
  { id: "#334155", label: "Slate" },
  { id: "#15803D", label: "Green" },
];

export const FONTS = [
  { id: "modern", label: "Modern", display: "'Bricolage Grotesque', system-ui, sans-serif", body: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { id: "classic", label: "Classic serif", display: "Georgia, 'Times New Roman', serif", body: "Georgia, 'Times New Roman', serif" },
  { id: "clean", label: "Clean sans", display: "'Helvetica Neue', Arial, sans-serif", body: "'Helvetica Neue', Arial, sans-serif" },
];

export const TEXT_SCALES = [
  { id: "small", label: "Small", factor: 0.9 },
  { id: "normal", label: "Normal", factor: 1 },
  { id: "large", label: "Large", factor: 1.15 },
];

export const SUBTITLES = {
  construction: { subtitle: "SITE PROGRESS REPORT", tagline: "PRECISION WEEK-OVER-WEEK DOCUMENTATION" },
  oneTime: { subtitle: "SITE CAPTURE REPORT", tagline: "" },
  realEstate: { subtitle: "AERIAL LISTING PACKAGE", tagline: "DRAFT — VERIFY BEFORE PUBLISHING" },
};

export const MAX_LOGOS = 4;

function normMode(mode) {
  return mode === "realEstate" || mode === "oneTime" ? mode : "construction";
}

let seq = 0;
export function blockId(type) {
  seq += 1;
  return `${type}-${Date.now().toString(36)}-${seq}`;
}

export function newBlock(type, extra = {}) {
  const base = { id: blockId(type), type, hidden: false };
  if (type === "text") return { ...base, title: "", body: "", style: "plain", ...extra };
  if (type === "image") return { ...base, image: null, caption: "", size: "full", ...extra };
  if (type === "gallery") return { ...base, title: "", source: "auto", images: [], captions: {}, ...extra };
  if (type === "markup") return { ...base, title: "", showMap: true, includeResolved: true, ...extra };
  return { ...base, ...extra };
}

export function defaultBlocks(mode) {
  const m = normMode(mode);
  if (m === "realEstate") return [newBlock("gallery", { title: "Aerial photos" }), newBlock("listing")];
  if (m === "oneTime") {
    return [newBlock("stats"), newBlock("summary"), newBlock("hero"),
      newBlock("gallery", { title: "More from this capture" }), newBlock("markup"), newBlock("measurements")];
  }
  return [newBlock("stats"), newBlock("summary"), newBlock("comparison"), newBlock("flights"),
    newBlock("markup"), newBlock("measurements")];
}

export function defaultLayout(mode) {
  return {
    version: LAYOUT_VERSION,
    header: { banner: true, coverImage: null, title: "", subtitle: "", showPreparedFor: true, showAddress: true },
    logos: [],
    style: { accent: ACCENTS[0].id, font: "modern", textScale: "normal", columns: 3, imageFit: "crop", margins: "normal" },
    footer: { note: "" },
    blocks: defaultBlocks(mode),
  };
}

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
const isImageDataUrl = (u) => typeof u === "string" && /^data:image\/(png|jpeg|webp|gif|svg\+xml);/.test(u) && u.length < 1.5e6;

function cleanBlock(b, mode) {
  if (!b || typeof b !== "object" || !BLOCK_TYPES[b.type]) return null;
  if (!BLOCK_TYPES[b.type].modes.includes(mode)) return null;
  const base = { id: str(b.id, 80) || blockId(b.type), type: b.type, hidden: !!b.hidden };
  switch (b.type) {
    case "text":
      return { ...base, title: str(b.title, 200), body: str(b.body, 8000), style: oneOf(b.style, ["plain", "callout"], "plain") };
    case "image":
      return { ...base, image: str(b.image, 300) || null, caption: str(b.caption, 400), size: oneOf(b.size, ["full", "half"], "full") };
    case "gallery": {
      const images = (Array.isArray(b.images) ? b.images : []).filter((k) => typeof k === "string").slice(0, 200);
      const captions = {};
      for (const k of images) if (typeof b.captions?.[k] === "string") captions[k] = b.captions[k].slice(0, 300);
      return { ...base, title: str(b.title, 200), source: oneOf(b.source, ["auto", "chosen"], "auto"), images, captions };
    }
    case "markup":
      return { ...base, title: str(b.title, 200), showMap: b.showMap !== false, includeResolved: b.includeResolved !== false };
    default:
      return base;
  }
}

// Fills in anything missing and drops anything that doesn't belong, so a layout read
// from a file or an older version always renders.
export function normalizeLayout(layout, mode) {
  const m = normMode(mode);
  const d = defaultLayout(m);
  if (!layout || typeof layout !== "object") return d;
  const h = layout.header || {};
  const s = layout.style || {};
  const blocks = Array.isArray(layout.blocks)
    ? layout.blocks.map((b) => cleanBlock(b, m)).filter(Boolean)
    : d.blocks;
  const seen = new Set();
  const uniqueBlocks = blocks.map((b) => {
    if (!seen.has(b.id)) { seen.add(b.id); return b; }
    const id = blockId(b.type); seen.add(id); return { ...b, id };
  });
  return {
    version: LAYOUT_VERSION,
    header: {
      banner: h.banner !== false,
      coverImage: str(h.coverImage, 300) || null,
      title: str(h.title, 200),
      subtitle: str(h.subtitle, 120),
      showPreparedFor: h.showPreparedFor !== false,
      showAddress: h.showAddress !== false,
    },
    logos: (Array.isArray(layout.logos) ? layout.logos : [])
      .filter((l) => l && isImageDataUrl(l.dataUrl))
      .slice(0, MAX_LOGOS)
      .map((l) => ({ id: str(l.id, 80) || blockId("logo"), dataUrl: l.dataUrl, name: str(l.name, 120) })),
    style: {
      accent: /^#[0-9a-fA-F]{6}$/.test(s.accent || "") ? s.accent : d.style.accent,
      font: oneOf(s.font, FONTS.map((f) => f.id), "modern"),
      textScale: oneOf(s.textScale, TEXT_SCALES.map((t) => t.id), "normal"),
      columns: s.columns === 2 ? 2 : 3,
      imageFit: oneOf(s.imageFit, ["crop", "whole"], "crop"),
      margins: oneOf(s.margins, ["normal", "narrow"], "normal"),
    },
    footer: { note: str(layout.footer?.note, 400) },
    blocks: uniqueBlocks,
  };
}

export function isDefaultLayout(layout) {
  return !layout;
}

export function remapLayout(layout, remap) {
  if (!layout || typeof layout !== "object") return layout;
  const r = (k) => (typeof k === "string" ? remap(k) : k);
  return {
    ...layout,
    header: layout.header ? { ...layout.header, coverImage: r(layout.header.coverImage) } : layout.header,
    blocks: (layout.blocks || []).map((b) => {
      if (b?.type === "image") return { ...b, image: r(b.image) };
      if (b?.type === "gallery") {
        const captions = {};
        for (const [k, v] of Object.entries(b.captions || {})) captions[r(k)] = v;
        return { ...b, images: (b.images || []).map(r), captions };
      }
      return b;
    }),
  };
}
