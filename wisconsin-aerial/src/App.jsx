import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Plane, Radar, Layers, SlidersHorizontal, Columns, Upload, CheckCircle2,
  Circle, ChevronRight, MapPin, Calendar, TrendingUp,
  ArrowLeftRight, Building2, X, Loader2, ImagePlus, ArrowLeft, Home,
  Share2, Copy, Check, ShieldCheck, LogOut, Satellite, FolderInput,
  Images, Compass, Clock, ChevronDown, Download, FileText,
  Lock, KeyRound, Settings, Trash2, Plus, Pencil, RefreshCw, ShieldAlert,
  Factory, Warehouse, TreePine, Eye, EyeOff, AlertCircle, UserCog,
  Sparkles, Video, Image as ImageIcon, ScrollText, Mail, FileUp, HardDrive,
  ChevronLeft, ZoomIn, ZoomOut, Maximize2, UserPlus
} from "lucide-react";
import { isSupabaseConfigured } from "./lib/supabaseClient";
import reportBanner from "./assets/wisconsin-aerial-banner.png";
import * as db from "./lib/data";
import { signInOperator, signOutOperator, getOperatorSession, onOperatorAuthChange } from "./lib/auth";
import { compareImages, makeWorkingCopy, thumbnailVector, thumbDistance } from "./lib/compare";
import { readFileMeta } from "./lib/exif";
import { photoListIsComplete, guessFileRole } from "./lib/capture";
import { matchSiteByGps, pairByGps, hasGps, formatDistance, batchCentre } from "./lib/geo";
import { loadLocalSites, saveLocalSites, requestPersistentStorage } from "./lib/localStore";
import { buildProjectFile, projectFileName, downloadJson, parseProjectFile, asCopy, PROJECT_FILE_EXT } from "./lib/projectFile";

/* ------------------------------------------------------------------ */
/*  Tokens                                                              */
/* ------------------------------------------------------------------ */
const C = {
  bg: "#F3F8FE",
  panel: "#FFFFFF",
  panel2: "#EDF4FC",
  line: "#DCE7F5",
  cyan: "#1C64D6",
  cyanDim: "#BBD6F7",
  skySoft: "#7EC1FA",
  orange: "#FF5D2E",
  text: "#121826",
  muted: "#5B6672",
  faint: "#8B96A3",
  ok: "#1C9A5B",
  onAccent: "#FFFFFF",
};

/* ------------------------------------------------------------------ */
/*  Icon registry — lets project icons round-trip through localStorage */
/* ------------------------------------------------------------------ */
const ICON_MAP = { Building2, Home, MapPin, Factory, Warehouse, TreePine };
const ICON_OPTIONS = Object.keys(ICON_MAP);
function resolveIcon(iconKey) {
  return ICON_MAP[iconKey] || Building2;
}

const FONTS = `
@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');

.font-display { font-family: 'Bricolage Grotesque', system-ui, sans-serif; letter-spacing: -0.015em; }
.font-body { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }
.font-mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }

@keyframes fadeInUp {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes glowPulse {
  0%, 100% { opacity: 0.5; transform: scale(1); }
  50% { opacity: 1; transform: scale(1.15); }
}
@keyframes driftGlow {
  0% { transform: translate(0,0) scale(1); }
  50% { transform: translate(3%, -4%) scale(1.08); }
  100% { transform: translate(0,0) scale(1); }
}

.fade-in-up { animation: fadeInUp 0.55s cubic-bezier(0.16,1,0.3,1) both; }
.card-lift {
  transition: transform 0.35s cubic-bezier(0.16,1,0.3,1),
              box-shadow 0.35s cubic-bezier(0.16,1,0.3,1),
              border-color 0.35s ease;
}
.card-lift:hover {
  transform: translateY(-4px);
  box-shadow: 0 18px 36px -18px rgba(18,24,38,0.18), 0 0 0 1px rgba(28,100,214,0.18);
  border-color: rgba(28,100,214,0.3) !important;
}
.btn-modern {
  transition: transform 0.2s cubic-bezier(0.16,1,0.3,1), filter 0.2s ease, box-shadow 0.2s ease;
}
.btn-modern:hover { filter: brightness(1.1); }
.btn-modern:active { transform: scale(0.96); }

.glass {
  backdrop-filter: blur(18px) saturate(150%);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
}
.ambient-glow { animation: driftGlow 16s ease-in-out infinite; }
.live-dot { animation: glowPulse 2.4s ease-in-out infinite; }

.nav-underline {
  position: relative;
  overflow: hidden;
}
.nav-underline::after {
  content: "";
  position: absolute;
  left: 0; bottom: 0;
  height: 2px; width: 100%;
  background: linear-gradient(90deg, #7EC1FA, #1C64D6);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.3s cubic-bezier(0.16,1,0.3,1);
}
.nav-underline.is-active::after { transform: scaleX(1); }

@media (prefers-reduced-motion: reduce) {
  .fade-in-up, .card-lift, .btn-modern, .ambient-glow, .live-dot, .nav-underline::after {
    animation: none !important;
    transition: none !important;
  }
}

#print-root { display: none; }
@media print {
  @page { margin: 10mm; }
  html, body { background: #FFFFFF !important; height: auto !important; overflow: visible !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  /* "Download PDF" copies the report into #print-root at the top of the page and
     hides everything else, so nothing around it can cut the report to one page. */
  body.printing > *:not(#print-root) { display: none !important; }
  body.printing #print-root { display: block; }
  #print-root #printable-report { border-radius: 0 !important; overflow: visible !important; }
  #print-root img { break-inside: avoid; page-break-inside: avoid; max-height: 235mm; object-fit: contain; }
  .print-keep { break-inside: avoid; page-break-inside: avoid; }
  /* Fallback for Ctrl+P / Cmd+P without the button. */
  body:not(.printing) * { visibility: hidden; }
  body:not(.printing) #printable-report, body:not(.printing) #printable-report * { visibility: visible; }
  body:not(.printing) #printable-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; overflow: visible !important; }
  .no-print { display: none !important; }
}
`;

/* ------------------------------------------------------------------ */
/*  Seeded RNG                                                          */
/* ------------------------------------------------------------------ */
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/*  Site data — projects are created from scratch via Admin controls;   */
/*  there is no seeded demo data                                       */
/* ------------------------------------------------------------------ */
const W = 480, H = 300;

/* ------------------------------------------------------------------ */
/*  Access control & persistence — everything below runs client-side    */
/*  only (no backend), so localStorage is the source of truth for       */
/*  admin-edited project data and the current session.                  */
/* ------------------------------------------------------------------ */
const STORAGE_KEY_SESSION = "wisconsin-aerial:session";
const STORAGE_KEY_IMPORT_STATE = "wisconsin-aerial:cloud-import";

// { [siteId]: "started" | "done" } for browser-only projects uploaded to the cloud.
function loadImportState() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY_IMPORT_STATE) || "{}"); } catch { return {}; }
}

function setImportState(id, state) {
  try { localStorage.setItem(STORAGE_KEY_IMPORT_STATE, JSON.stringify({ ...loadImportState(), [id]: state })); } catch {}
}

async function pendingLocalImports(cloudSites) {
  const cloudIds = new Set(cloudSites.map((s) => s.id));
  const state = loadImportState();
  const local = (await loadLocalSites().catch(() => null)) || [];
  return local.map(hydrateSite).filter((s) =>
    state[s.id] !== "done" && (!cloudIds.has(s.id) || state[s.id] === "started"));
}

// Plain-language message for a failed cloud call. A free Supabase project is
// paused after a week without use, and then every call fails to connect.
function friendlyCloudError(err, fallback) {
  const msg = String(err?.message || err || "");
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return "Couldn't reach cloud storage. If the free Supabase project was paused after a week without use, restore it from the Supabase dashboard and reload.";
  }
  return msg || fallback;
}

function defaultAccessCode(seed) {
  return Math.abs(hashStr(seed + "-access")).toString(36).slice(0, 6).toUpperCase();
}

function generateAccessCode(seed) {
  return Math.abs(hashStr(seed + "-" + Date.now() + "-" + Math.random())).toString(36).slice(0, 6).toUpperCase();
}

function slugify(name) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-+|-+$)/g, "") || "project";
}

function uniqueId(base, existingIds) {
  let id = base, n = 2;
  while (existingIds.includes(id)) { id = `${base}-${n}`; n++; }
  return id;
}

function formatShortDate(date = new Date()) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function generateFlightId(siteId) {
  return `${siteId}-flight-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// Flights ingested before capturedAt existed only have the "Jan 5"-style display
// string. This recovers a real, sortable date from it by assuming it refers to the
// most recent occurrence of that month/day that isn't in the future — true for any
// project under a year old, which covers the week-over-week tracking use case.
function guessFullDate(shortDateStr) {
  if (!shortDateStr) return new Date(0);
  const now = new Date();
  const guess = new Date(`${shortDateStr} ${now.getFullYear()}`);
  if (isNaN(guess.getTime())) return new Date(0);
  if (guess.getTime() > now.getTime() + 86400000) guess.setFullYear(guess.getFullYear() - 1);
  return guess;
}

function weekSortTime(week) {
  if (week.capturedAt) return new Date(`${week.capturedAt}T00:00:00`).getTime();
  return guessFullDate(week.date).getTime();
}

// Lets a capture be ingested for a past date (backfilling flight history) and keeps
// week numbers matching true chronological order rather than upload order.
function renumberWeeksByDate(weeks) {
  // No secondary tiebreak on purpose: Array.prototype.sort is stable, and the new
  // capture is always appended last in `weeks` before sorting, so two captures
  // dated the same day keep that insertion order instead of the newest jumping
  // ahead because of its (meaningless, about-to-be-overwritten) placeholder n.
  return [...weeks]
    .sort((a, b) => weekSortTime(a) - weekSortTime(b))
    .map((w, i) => ({ ...w, n: i + 1 }));
}

// Drafts a narrative locally from the trades/week data already on hand — there is
// no backend in this build to safely hold an LLM API key, so this is a deterministic
// template fill rather than a live model call. Same site+week always drafts the same
// way, so re-generating is stable until the underlying data changes.
// "Concrete", "Concrete and framing", "Concrete, framing and roofing".
function listInWords(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function generateActivityNarrative(site, week) {
  const rng = mulberry32(hashStr(site.id + "-narrative-" + week.n));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const trades = week.trades && week.trades.length ? listInWords(week.trades) : null;

  const opener = pick([
    `Flight W${week.n} (${week.date}) documents`,
    `This week's capture at ${site.name} recorded`,
    `The ${week.date} flight over ${site.name} shows`,
  ]);
  const activity = trades
    ? `${trades.toLowerCase()} work`
    : `the site with no trade activity logged for this flight`;
  // Only states what the processing actually did for this flight (see
  // flightAnalysisSummary), never a blanket claim that imagery was aligned.
  const a = flightAnalysisSummary(week);
  let closer = "";
  if (a && a.alignedCount > 0) {
    closer = ` ${a.alignedCount} of ${a.total} photos were lined up with matching photos from the previous flight` +
      (a.medianPercent !== null ? `, and about ${a.medianPercent.toFixed(1)}% of the ground they share looks different.` : ".");
  } else if (a && a.total > 0) {
    closer = " These photos couldn't be lined up with the previous flight's photos, so no change figure is given for this flight.";
  }
  return `${opener} ${activity}.${closer}`;
}

// What the receiving engine measured when this flight came in: how many of its
// photos were lined up with a photo from the flight before it, and the median share
// of shared ground that changed. Returns null for flights processed before this
// existed, or when there was no earlier flight to compare against.
function flightAnalysisSummary(week) {
  const photos = (week.photos || []).filter((p) => p.compare);
  if (!photos.length) return null;
  const aligned = photos.filter((p) => p.compare.aligned && Number.isFinite(p.compare.percent));
  const sorted = aligned.map((p) => p.compare.percent).sort((x, y) => x - y);
  return {
    total: photos.length,
    alignedCount: aligned.length,
    medianPercent: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null,
    comparedToFlightId: photos[0].compare.flightId,
  };
}

// Latest change figure for a pair of consecutive flights: uses what was measured at
// ingest when it was measured against this same earlier flight; otherwise lines up
// the two flights' first matching photos now. Resolves to null when they can't be
// lined up (no figure is better than a wrong one).
async function changeBetweenFlights(prev, last) {
  const a = flightAnalysisSummary(last);
  if (a && prev.id && a.comparedToFlightId === prev.id) return a.medianPercent;
  const pairs = await pairWeekPhotos(prev, last);
  if (!pairs.length) return null;
  const r = await compareImages(pairs[0].a.dataUrl, pairs[0].b.dataUrl);
  return r.aligned ? r.percent : null;
}

// Fill-in-the-blanks starting point for an MLS description. It only fills in what
// the project actually records (type and address); everything the photos would have
// to show (lot features, nearby water or trails, surrounding land use) is left as a
// bracketed blank for the pilot to write from what they saw, so nothing is invented.
function generateMlsDescription(site) {
  return `This ${(site.type || "property").toLowerCase()} at ${site.address || site.name} offers [describe the lot: `
    + `clearing, tree cover, slope, frontage]. From the air, the parcel sits [describe nearby water, trails or parks, `
    + `with distances you've checked], with the surrounding area [describe neighboring land use]. `
    + `[Add anything else buyers should know.]`;
}

function hydrateSite(raw) {
  return { ...raw, icon: resolveIcon(raw.iconKey) };
}

function serializeSite(site) {
  const { icon, ...rest } = site;
  return rest;
}


function loadPersistedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSION);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && (parsed.role === "admin" || parsed.role === "client")) return parsed;
  } catch {}
  return { role: null, siteId: null };
}

function persistSession(session) {
  try {
    // A client viewing a project file has nothing to come back to after a reload.
    if (!session.role || session.fromFile) localStorage.removeItem(STORAGE_KEY_SESSION);
    else localStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(session));
  } catch {}
}

// Three kinds of project. "oneTime" (single visit) keeps its capture as a flight,
// exactly like a construction project, so it can be switched to ongoing progress
// monitoring later without moving anything.
const MODE_LABEL = { construction: "Construction", oneTime: "Single visit", realEstate: "Real estate" };
function normalizeMode(mode) {
  return mode === "realEstate" || mode === "oneTime" ? mode : "construction";
}
const isFlightMode = (mode) => normalizeMode(mode) !== "realEstate";

function makeNewProject({ name, address, client, type, iconKey, lat, lon, mode }, existingIds) {
  const id = uniqueId(slugify(name), existingIds);
  return {
    id,
    name,
    address,
    client,
    type,
    lat: Number(lat) || 0,
    lon: Number(lon) || 0,
    iconKey,
    icon: resolveIcon(iconKey),
    mode: normalizeMode(mode),
    accessCode: defaultAccessCode(id),
    clientAccessEnabled: true,
    _weeks: [],
    listing: { photos: [], capturedDate: null, description: "", descriptionMode: "manual" },
  };
}

function loadImageToCanvas(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const ctx = c.getContext("2d");
      const scale = Math.max(W / img.width, H / img.height);
      const sw = img.width * scale, sh = img.height * scale;
      ctx.drawImage(img, (W - sw) / 2, (H - sh) / 2, sw, sh);
      resolve(c);
    };
    img.src = dataUrl;
  });
}

function loadImageEl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function sceneCanvas(weekEntry) {
  return loadImageToCanvas(weekEntry.dataUrl);
}

// The photos a flight has to compare with: its full batch when it has one, else
// its single hero image (flights added before multi-photo batches).
function comparablePhotos(week) {
  if (photoListIsComplete(week)) return week.photos.filter((p) => p.dataUrl);
  return week.dataUrl ? [{ id: `${week.id || week.n}-hero`, dataUrl: week.dataUrl }] : [];
}

// Pairs each photo of the earlier flight with the photo of the later flight taken
// from the same spot. Uses GPS (and gimbal heading) when both flights have it; for
// photos without GPS, falls back to the closest-looking photo on small thumbnails.
async function pairWeekPhotos(weekA, weekB) {
  const pa = comparablePhotos(weekA), pb = comparablePhotos(weekB);
  if (!pa.length || !pb.length) return [];
  if (pa.some(hasGps) && pb.some(hasGps)) {
    const gps = pairByGps(pa, pb);
    if (gps.length) return gps.map((m) => ({ a: pa[m.a], b: pb[m.b], how: "gps", distanceM: m.distanceM }));
  }
  if (pa.length * pb.length > 400) {
    return pa.slice(0, pb.length).map((a, i) => ({ a, b: pb[i], how: "order" }));
  }
  const [ta, tb] = await Promise.all([
    Promise.all(pa.map((p) => thumbnailVector(p.dataUrl))),
    Promise.all(pb.map((p) => thumbnailVector(p.dataUrl))),
  ]);
  const cands = [];
  for (let i = 0; i < pa.length; i++) {
    for (let j = 0; j < pb.length; j++) cands.push({ i, j, d: thumbDistance(ta[i], tb[j]) });
  }
  cands.sort((x, y) => x.d - y.d);
  const usedA = new Set(), usedB = new Set(), out = [];
  for (const c of cands) {
    if (usedA.has(c.i) || usedB.has(c.j)) continue;
    usedA.add(c.i); usedB.add(c.j);
    out.push({ a: pa[c.i], b: pb[c.j], how: "look", order: c.i });
  }
  return out.sort((x, y) => x.order - y.order);
}

/* ------------------------------------------------------------------ */
/*  Small UI atoms                                                      */
/* ------------------------------------------------------------------ */
function Logo({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Wisconsin Aerial" className="shrink-0">
      <circle cx="32" cy="32" r="30" fill="#FFFFFF" stroke={C.line} strokeWidth="2" />
      <circle cx="32" cy="32" r="30" fill="none" stroke={C.cyan} strokeWidth="1.5" opacity="0.4" />
      <text x="32" y="28" textAnchor="middle" fontFamily="'Bricolage Grotesque', system-ui, sans-serif"
        fontWeight="700" fontSize="8.5" letterSpacing="0.5" fill={C.text}>WISCONSIN</text>
      <text x="32" y="42" textAnchor="middle" fontFamily="'Bricolage Grotesque', system-ui, sans-serif"
        fontWeight="800" fontSize="13" letterSpacing="0.5" fill={C.cyan}>AERIAL</text>
    </svg>
  );
}

function BuildStamp({ className = "" }) {
  const cloud = isSupabaseConfigured();
  return (
    <div className={`font-mono text-[9.5px] ${className}`} style={{ color: C.faint }}>
      Build {__BUILD_ID__} · {cloud ? "Cloud sync on" : "Saved on this device only"}
    </div>
  );
}

function Badge({ children, tone = "muted" }) {
  const map = {
    muted: { bg: "rgba(91,102,114,0.09)", fg: C.muted },
    cyan: { bg: "rgba(28,100,214,0.12)", fg: C.cyan },
    orange: { bg: "rgba(255,93,46,0.12)", fg: C.orange },
    ok: { bg: "rgba(28,154,91,0.12)", fg: C.ok },
    // Dark, theme-independent variants for badges placed on top of the
    // aerial photo canvases, which stay dark/earthy regardless of app theme.
    overlayMuted: { bg: "rgba(10,14,20,0.55)", fg: "#E7ECF2" },
    overlayCyan: { bg: "rgba(10,14,20,0.55)", fg: "#8FC1FA" },
    overlayOrange: { bg: "rgba(10,14,20,0.55)", fg: "#FF9166" },
  }[tone];
  return (
    <span className="font-mono text-[10px] tracking-wide uppercase px-2 py-1 rounded-md"
      style={{ background: map.bg, color: map.fg }}>
      {children}
    </span>
  );
}

function NavButton({ active, icon: Icon, label, onClick }) {
  return (
    <button onClick={onClick}
      className={`nav-underline w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-body transition-colors ${active ? "is-active" : ""}`}
      style={{
        background: active ? C.panel2 : "transparent",
        color: active ? C.text : C.muted,
        borderLeft: active ? `2px solid ${C.cyan}` : "2px solid transparent",
      }}>
      <Icon size={16} strokeWidth={2} />
      {label}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Flight log strip                                                    */
/* ------------------------------------------------------------------ */
function FlightLogStrip({ weeks, selected, onToggle }) {
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center justify-between mb-3">
        <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>
          Flight log — select two captures to compare
        </div>
        <Radar size={14} color={C.faint} />
      </div>
      <div className="flex items-end gap-0 overflow-x-auto pb-1">
        {weeks.map((w, i) => {
          const isSel = selected.includes(w.n);
          return (
            <React.Fragment key={w.n}>
              {i > 0 && <div className="h-px w-6 shrink-0" style={{ background: C.line }} />}
              <button onClick={() => onToggle(w.n)} className="flex flex-col items-center gap-1.5 shrink-0 px-2 group">
                <div className="w-px h-3" style={{ background: isSel ? C.cyan : C.faint }} />
                <div className="w-3 h-3 rounded-full transition-all"
                  style={{
                    background: isSel ? C.cyan : C.panel2,
                    border: `2px solid ${isSel ? C.cyan : C.line}`,
                    boxShadow: isSel ? `0 0 0 3px rgba(28,100,214,0.18)` : "none",
                  }} />
                <div className="font-mono text-[10px]" style={{ color: isSel ? C.text : C.faint }}>W{w.n}</div>
                <div className="font-mono text-[9px]" style={{ color: isSel ? C.muted : C.faint }}>{w.date}</div>
                {w.real && i === weeks.length - 1 && <div className="live-dot font-mono text-[8px]" style={{ color: C.cyan }}>NEW</div>}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Slider compare                                                      */
/* ------------------------------------------------------------------ */
function SliderCompare({ before, after, labelBefore, labelAfter, aspect = `${W}/${H}` }) {
  const ref = useRef(null);
  const [pct, setPct] = useState(50);
  const dragging = useRef(false);

  const move = useCallback((clientX) => {
    const el = ref.current; if (!el) return;
    const rect = el.getBoundingClientRect();
    let p = ((clientX - rect.left) / rect.width) * 100;
    p = Math.max(0, Math.min(100, p));
    setPct(p);
  }, []);

  useEffect(() => {
    const onMove = (e) => { if (dragging.current) move(e.touches ? e.touches[0].clientX : e.clientX); };
    const onUp = () => { dragging.current = false; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove);
    window.addEventListener("touchend", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onUp);
    };
  }, [move]);

  return (
    <div className="select-none">
      <div ref={ref} className="relative w-full rounded-lg overflow-hidden cursor-ew-resize"
        style={{ aspectRatio: aspect, border: `1px solid ${C.line}` }}
        onMouseDown={(e) => { dragging.current = true; move(e.clientX); }}
        onTouchStart={(e) => { dragging.current = true; move(e.touches[0].clientX); }}>
        <img src={after} alt="after" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}>
          <img src={before} alt="before" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
        </div>
        <div className="absolute top-0 bottom-0 w-0.5" style={{ left: `${pct}%`, background: C.cyan }}>
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full flex items-center justify-center"
            style={{ background: C.cyan, boxShadow: "0 4px 14px rgba(28,100,214,0.4)" }}>
            <ArrowLeftRight size={14} color={C.onAccent} />
          </div>
        </div>
        <div className="absolute top-2 left-2"><Badge tone="overlayMuted">{labelBefore}</Badge></div>
        <div className="absolute top-2 right-2"><Badge tone="overlayCyan">{labelAfter}</Badge></div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Compare workspace (slider / side-by-side / highlight)               */
/* ------------------------------------------------------------------ */
// Shows one pair of captures at a time, lined up (see lib/compare.js), with the
// share of shared ground that changed. kind "still" pairs the two flights' photos
// by where they were taken; kind "ortho" compares their attached orthomosaics.
// Each pair is only processed when it's opened.
function CompareWorkspace({ weekA, weekB, kind = "still" }) {
  const [pairs, setPairs] = useState(null);
  const [pairIndex, setPairIndex] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("slider");
  const [opacity, setOpacity] = useState(85);

  useEffect(() => {
    let cancelled = false;
    setPairs(null); setResult(null); setPairIndex(0); setError(null);
    (async () => {
      let p;
      if (kind === "ortho") {
        const oa = orthoImages(weekA), ob = orthoImages(weekB);
        p = oa.length && ob.length ? [{ a: { id: oa[0].id, dataUrl: oa[0].url }, b: { id: ob[0].id, dataUrl: ob[0].url }, how: "ortho" }] : [];
      } else {
        p = await pairWeekPhotos(weekA, weekB);
      }
      if (!cancelled) setPairs(p);
    })().catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [weekA, weekB, kind]);

  const current = pairs && pairs.length ? pairs[Math.min(pairIndex, pairs.length - 1)] : null;

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    setResult(null); setError(null);
    compareImages(current.a.dataUrl, current.b.dataUrl)
      .then((r) => { if (!cancelled) setResult(r); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [current]);

  const box = (children) => (
    <div className="rounded-xl flex items-center justify-center gap-2 font-mono text-xs p-6 text-center"
      style={{ background: C.panel, border: `1px solid ${C.line}`, aspectRatio: `${W}/${H}`, color: C.muted }}>
      {children}
    </div>
  );

  if (error) return box(<><AlertCircle size={14} color={C.orange} /> {error}</>);
  if (!pairs) return box(<><Loader2 size={14} className="animate-spin" /> Matching photos between the two flights…</>);
  if (!pairs.length) {
    return box(kind === "ortho"
      ? "Both flights need an orthomosaic attached to compare them."
      : "No photos in these two flights were taken from the same spot.");
  }

  const labelA = `W${weekA.n} · ${weekA.date}`;
  const labelB = `W${weekB.n} · ${weekB.date}`;
  const aspect = result ? `${result.width}/${result.height}` : `${W}/${H}`;

  return (
    <div className="fade-in-up rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      {pairs.length > 1 && (
        <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
          <span className="font-mono text-[10px] uppercase tracking-widest shrink-0" style={{ color: C.faint }}>
            Vantage point
          </span>
          {pairs.map((p, i) => (
            <button key={i} onClick={() => setPairIndex(i)} className="btn-modern shrink-0 rounded-md overflow-hidden"
              style={{ border: i === pairIndex ? `2px solid ${C.cyan}` : `1px solid ${C.line}` }}>
              <img src={p.b.dataUrl} className="w-14 h-9 object-cover block" />
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex items-center gap-2">
          {[
            { id: "slider", label: "Slider", icon: SlidersHorizontal },
            { id: "side", label: "Side-by-side", icon: Columns },
            { id: "highlight", label: "Highlight", icon: Layers },
          ].map((t) => (
            <button key={t.id} onClick={() => setMode(t.id)}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-body"
              style={{
                background: mode === t.id ? C.cyan : C.panel2,
                color: mode === t.id ? C.onAccent : C.muted,
                fontWeight: mode === t.id ? 600 : 400,
              }}>
              <t.icon size={13} /> {t.label}
            </button>
          ))}
        </div>
        <ChangeFigure result={result} />
      </div>

      {!result ? box(<><Loader2 size={14} className="animate-spin" /> Lining up the two captures…</>) : (
        <>
          {mode === "slider" && (
            <SliderCompare before={result.aUrl} after={result.bUrl} labelBefore={labelA} labelAfter={labelB} aspect={aspect} />
          )}

          {mode === "side" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <img src={result.aUrl} className="w-full rounded-lg" style={{ border: `1px solid ${C.line}` }} />
                <div className="mt-2"><Badge>{labelA}</Badge></div>
              </div>
              <div>
                <img src={result.bUrl} className="w-full rounded-lg" style={{ border: `1px solid ${C.line}` }} />
                <div className="mt-2"><Badge tone="cyan">{labelB}</Badge></div>
              </div>
            </div>
          )}

          {mode === "highlight" && (
            result.maskUrl ? (
              <div>
                <div className="relative w-full rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
                  <img src={result.bUrl} className="w-full block" />
                  <img src={result.maskUrl} className="absolute inset-0 w-full h-full" style={{ opacity: opacity / 100 }} />
                  <div className="absolute top-2 right-2"><Badge tone="overlayOrange">Changed area</Badge></div>
                </div>
                <div className="flex items-center gap-3 mt-3">
                  <span className="font-mono text-[10px]" style={{ color: C.faint }}>OVERLAY</span>
                  <input type="range" min="0" max="100" value={opacity}
                    onChange={(e) => setOpacity(+e.target.value)} className="flex-1 accent-blue-600" />
                  <span className="font-mono text-[10px] w-8 text-right" style={{ color: C.muted }}>{opacity}%</span>
                </div>
              </div>
            ) : box("No change highlight: these two captures couldn't be lined up.")
          )}

          <CompareFootnote result={result} pair={current} />
        </>
      )}
    </div>
  );
}

function ChangeFigure({ result, compact = false }) {
  if (!result) {
    return (
      <div className="flex items-center gap-2 font-mono text-[11px]" style={{ color: C.faint }}>
        <Loader2 size={13} className="animate-spin" /> Measuring change…
      </div>
    );
  }
  if (!result.aligned || result.percent === null) {
    return (
      <div className="flex items-center gap-2 font-mono text-[11px]" style={{ color: C.muted }}>
        <AlertCircle size={13} color={C.faint} /> Not lined up, no change figure
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 font-mono text-[11px]" style={{ color: C.muted }}>
      <TrendingUp size={13} color={C.orange} />
      <span style={{ color: C.orange, fontWeight: 600 }}>{result.percent.toFixed(1)}%</span>
      {compact ? "changed" : "of the shared ground changed"}
    </div>
  );
}

function CompareFootnote({ result, pair }) {
  if (!result) return null;
  let text;
  if (result.aligned && result.percent !== null) {
    text = `Lined up from ${result.inlierCount} matching points` +
      (pair && pair.how === "gps" && Number.isFinite(pair.distanceM) ? `; photos taken ${Math.round(pair.distanceM)} m apart` : "") +
      `. The two captures share ${Math.round(result.overlap * 100)}% of this frame. Shadows, vehicles and lighting can also count as change.`;
  } else {
    text = `${result.reason || "These two captures couldn't be lined up."} The images are shown side by side for viewing only.`;
  }
  return <p className="font-mono text-[10px] mt-3" style={{ color: C.faint }}>{text}</p>;
}

function MediaTypeGallery({ type, weekA, weekB }) {
  const meta = MEDIA_TABS.find((t) => t.id === type);
  const label = meta ? meta.label : type;

  const renderItem = (m) => (
    m.type === "video" ? (
      <video key={m.id} src={m.url} controls className="w-full rounded-lg"
        style={{ border: `1px solid ${C.line}`, aspectRatio: `${W}/${H}`, background: "#000" }} />
    ) : (
      <img key={m.id} src={m.url} className="w-full rounded-lg object-cover"
        style={{ border: `1px solid ${C.line}`, aspectRatio: `${W}/${H}` }} />
    )
  );

  const renderColumn = (week) => {
    const items = mediaForWeek(week, type);
    return (
      <div>
        <div className="font-mono text-[11px] mb-2" style={{ color: C.faint }}>W{week.n} · {week.date}</div>
        {items.length ? (
          <div className="space-y-3">{items.map(renderItem)}</div>
        ) : (
          <div className="rounded-lg p-8 text-center font-mono text-xs flex items-center justify-center"
            style={{ background: C.panel2, color: C.faint, border: `1px dashed ${C.line}`, aspectRatio: `${W}/${H}` }}>
            {type === "ortho" ? "No orthomosaic attached to this flight" : `No ${label.toLowerCase()} for this flight`}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fade-in-up rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="grid grid-cols-2 gap-4">
        {renderColumn(weekA)}
        {renderColumn(weekB)}
      </div>
    </div>
  );
}

// Everything one capture holds, in viewing order. Orthomosaics come first because
// they show the whole site in one image; then the drone photos; then panoramas.
// Videos are kept apart since they can't be zoomed or paged through.
const KIND_LABEL = { ortho: "Orthomosaic", photo: "Photo", panorama: "Panorama" };
function captureItems(week) {
  if (!week) return { images: [], videos: [], counts: { ortho: 0, photo: 0, panorama: 0, video: 0 } };
  const isImage = (m) => m.url && !String(m.url).startsWith("data:video");
  const orthos = orthoImages(week).map((m) => ({ id: m.id, kind: "ortho", url: m.url, name: m.name }));
  const photos = comparablePhotos(week).map((p) => ({ id: p.id, kind: "photo", url: p.dataUrl, name: p.name, takenAt: p.takenAt }));
  const panos = mediaForWeek(week, "panorama").filter(isImage).map((m) => ({ id: m.id, kind: "panorama", url: m.url, name: m.name }));
  const videos = mediaForWeek(week, "video");
  return {
    images: [...orthos, ...photos, ...panos],
    videos,
    counts: { ortho: orthos.length, photo: photos.length, panorama: panos.length, video: videos.length },
  };
}

function downloadName(site, item, index) {
  const base = slugify(site?.name || "site") || "site";
  const ext = /^data:image\/png/.test(item.url) ? "png" : "jpg";
  return `${base}-${item.kind}-${index + 1}.${ext}`;
}

// Saves an image to the viewer's device. Data URLs download directly; files kept in
// cloud storage come from another address, so they're fetched first (a plain link
// with a download name would just open them in a new tab).
async function saveImage(url, filename) {
  let href = url, revoke = null;
  if (!String(url).startsWith("data:")) {
    try {
      const blob = await (await fetch(url)).blob();
      href = URL.createObjectURL(blob);
      revoke = href;
    } catch {
      window.open(url, "_blank", "noopener");
      return;
    }
  }
  const a = document.createElement("a");
  a.href = href; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  if (revoke) setTimeout(() => URL.revokeObjectURL(revoke), 4000);
}

// Full-screen image viewer: arrow keys or buttons page through the capture, the
// zoom buttons (or a click on the image) enlarge it, and Download saves the copy
// the portal keeps (photos 2048 px, orthomosaics and panoramas up to 4096 px).
function Lightbox({ site, items, index, onIndex, onClose }) {
  const [zoom, setZoom] = useState(1);
  const scroller = useRef(null);
  // Mouse drag pans a zoomed image. A drag that moved must not also count as a click.
  const drag = useRef(null);
  const dragged = useRef(false);
  const item = items[index];
  useEffect(() => { setZoom(1); }, [index]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && index < items.length - 1) onIndex(index + 1);
      else if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
  }, [index, items.length, onIndex, onClose]);

  // Zooms in on the clicked point so it stays under the pointer.
  const zoomAt = (next, e) => {
    const el = scroller.current;
    if (!el) { setZoom(next); return; }
    const rect = el.getBoundingClientRect();
    const fx = e ? (e.clientX - rect.left + el.scrollLeft) / el.scrollWidth : 0.5;
    const fy = e ? (e.clientY - rect.top + el.scrollTop) / el.scrollHeight : 0.5;
    setZoom(next);
    requestAnimationFrame(() => {
      el.scrollLeft = fx * el.scrollWidth - el.clientWidth / 2;
      el.scrollTop = fy * el.scrollHeight - el.clientHeight / 2;
    });
  };
  if (!item) return null;
  const btn = "btn-modern flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-mono text-[11px]";
  const btnStyle = { background: "rgba(255,255,255,0.1)", color: "#fff" };
  return (
    <div className="no-print fixed inset-0 z-[60] flex flex-col" style={{ background: "rgba(8,12,20,0.97)" }}
      role="dialog" aria-modal="true" aria-label={`${KIND_LABEL[item.kind]} ${index + 1} of ${items.length}`}>
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 flex-wrap" style={{ color: "#fff" }}>
        <div className="font-mono text-[11px]" style={{ color: "rgba(255,255,255,0.75)" }}>
          {KIND_LABEL[item.kind]} · {index + 1} of {items.length}
        </div>
        <div className="flex items-center gap-1.5">
          <button className={btn} style={btnStyle} onClick={() => zoomAt(Math.max(1, zoom / 2))} disabled={zoom <= 1} aria-label="Zoom out">
            <ZoomOut size={14} />
          </button>
          <span className="font-mono text-[11px] w-9 text-center">{zoom}×</span>
          <button className={btn} style={btnStyle} onClick={() => zoomAt(Math.min(8, zoom * 2))} disabled={zoom >= 8} aria-label="Zoom in">
            <ZoomIn size={14} />
          </button>
          <button className={btn} style={btnStyle} onClick={() => saveImage(item.url, downloadName(site, item, index))}>
            <Download size={14} /> Download
          </button>
          <button className={btn} style={btnStyle} onClick={onClose} aria-label="Close"><X size={15} /></button>
        </div>
      </div>
      <div className="relative flex-1 min-h-0">
        <div ref={scroller} className="absolute inset-0 overflow-auto"
          style={{ cursor: zoom > 1 ? "grab" : undefined }}
          onPointerDown={(e) => {
            dragged.current = false;
            if (zoom <= 1 || e.pointerType !== "mouse" || e.button !== 0) return;
            const el = scroller.current;
            drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
            e.preventDefault();
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            if (Math.abs(dx) + Math.abs(dy) > 4) dragged.current = true;
            scroller.current.scrollLeft = d.left - dx;
            scroller.current.scrollTop = d.top - dy;
          }}
          onPointerUp={() => { drag.current = null; }}
          onPointerLeave={() => { drag.current = null; }}>
          <div style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%`, minWidth: "100%", minHeight: "100%" }}
            className="flex items-center justify-center p-2">
            <img src={item.url} alt={`${KIND_LABEL[item.kind]} ${index + 1}`}
              draggable={false}
              onClick={(e) => { if (dragged.current) { dragged.current = false; return; } zoomAt(zoom === 1 ? 2 : 1, e); }}
              style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", cursor: zoom === 1 ? "zoom-in" : "inherit",
                width: zoom === 1 ? undefined : "100%", height: zoom === 1 ? undefined : "100%" }} />
          </div>
        </div>
        {index > 0 && (
          <button onClick={() => onIndex(index - 1)} aria-label="Previous"
            className="btn-modern absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full" style={{ background: "rgba(0,0,0,0.5)" }}>
            <ChevronLeft size={20} color="#fff" />
          </button>
        )}
        {index < items.length - 1 && (
          <button onClick={() => onIndex(index + 1)} aria-label="Next"
            className="btn-modern absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full" style={{ background: "rgba(0,0,0,0.5)" }}>
            <ChevronRight size={20} color="#fff" />
          </button>
        )}
      </div>
    </div>
  );
}

// The site as one capture shows it: a large cover image (the orthomosaic when there
// is one), every image below it, and tabs for each kind of media the capture has.
// Clicking any image opens it full screen. Used for single-visit projects and for
// any one flight picked on a progress-monitoring project.
function CaptureViewer({ site, week, emptyText = "No imagery in this capture yet." }) {
  const { images, videos, counts } = captureItems(week);
  const [tab, setTab] = useState("overview");
  const [open, setOpen] = useState(null);
  useEffect(() => { setTab("overview"); setOpen(null); }, [week?.id, week?.n]);

  const tabs = [
    { id: "overview", label: "Overview", icon: Maximize2, count: null },
    { id: "ortho", label: "Orthomosaic", icon: Layers, count: counts.ortho },
    { id: "photo", label: "Photos", icon: ImageIcon, count: counts.photo },
    { id: "panorama", label: "Panoramas", icon: ImageIcon, count: counts.panorama },
    { id: "video", label: "Video", icon: Video, count: counts.video },
  ].filter((t) => t.count === null || t.count > 0);

  if (!images.length && !videos.length) {
    return (
      <div className="rounded-xl p-10 text-center font-body text-sm flex flex-col items-center gap-2"
        style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
        <Satellite size={20} color={C.faint} /> {emptyText}
      </div>
    );
  }

  const hero = images[0];
  const thumbs = (list) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {list.map((m) => {
        const i = images.indexOf(m);
        return (
          <button key={m.id} onClick={() => setOpen(i)} className="card-lift relative rounded-lg overflow-hidden text-left"
            style={{ border: `1px solid ${C.line}`, background: C.panel2 }} aria-label={`Open ${KIND_LABEL[m.kind]} ${i + 1}`}>
            <img src={m.url} className="w-full object-cover" style={{ aspectRatio: `${W}/${H}` }} loading="lazy" />
            {m.kind !== "photo" && (
              <div className="absolute top-1.5 left-1.5"><Badge tone="overlayCyan">{KIND_LABEL[m.kind]}</Badge></div>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div>
      {tabs.length > 1 && (
        <div className="no-print flex items-center gap-2 mb-4 flex-wrap">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-body"
              style={{ background: tab === t.id ? C.cyan : C.panel2, color: tab === t.id ? C.onAccent : C.muted, fontWeight: tab === t.id ? 600 : 400 }}>
              <t.icon size={13} /> {t.label}{t.count !== null ? ` (${t.count})` : ""}
            </button>
          ))}
        </div>
      )}

      <div className="fade-in-up rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        {tab === "overview" && (
          <>
            {hero ? (
              <button onClick={() => setOpen(0)} className="relative block w-full rounded-lg overflow-hidden mb-2"
                style={{ background: "#0B1220", border: `1px solid ${C.line}` }} aria-label={`Open ${KIND_LABEL[hero.kind]} full screen`}>
                <img src={hero.url} className="w-full object-contain mx-auto" style={{ maxHeight: "68vh" }} />
                <div className="absolute top-2 left-2"><Badge tone="overlayCyan">{KIND_LABEL[hero.kind]}</Badge></div>
                <div className="absolute bottom-2 right-2"><Badge tone="overlayMuted">Click to zoom</Badge></div>
              </button>
            ) : null}
            <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
              <span className="font-mono text-[11px]" style={{ color: C.faint }}>Captured {week.date}</span>
              <span className="font-mono text-[11px]" style={{ color: C.faint }}>
                {[counts.ortho && `${counts.ortho} orthomosaic${counts.ortho > 1 ? "s" : ""}`,
                  counts.photo && `${counts.photo} photo${counts.photo > 1 ? "s" : ""}`,
                  counts.panorama && `${counts.panorama} panorama${counts.panorama > 1 ? "s" : ""}`,
                  counts.video && `${counts.video} video${counts.video > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}
              </span>
            </div>
            {images.length > 1 && thumbs(images.slice(1))}
            {!hero && videos.map((m) => (
              <video key={m.id} src={m.url} controls className="w-full rounded-lg mb-3" style={{ border: `1px solid ${C.line}`, background: "#000" }} />
            ))}
          </>
        )}
        {(tab === "ortho" || tab === "photo" || tab === "panorama") && thumbs(images.filter((m) => m.kind === tab))}
        {tab === "video" && (
          <div className="grid grid-cols-1 gap-3">
            {videos.map((m) => (
              <video key={m.id} src={m.url} controls className="w-full rounded-lg" style={{ border: `1px solid ${C.line}`, background: "#000" }} />
            ))}
          </div>
        )}
      </div>
      {open !== null && (
        <Lightbox site={site} items={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

// One flight on its own: a project's first flight, or a single capture picked on
// the flight log. Nothing is compared here.
function SingleFlightView({ site, week, note }) {
  return (
    <div>
      <div className="font-mono text-[11px] mb-3" style={{ color: C.faint }}>W{week.n} · {week.date}</div>
      <CaptureViewer site={site} week={week} emptyText="No imagery in this flight." />
      {note && <p className="font-mono text-[10px] mt-3" style={{ color: C.faint }}>{note}</p>}
    </div>
  );
}

function MediaWorkspace({ site, weekA, weekB }) {
  const [tab, setTab] = useState("still");
  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {MEDIA_TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-body"
            style={{
              background: tab === t.id ? C.cyan : C.panel2,
              color: tab === t.id ? C.onAccent : C.muted,
              fontWeight: tab === t.id ? 600 : 400,
            }}>
            <t.icon size={13} /> {t.label}
          </button>
        ))}
      </div>
      {tab === "still"
        ? <CompareWorkspace weekA={weekA} weekB={weekB} />
        : tab === "ortho" && weekA.n !== weekB.n && orthoImages(weekA).length && orthoImages(weekB).length
          ? <CompareWorkspace weekA={weekA} weekB={weekB} kind="ortho" />
          : <MediaTypeGallery type={tab} weekA={weekA} weekB={weekB} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Dashboard                                                            */
/* ------------------------------------------------------------------ */
function SiteCard({ site, onOpen, index = 0 }) {
  const isRealEstate = site.mode === "realEstate";
  const isOneTime = site.mode === "oneTime";
  const [thumb, setThumb] = useState(null);
  const [pct, setPct] = useState(null);
  const weeks = site._weeks;
  const last = weeks[weeks.length - 1];
  const prev = weeks[weeks.length - 2];
  const listingPhoto = site.listing?.photos?.[0];

  useEffect(() => {
    if (isRealEstate || !last) return;
    let cancelled = false;
    setThumb(null);
    setPct(null);
    (async () => {
      const cb = await sceneCanvas(last);
      if (cancelled) return;
      setThumb(cb.toDataURL());
      if (prev && !isOneTime) {
        const p = await changeBetweenFlights(prev, last).catch(() => null);
        if (!cancelled) setPct(p);
      }
    })();
    return () => { cancelled = true; };
  }, [site]);

  const Icon = site.icon;
  const hasImage = isRealEstate ? !!listingPhoto : !!last;
  return (
    <button onClick={() => onOpen(site.id)}
      className="card-lift fade-in-up text-left rounded-2xl overflow-hidden"
      style={{ background: C.panel, border: `1px solid ${C.line}`, animationDelay: `${index * 70}ms` }}>
      <div className="relative" style={{ aspectRatio: `${W}/${H}`, background: C.panel2 }}>
        {!hasImage ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5">
            <Satellite size={18} color={C.faint} />
            <span className="font-mono text-[10px]" style={{ color: C.faint }}>{isRealEstate ? "No photos yet" : "No captures yet"}</span>
          </div>
        ) : isRealEstate ? (
          <img src={listingPhoto.dataUrl} className="w-full h-full object-cover" />
        ) : thumb ? <img src={thumb} className="w-full h-full object-cover" /> :
          <div className="w-full h-full flex items-center justify-center"><Loader2 size={16} className="animate-spin" color={C.faint} /></div>}
        {isRealEstate ? (
          hasImage && <div className="absolute top-2 left-2"><Badge tone="overlayCyan">Listing</Badge></div>
        ) : (
          <>
            {last && (
              <div className="absolute top-2 left-2">
                <Badge tone="overlayCyan">{isOneTime ? `Single visit · ${last.date}` : `W${last.n} · ${last.date}`}</Badge>
              </div>
            )}
            {pct !== null && (
              <div className="absolute top-2 right-2"><Badge tone={pct > 4 ? "overlayOrange" : "overlayMuted"}>{pct.toFixed(1)}% Δ this week</Badge></div>
            )}
          </>
        )}
      </div>
      <div className="p-3.5">
        <div className="flex items-center gap-2 mb-1">
          <Icon size={14} color={C.cyan} />
          <span className="font-display text-sm font-semibold" style={{ color: C.text }}>{site.name}</span>
        </div>
        <div className="font-mono text-[11px] mb-2" style={{ color: C.faint }}>{site.address}</div>
        <div className="flex items-center justify-between">
          <span className="font-body text-xs" style={{ color: C.muted }}>{site.type}</span>
          <ChevronRight size={14} color={C.faint} />
        </div>
      </div>
    </button>
  );
}

function Dashboard({ sites, onOpen, onGoToAdmin }) {
  return (
    <div>
      <div className="rounded-2xl overflow-hidden mb-6" style={{ border: `1px solid ${C.line}` }}>
        <div className="flex items-center gap-4 px-6 py-8 md:px-10 md:py-10"
          style={{ background: "linear-gradient(135deg, #CFE7FC 0%, #EAF4FD 55%, #FFFFFF 100%)" }}>
          <Logo size={54} />
          <div>
            <h1 className="font-display text-xl md:text-2xl font-extrabold tracking-tight" style={{ color: "#0B1E3D" }}>
              WISCONSIN AERIAL IMAGERY
            </h1>
            <p className="font-body text-sm mt-1" style={{ color: C.muted }}>
              {sites.length ? `${sites.length} ${sites.length === 1 ? "site" : "sites"} under aerial survey` : "Weekly drone survey, progress tracking, and client reporting."}
            </p>
          </div>
        </div>
        <div style={{ height: 4, background: "linear-gradient(90deg, #7EC1FA, #1C64D6)" }} />
      </div>

      {sites.length === 0 ? (
        <div className="rounded-2xl p-10 text-center flex flex-col items-center gap-3"
          style={{ background: C.panel, border: `1px dashed ${C.line}` }}>
          <Plane size={22} color={C.cyan} />
          <h2 className="font-display text-lg font-semibold" style={{ color: C.text }}>No projects yet</h2>
          <p className="font-body text-sm max-w-sm" style={{ color: C.muted }}>
            Drop a flight's photos into the Receiving engine and start the client's project right there, or set one up in Admin controls first.
          </p>
          <button onClick={onGoToAdmin} className="btn-modern mt-2 flex items-center gap-1.5 px-4 py-2.5 rounded-lg font-body text-sm font-medium"
            style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
            <Plus size={15} /> New project
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {sites.map((s, i) => <SiteCard key={s.id} site={s} onOpen={onOpen} index={i} />)}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Site detail                                                         */
/* ------------------------------------------------------------------ */
function ShareModal({ site, cloudSync, onExport, onClose, onPreview }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try { await navigator.clipboard.writeText(site.accessCode); } catch (e) {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="glass fixed inset-0 z-50 flex items-center justify-center p-5" style={{ background: "rgba(18,24,38,0.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="fade-in-up w-full max-w-md rounded-2xl p-6"
        style={{ background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 24px 60px -20px rgba(18,24,38,0.35)" }}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Share2 size={16} color={C.cyan} />
            <h3 className="font-display text-lg font-semibold" style={{ color: C.text }}>Share with client</h3>
          </div>
          <button onClick={onClose}><X size={16} color={C.faint} /></button>
        </div>
        {cloudSync ? (
          <p className="font-body text-sm mb-4" style={{ color: C.muted }}>
            Anyone with this access code gets a read-only view of <span style={{ color: C.text }}>{site.name}</span> on any
            device: flight history, side-by-side captures, and measured change. No account, and no access to your other projects.
          </p>
        ) : (
          <div className="font-body text-sm mb-4 space-y-2" style={{ color: C.muted }}>
            <p>
              Cloud sync isn't set up, so an access code only opens <span style={{ color: C.text }}>{site.name}</span> in
              this browser. It won't work on your client's device.
            </p>
            <p>
              To share it for free, send your client the <strong>project file</strong>. They open the portal, choose
              {" "}<strong>I have a project file</strong>, and pick it. You can also send the PDF report.
            </p>
            <button onClick={onExport}
              className="btn-modern w-full py-2.5 rounded-lg font-body text-sm font-medium flex items-center justify-center gap-2"
              style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.cyanDim}` }}>
              <Download size={14} /> Export project file
            </button>
          </div>
        )}
        {!cloudSync ? null : site.clientAccessEnabled ? (
          <div className="flex items-center gap-2 rounded-lg px-3 py-2.5 mb-4" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
            <KeyRound size={13} color={C.faint} className="shrink-0" />
            <span className="font-mono text-sm tracking-widest flex-1" style={{ color: C.text }}>{site.accessCode}</span>
            <button onClick={copy} className="btn-modern shrink-0 flex items-center gap-1 font-mono text-[10px] px-2 py-1 rounded"
              style={{ background: copied ? "rgba(28,154,91,0.12)" : C.panel2, color: copied ? C.ok : C.cyan }}>
              {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg px-3 py-2.5 mb-4 font-body text-xs" style={{ background: "rgba(255,93,46,0.08)", color: C.orange }}>
            <AlertCircle size={14} /> Client access is currently disabled for this project. Enable it in Admin controls.
          </div>
        )}
        <button onClick={onPreview} className="btn-modern w-full py-2.5 rounded-lg font-body text-sm font-medium flex items-center justify-center gap-2"
          style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
          <Compass size={14} /> Preview what your client sees
        </button>
      </div>
    </div>
  );
}

function WeekTradesRow({ week, onSave }) {
  const [editing, setEditing] = useState(false);
  const trades = week.trades || [];

  return (
    <div className="rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs" style={{ color: C.text }}>W{week.n} · {week.date}</span>
        <button onClick={() => setEditing((v) => !v)} className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.cyan }}>
          {editing ? "Done" : "Edit trades"}
        </button>
      </div>
      {editing ? (
        <div className="mt-3">
          <TradesEditor trades={trades} onChange={(next) => onSave(week.n, next)} />
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {trades.length ? trades.map((t) => <Badge key={t} tone="cyan">{t}</Badge>) :
            <span className="font-mono text-[11px]" style={{ color: C.faint }}>No trades logged</span>}
        </div>
      )}
    </div>
  );
}

function WeekNoteRow({ site, week, onSave, label, allowDraft = true, placeholder = "Describe what's happening on site this week…", emptyText = "No activity narrative recorded." }) {
  const [editing, setEditing] = useState(false);
  const note = week.note || "";
  const mode = week.noteMode || "manual";
  const [draft, setDraft] = useState(note);
  const [draftMode, setDraftMode] = useState(mode);

  const startEditing = () => { setDraft(note); setDraftMode(mode); setEditing(true); };
  const generate = () => { setDraft(generateActivityNarrative(site, week)); setDraftMode("ai"); };
  const save = () => { onSave(week.n, draft, draftMode); setEditing(false); };

  return (
    <div className="rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs" style={{ color: C.text }}>{label || `W${week.n} · ${week.date}`}</span>
        <div className="flex items-center gap-2">
          {note && !editing && <Badge tone={mode === "ai" ? "cyan" : "muted"}>{mode === "ai" ? "Auto draft" : "Manual"}</Badge>}
          {!editing && (
            <button onClick={startEditing} className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.cyan }}>
              {note ? "Edit" : "Add narrative"}
            </button>
          )}
        </div>
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <textarea value={draft} onChange={(e) => { setDraft(e.target.value); setDraftMode("manual"); }} rows={3}
            placeholder={placeholder}
            className="w-full rounded-lg px-3 py-2 font-body text-xs outline-none resize-none" style={inputStyle} />
          <div className="flex items-center gap-2 flex-wrap">
            {allowDraft && (
              <button type="button" onClick={generate}
                className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md font-mono text-[10px]"
                style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.line}` }}>
                <Sparkles size={12} /> Generate draft
              </button>
            )}
            <button type="button" onClick={save}
              className="btn-modern px-3 py-1.5 rounded-md font-mono text-[10px] font-medium" style={{ background: C.cyan, color: C.onAccent }}>
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className="font-mono text-[10px]" style={{ color: C.faint }}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="font-body text-xs mt-2 leading-relaxed" style={{ color: note ? C.muted : C.faint }}>
          {note || emptyText}
        </p>
      )}
    </div>
  );
}

function WeekMediaRow({ week, onAddMedia, onRemoveMedia, label }) {
  const [type, setType] = useState("panorama");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const media = week.media || [];

  const handleFile = async (file) => {
    if (!file) return;
    setNote(null);
    if (/\.tiff?$/i.test(file.name) || file.type === "image/tiff") {
      setNote("Browsers can't display GeoTIFF files. Export the orthomosaic as JPG or PNG from your mapping software and attach that.");
      return;
    }
    if (file.type.startsWith("video/")) {
      const reader = new FileReader();
      reader.onload = () => onAddMedia(week.n, { id: `${week.n}-${Date.now()}`, type, url: reader.result, name: file.name });
      reader.readAsDataURL(file);
      return;
    }
    // Stills, panoramas and orthomosaics are kept as a resized JPEG (orthos and panos
    // up to 4096 px on the long side) so they can be saved and compared.
    setBusy(true);
    try {
      const copy = await makeWorkingCopy(file, 4096, 0.85);
      onAddMedia(week.n, { id: `${week.n}-${Date.now()}`, type, url: copy.dataUrl, name: file.name, width: copy.width, height: copy.height });
    } catch (e) {
      setNote(e.message || "Couldn't read that image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <span className="font-mono text-xs" style={{ color: C.text }}>{label || `W${week.n} · ${week.date}`}</span>
        <div className="flex items-center gap-1.5">
          <select value={type} onChange={(e) => setType(e.target.value)}
            className="rounded-md px-1.5 py-1 font-mono text-[10px] outline-none" style={inputStyle}>
            {EXTRA_MEDIA_TYPES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <label className="btn-modern flex items-center gap-1 px-2 py-1 rounded-md font-mono text-[10px] cursor-pointer"
            style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.cyan }}>
            {busy ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />} Add
            <input type="file" accept="image/*,video/*,.tif,.tiff" className="hidden"
              onChange={(e) => { handleFile(e.target.files[0]); e.target.value = ""; }} />
          </label>
        </div>
      </div>
      {media.length ? (
        <div className="flex flex-wrap gap-2">
          {media.map((m) => (
            <div key={m.id} className="relative shrink-0 w-20 rounded-md overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
              {m.type === "video" ? (
                <video src={m.url} className="w-full h-14 object-cover" muted />
              ) : (
                <img src={m.url} className="w-full h-14 object-cover" />
              )}
              <div className="absolute bottom-0 inset-x-0 px-1 py-0.5 font-mono text-[7.5px] text-center uppercase"
                style={{ background: "rgba(10,14,20,0.6)", color: "#fff" }}>
                {EXTRA_MEDIA_TYPES.find((t) => t.id === m.type)?.label}
              </div>
              <button onClick={() => onRemoveMedia(week.n, m.id)} className="absolute top-0.5 right-0.5 rounded-full p-0.5" style={{ background: "rgba(10,14,20,0.6)" }}>
                <X size={10} color="#fff" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <span className="font-mono text-[11px]" style={{ color: C.faint }}>No panorama, video, or ortho attachments yet</span>
      )}
      {note && <div className="font-mono text-[10.5px] mt-2" style={{ color: C.orange }}>{note}</div>}
    </div>
  );
}

function RealEstateBody({ site, onGoToIngest, onUpdateDescription }) {
  const listing = site.listing || { photos: [], capturedDate: null, description: "", descriptionMode: "manual" };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(listing.description);
  const [draftMode, setDraftMode] = useState(listing.descriptionMode || "manual");

  const startEditing = () => { setDraft(listing.description); setDraftMode(listing.descriptionMode || "manual"); setEditing(true); };
  const generate = () => { setDraft(generateMlsDescription(site)); setDraftMode("ai"); };
  const save = () => { onUpdateDescription(site.id, draft, draftMode); setEditing(false); };

  return (
    <div>
      {!listing.photos.length ? (
        <div className="rounded-xl p-8 text-center font-body text-sm flex flex-col items-center gap-3" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
          <Satellite size={20} color={C.faint} />
          <span>No aerial photos uploaded yet for this listing.</span>
          <button onClick={onGoToIngest}
            className="btn-modern flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-body text-xs font-medium"
            style={{ background: C.cyan, color: "#FFFFFF" }}>
            <FolderInput size={13} /> Add aerial photos
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h2 className="font-display text-base font-semibold" style={{ color: C.text }}>Aerial photos</h2>
            <span className="font-mono text-[10px]" style={{ color: C.faint }}>Captured {listing.capturedDate}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
            {listing.photos.map((p) => (
              <img key={p.id} src={p.dataUrl} className="w-full rounded-lg object-cover" style={{ border: `1px solid ${C.line}`, aspectRatio: `${W}/${H}` }} />
            ))}
          </div>
          <button onClick={onGoToIngest}
            className="btn-modern mb-6 flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-body text-xs font-medium"
            style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.line}` }}>
            <FolderInput size={13} /> Replace with new photos
          </button>
        </>
      )}

      <div className="mt-2">
        <div className="flex items-center gap-2 mb-1">
          <ScrollText size={15} color={C.cyan} />
          <h2 className="font-display text-base font-semibold" style={{ color: C.text }}>MLS description draft</h2>
        </div>
        <p className="font-body text-xs mb-3" style={{ color: C.muted }}>
          Describe the lot features, nearby water or trails, and surrounding land use from what the photos show. Write it yourself or start from a fill-in template.
        </p>
        <div className="rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs" style={{ color: C.text }}>Listing description</span>
            <div className="flex items-center gap-2">
              {listing.description && !editing && (
                <Badge tone={listing.descriptionMode === "ai" ? "cyan" : "muted"}>
                  {listing.descriptionMode === "ai" ? "Template" : "Manual"}
                </Badge>
              )}
              {!editing && (
                <button onClick={startEditing} className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.cyan }}>
                  {listing.description ? "Edit" : "Add description"}
                </button>
              )}
            </div>
          </div>
          {editing ? (
            <div className="mt-2 space-y-2">
              <textarea value={draft} onChange={(e) => { setDraft(e.target.value); setDraftMode("manual"); }} rows={5}
                placeholder="Describe the lot, proximity to water/trails, and surrounding land use…"
                className="w-full rounded-lg px-3 py-2 font-body text-xs outline-none resize-none" style={inputStyle} />
              <div className="flex items-center gap-2 flex-wrap">
                <button type="button" onClick={generate}
                  className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md font-mono text-[10px]"
                  style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.line}` }}>
                  <Sparkles size={12} /> Start from template
                </button>
                <button type="button" onClick={save}
                  className="btn-modern px-3 py-1.5 rounded-md font-mono text-[10px] font-medium" style={{ background: C.cyan, color: C.onAccent }}>
                  Save
                </button>
                <button type="button" onClick={() => setEditing(false)} className="font-mono text-[10px]" style={{ color: C.faint }}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="font-body text-xs mt-2 leading-relaxed" style={{ color: listing.description ? C.muted : C.faint }}>
              {listing.description || "No description drafted yet."}
            </p>
          )}
        </div>
        <p className="font-mono text-[9.5px] mt-2" style={{ color: C.faint }}>
          Draft only — verify all lot, access, and proximity details before publishing to MLS.
        </p>
      </div>
    </div>
  );
}

// Admin page for a single-visit project: the site as the client will see it, notes
// for the client, and a place to attach an orthomosaic, panorama or video later.
function OneTimeBody({ site, onGoToIngest, onUpdateNote, onAddMedia, onRemoveMedia }) {
  const weeks = site._weeks;
  const [visitN, setVisitN] = useState(weeks.length ? weeks[weeks.length - 1].n : null);
  const week = weeks.find((w) => w.n === visitN) || weeks[weeks.length - 1];
  if (!week) {
    return (
      <div className="rounded-xl p-8 text-center font-body text-sm flex flex-col items-center gap-3" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
        <Satellite size={20} color={C.faint} />
        <span>No capture saved yet for this client.</span>
        <button onClick={onGoToIngest}
          className="btn-modern flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-body text-xs font-medium"
          style={{ background: C.cyan, color: "#FFFFFF" }}>
          <FolderInput size={13} /> Add the capture
        </button>
      </div>
    );
  }
  return (
    <div>
      {weeks.length > 1 && <VisitPicker weeks={weeks} value={week.n} onChange={setVisitN} />}
      <CaptureViewer site={site} week={week} />

      <div className="mt-6">
        <div className="flex items-center gap-2 mb-1">
          <ScrollText size={15} color={C.cyan} />
          <h2 className="font-display text-base font-semibold" style={{ color: C.text }}>Notes for the client</h2>
        </div>
        <p className="font-body text-xs mb-3" style={{ color: C.muted }}>
          Shown at the top of their page and in the PDF: what you captured, anything you noticed, what's included.
        </p>
        <WeekNoteRow site={site} week={week} allowDraft={false} label={`Capture · ${week.date}`}
          placeholder="For example: Full-site photos and an orthomosaic of the lot, flown at 200 ft. Downloads are in the Photos tab."
          emptyText="No notes yet."
          onSave={(n, text, mode) => onUpdateNote(site.id, n, text, mode)} />
      </div>

      <div className="mt-6">
        <h2 className="font-display text-base font-semibold mb-1" style={{ color: C.text }}>Add an orthomosaic, panorama or video</h2>
        <p className="font-body text-xs mb-3" style={{ color: C.muted }}>
          Export the orthomosaic from your mapping software as JPG or PNG. It becomes the main image on the client's page.
        </p>
        <WeekMediaRow week={week} label={`Capture · ${week.date}`}
          onAddMedia={(n, item) => onAddMedia(site.id, n, item)}
          onRemoveMedia={(n, id) => onRemoveMedia(site.id, n, id)} />
      </div>

      <p className="font-mono text-[10px] mt-6" style={{ color: C.faint }}>
        Client coming back for regular flights? Edit this project in Admin controls and change its type to Construction.
        This capture becomes the first flight of their progress timeline.
      </p>
    </div>
  );
}

// Date chips for a single-visit project that has more than one capture.
function VisitPicker({ weeks, value, onChange }) {
  return (
    <div className="no-print flex items-center gap-2 mb-4 flex-wrap">
      <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>Visit</span>
      {[...weeks].reverse().map((w) => (
        <button key={w.n} onClick={() => onChange(w.n)}
          className="btn-modern px-3 py-1.5 rounded-md font-mono text-[11px]"
          style={{ background: value === w.n ? C.cyan : C.panel2, color: value === w.n ? C.onAccent : C.muted }}>
          {w.date}
        </button>
      ))}
    </div>
  );
}

function SiteDetail({ site, onBack, onPreviewClient, onGoToIngest, onUpdateTrades, onUpdateNote, onAddMedia, onRemoveMedia, onUpdateListingDescription, cloudSync, onExport }) {
  const weeks = site._weeks;
  const [selected, setSelected] = useState(() =>
    weeks.length >= 2 ? [weeks[weeks.length - 2].n, weeks[weeks.length - 1].n] : weeks.length === 1 ? [weeks[0].n] : []
  );
  const [showShare, setShowShare] = useState(false);

  const toggle = (n) => {
    setSelected((sel) => {
      if (sel.includes(n)) return sel.length === 1 ? sel : sel.filter((x) => x !== n);
      if (sel.length < 2) return [...sel, n].sort((a, b) => a - b);
      return [n];
    });
  };

  const sorted = [...selected].sort((a, b) => a - b);
  const weekA = weeks.find((w) => w.n === sorted[0]);
  const weekB = weeks.find((w) => w.n === (sorted[1] ?? sorted[0]));
  const Icon = site.icon;

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 mb-4 font-mono text-[11px]" style={{ color: C.faint }}>
        <ArrowLeft size={13} /> All sites
      </button>
      <div className="flex items-start justify-between gap-3 mb-1 flex-wrap">
        <div className="flex items-center gap-2">
          <Icon size={18} color={C.cyan} />
          <h1 className="font-display text-2xl font-semibold" style={{ color: C.text }}>{site.name}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => onPreviewClient(site.id, "pdf")}
            className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-body text-xs font-medium"
            style={{ background: C.panel2, color: C.muted, border: `1px solid ${C.line}` }}>
            <FileText size={13} /> PDF report
          </button>
          <button onClick={() => onExport(site)}
            className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-body text-xs font-medium"
            style={{ background: C.panel2, color: C.muted, border: `1px solid ${C.line}` }}>
            <Download size={13} /> Export project file
          </button>
          <button onClick={() => setShowShare(true)}
            className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-body text-xs font-medium"
            style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.cyanDim}` }}>
            <Share2 size={13} /> Share with client
          </button>
        </div>
      </div>
      <div className="font-mono text-xs mb-6 flex items-center gap-1.5" style={{ color: C.faint }}>
        <MapPin size={12} /> {site.address}
      </div>

      {site.mode === "realEstate" ? (
        <RealEstateBody site={site} onGoToIngest={onGoToIngest} onUpdateDescription={onUpdateListingDescription} />
      ) : site.mode === "oneTime" ? (
        <OneTimeBody site={site} onGoToIngest={onGoToIngest} onUpdateNote={onUpdateNote}
          onAddMedia={onAddMedia} onRemoveMedia={onRemoveMedia} />
      ) : weeks.length === 0 ? (
        <div className="rounded-xl p-8 text-center font-body text-sm flex flex-col items-center gap-3" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
          <Satellite size={20} color={C.faint} />
          <span>No flights logged yet for this project.</span>
          <button onClick={onGoToIngest}
            className="btn-modern flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-body text-xs font-medium"
            style={{ background: C.cyan, color: "#FFFFFF" }}>
            <FolderInput size={13} /> Add the first capture
          </button>
        </div>
      ) : (
        <>
          <div className="mb-4">
            <FlightLogStrip weeks={weeks} selected={selected} onToggle={toggle} />
          </div>
          {selected.length < 2 ? (
            <SingleFlightView site={site} week={weekA}
              note={weeks.length === 1
                ? "One capture logged so far. Add another flight to unlock comparisons."
                : "Select one more capture on the flight log to build a comparison."} />
          ) : (
            <MediaWorkspace site={site} weekA={weekA} weekB={weekB} />
          )}

          <div className="mt-6">
            <h2 className="font-display text-base font-semibold mb-3" style={{ color: C.text }}>Trades on site</h2>
            <div className="space-y-2">
              {[...weeks].reverse().map((w) => (
                <WeekTradesRow key={w.n} week={w} onSave={(n, trades) => onUpdateTrades(site.id, n, trades)} />
              ))}
            </div>
          </div>

          <div className="mt-6">
            <div className="flex items-center gap-2 mb-1">
              <ScrollText size={15} color={C.cyan} />
              <h2 className="font-display text-base font-semibold" style={{ color: C.text }}>Site activity narratives</h2>
            </div>
            <p className="font-body text-xs mb-3" style={{ color: C.muted }}>
              Build a documented record of what happened on site each week — write it yourself or generate a draft from the logged trades.
            </p>
            <div className="space-y-2">
              {[...weeks].reverse().map((w) => (
                <WeekNoteRow key={w.n} site={site} week={w}
                  onSave={(n, text, mode) => onUpdateNote(site.id, n, text, mode)} />
              ))}
            </div>
          </div>

          <div className="mt-6">
            <h2 className="font-display text-base font-semibold mb-1" style={{ color: C.text }}>Media library</h2>
            <p className="font-body text-xs mb-3" style={{ color: C.muted }}>
              Attach panoramas, walkthrough video, or standalone ortho exports to any flight — viewable from the tabs above alongside stills.
            </p>
            <div className="space-y-2">
              {[...weeks].reverse().map((w) => (
                <WeekMediaRow key={w.n} week={w}
                  onAddMedia={(n, item) => onAddMedia(site.id, n, item)}
                  onRemoveMedia={(n, id) => onRemoveMedia(site.id, n, id)} />
              ))}
            </div>
          </div>
        </>
      )}

      {showShare && (
        <ShareModal site={site} cloudSync={cloudSync} onExport={() => { setShowShare(false); onExport(site); }}
          onClose={() => setShowShare(false)}
          onPreview={() => { setShowShare(false); onPreviewClient(site.id); }} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Receiving engine — batch ingest from DJI Air 3S                     */
/* ------------------------------------------------------------------ */
const TRADE_CATEGORIES = [
  {
    category: "Sitework and earthwork",
    trades: [
      "Surveying / layout", "Demolition", "Clearing and grubbing", "Excavation and grading",
      "Erosion control", "Site utilities (storm, sanitary, water)", "Dewatering",
      "Paving (asphalt and concrete)", "Landscaping and irrigation", "Fencing",
    ],
  },
  {
    category: "Foundations and structure",
    trades: [
      "Deep foundations (piles, caissons, piers)", "Shoring", "Concrete formwork",
      "Rebar / reinforcing steel", "Concrete placement and finishing", "Precast concrete",
      "Structural steel erection", "Miscellaneous metals (stairs, railings, embeds)",
      "Masonry", "Carpentry / wood framing", "Crane and rigging",
    ],
  },
  {
    category: "Building envelope",
    trades: [
      "Roofing", "Waterproofing and damp-proofing", "Insulation", "Air and vapor barriers",
      "Exterior cladding / siding / metal panels", "Curtain wall and storefront glazing",
      "Windows and doors", "Sheet metal and flashing", "Caulking and sealants",
    ],
  },
  {
    category: "MEP (mechanical, electrical, plumbing)",
    trades: [
      "Plumbing", "HVAC / mechanical", "Sheet metal ductwork", "Pipefitting",
      "Fire protection / sprinklers", "Electrical", "Low-voltage (data, telecom, AV)",
      "Fire alarm", "Security and access control", "Controls / building automation",
      "Test and balance (TAB)",
    ],
  },
  {
    category: "Interiors and finishes",
    trades: [
      "Metal stud framing", "Drywall and taping", "Acoustical ceilings",
      "Painting and wall coverings", "Flooring (tile, carpet, resilient, epoxy)",
      "Millwork and casework", "Doors, frames, and hardware",
      "Specialties (toilet partitions, signage, lockers)", "Elevators and conveying systems",
    ],
  },
  {
    category: "Specialty and industrial",
    trades: [
      "Process piping", "Cleanroom construction", "Welding", "Insulation (mechanical/pipe)",
      "Commissioning", "Equipment setting / millwrights", "Scaffolding",
      "Fireproofing and firestopping",
    ],
  },
  {
    category: "Site support",
    trades: [
      "General labor and cleanup", "Traffic control / flagging",
      "Temporary facilities (power, trailers, toilets)", "Material hauling and trucking", "Safety",
    ],
  },
];

function TradesEditor({ trades, onChange }) {
  const [filter, setFilter] = useState("");
  const toggle = (t) => {
    onChange(trades.includes(t) ? trades.filter((x) => x !== t) : [...trades, t]);
  };
  const q = filter.trim().toLowerCase();
  const visible = q
    ? TRADE_CATEGORIES.map((c) => ({ ...c, trades: c.trades.filter((t) => t.toLowerCase().includes(q)) })).filter((c) => c.trades.length)
    : TRADE_CATEGORIES;

  return (
    <div>
      <input type="text" value={filter} onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter trades…"
        className="w-full rounded-lg px-3 py-1.5 mb-3 font-body text-xs outline-none" style={inputStyle} />
      <div className="max-h-72 overflow-y-auto pr-1 space-y-3">
        {visible.map((c) => (
          <div key={c.category}>
            <div className="font-mono text-[9px] uppercase tracking-widest mb-1.5" style={{ color: C.faint }}>{c.category}</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5">
              {c.trades.map((t) => (
                <label key={t} className="flex items-center gap-2 cursor-pointer font-body text-xs" style={{ color: C.text }}>
                  <input type="checkbox" checked={trades.includes(t)} onChange={() => toggle(t)} className="w-4 h-4 shrink-0 accent-blue-600" />
                  {t}
                </label>
              ))}
            </div>
          </div>
        ))}
        {!visible.length && (
          <div className="font-mono text-[11px]" style={{ color: C.faint }}>No trades match "{filter}"</div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Media library — panoramas, video, and ortho exports per flight      */
/* ------------------------------------------------------------------ */
const MEDIA_TABS = [
  { id: "still", label: "Stills", icon: SlidersHorizontal },
  { id: "panorama", label: "Panoramas", icon: ImageIcon },
  { id: "video", label: "Videos", icon: Video },
  { id: "ortho", label: "Ortho", icon: Layers },
];
const EXTRA_MEDIA_TYPES = MEDIA_TABS.filter((t) => t.id !== "still");

// Attachments of one type for a flight. The Ortho tab shows only orthomosaics that
// were actually attached (exported from mapping software); the app doesn't stitch
// one itself.
function mediaForWeek(week, type) {
  return (week.media || []).filter((m) => m.type === type);
}

function orthoImages(week) {
  return mediaForWeek(week, "ortho").filter((m) => m.url && !m.url.startsWith("data:video"));
}

// The latest flight on this project captured on or before the given date: the one a
// new batch is compared against.
function priorFlight(site, captureDateIso) {
  const t = new Date(`${captureDateIso}T00:00:00`).getTime();
  const earlier = (site?._weeks || []).filter((w) => weekSortTime(w) <= t);
  return earlier.length ? earlier[earlier.length - 1] : null;
}

const STEP_STATE = { pending: "pending", active: "active", done: "done", skipped: "skipped" };

function StepRow({ step }) {
  const Icon = step.icon;
  const lit = step.state === "done" || step.state === "active";
  return (
    <div className="flex items-start gap-3">
      <div className="pt-0.5">
        {step.state === "done" ? <CheckCircle2 size={16} color={C.ok} /> :
          step.state === "active" ? <Loader2 size={16} className="animate-spin" color={C.cyan} /> :
          step.state === "skipped" ? <Circle size={16} color={C.line} /> :
          <Circle size={16} color={C.faint} />}
      </div>
      <Icon size={13} color={lit ? C.muted : C.faint} className="mt-1" />
      <div>
        <div className="font-body text-sm" style={{ color: lit ? C.text : C.faint }}>{step.label}</div>
        {step.detail && <div className="font-mono text-[10.5px] mt-0.5" style={{ color: C.faint }}>{step.detail}</div>}
      </div>
    </div>
  );
}

const NEW_PROJECT = "__new__";
const FILE_ROLES = [
  { id: "photo", label: "Photo" },
  { id: "ortho", label: "Orthomosaic" },
  { id: "panorama", label: "Panorama" },
];
const TYPE_ICON = { "Residential listing": "Home", "Land / grading": "TreePine", "Industrial / warehouse": "Warehouse" };

function ReceivingEngine({ sites, onIngested, onIngestedListing, onCreateProject, onOpenSite }) {
  // received: { id, file, name, preview, meta, role }  (preview = small object URL thumbnail)
  const [received, setReceived] = useState([]);
  const [reading, setReading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [rejected, setRejected] = useState(null);  // note about files that can't be used
  const [gpsMatch, setGpsMatch] = useState(null); // result of matchSiteByGps
  const [siteId, setSiteId] = useState(null);     // a project id, NEW_PROJECT, or null
  const [newProject, setNewProject] = useState({ kind: "oneTime", name: "", client: "", address: "", type: "Other" });
  const [steps, setSteps] = useState(null);       // null until "Process batch"
  const [processed, setProcessed] = useState(null); // { photos, media, summary, prior, target, isNew }
  const [running, setRunning] = useState(false);
  const [tradesOnSite, setTradesOnSite] = useState([]);
  const [clientNote, setClientNote] = useState("");
  const [captureDate, setCaptureDate] = useState(() => new Date().toISOString().slice(0, 10));
  const cancelRef = useRef(false);
  const todayIso = new Date().toISOString().slice(0, 10);

  const isNew = siteId === NEW_PROJECT;
  const site = isNew ? null : sites.find((s) => s.id === siteId);
  const targetMode = isNew ? newProject.kind : normalizeMode(site?.mode);
  const isRealEstate = targetMode === "realEstate";
  const withGps = received.filter((r) => hasGps(r.meta)).length;
  const ready = received.length > 0 && (isNew ? !!newProject.name.trim() : !!site);

  const receivedRef = useRef(received);
  receivedRef.current = received;
  useEffect(() => () => {
    cancelRef.current = true;
    receivedRef.current.forEach((r) => r.preview && URL.revokeObjectURL(r.preview));
  }, []);

  const handleFiles = async (fileList) => {
    const all = Array.from(fileList || []);
    const files = all.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
    const tiffs = all.filter((f) => /\.tiff?$/i.test(f.name) || f.type === "image/tiff").length;
    const other = all.length - files.length - tiffs;
    setRejected(tiffs || other
      ? [tiffs && `${tiffs} GeoTIFF file${tiffs > 1 ? "s" : ""} skipped: browsers can't display GeoTIFF, so export the orthomosaic as JPG or PNG.`,
         other && `${other} file${other > 1 ? "s" : ""} skipped: only JPG, PNG and WebP images can be received here.`].filter(Boolean).join(" ")
      : null);
    if (!files.length) return;
    setReading(true);
    const seed = Date.now();
    const entries = await Promise.all(files.map(async (file, i) => {
      const meta = await readFileMeta(file);
      return { id: `batch-${seed}-${i}`, file, name: file.name, preview: URL.createObjectURL(file), meta, role: guessFileRole(file, meta) };
    }));
    const next = [...received, ...entries];
    setReceived(next);
    setReading(false);

    const match = matchSiteByGps(next.map((r) => r.meta), sites);
    setGpsMatch(match);
    if (match.matched) setSiteId(match.best.site.id);
    else if (!siteId) setSiteId(NEW_PROJECT);
    const dates = next.map((r) => r.meta.takenAt).filter(Boolean).sort();
    if (dates.length) setCaptureDate(dates[0].slice(0, 10));
    setSteps(null); setProcessed(null);
  };

  const setRole = (id, role) => setReceived((prev) => prev.map((r) => (r.id === id ? { ...r, role } : r)));
  const removeFile = (id) => setReceived((prev) => {
    const gone = prev.find((r) => r.id === id);
    if (gone?.preview) URL.revokeObjectURL(gone.preview);
    return prev.filter((r) => r.id !== id);
  });

  const clearBatch = () => {
    received.forEach((r) => r.preview && URL.revokeObjectURL(r.preview));
    setReceived([]); setGpsMatch(null); setSiteId(null); setSteps(null); setProcessed(null); setRejected(null);
    setTradesOnSite([]); setClientNote(""); setCaptureDate(new Date().toISOString().slice(0, 10));
    setNewProject({ kind: "oneTime", name: "", client: "", address: "", type: "Other" });
  };

  const setStep = (i, patch) => setSteps((prev) => prev.map((s, k) => (k === i ? { ...s, ...patch } : s)));

  // Runs the real work, one step at a time, and reports what each step found.
  const begin = async () => {
    if (!ready) return;
    cancelRef.current = false;
    setRunning(true);
    const centre = batchCentre(received.map((r) => r.meta));
    const target = isNew
      ? makeNewProject({
          name: newProject.name.trim(), client: newProject.client.trim() || "Unassigned", address: newProject.address.trim(),
          type: newProject.type, iconKey: TYPE_ICON[newProject.type] || "Building2", mode: newProject.kind,
          lat: centre?.lat, lon: centre?.lon,
        }, sites.map((s) => s.id))
      : site;
    const mode = normalizeMode(target.mode);
    const compares = mode === "construction";
    const prior = compares ? priorFlight(target, captureDate) : null;
    const total = received.length;
    const plan = [
      { key: "meta", label: "Read location and camera data", icon: Compass, state: STEP_STATE.done,
        detail: withGps
          ? `${withGps} of ${total} files carry GPS`
          : "No GPS in these files. That's fine: nothing below needs it." },
      { key: "match", label: isRealEstate ? "Match the batch to the listing" : "Match the batch to the project", icon: MapPin,
        state: STEP_STATE.done,
        detail: isNew
          ? `New ${MODE_LABEL[mode].toLowerCase()} project: ${target.name}` + (centre ? " (map pin set from the photos' GPS)" : "")
          : gpsMatch?.matched && gpsMatch.best.site.id === target.id
            ? `Photos centred ${formatDistance(gpsMatch.best.distanceM)} from the ${target.name} map pin`
            : `Assigned by hand to ${target.name}` },
      { key: "copies", label: "Make web-size copies", icon: Images, state: STEP_STATE.pending, detail: null },
    ];
    if (compares) {
      plan.push({ key: "align", label: prior ? `Line up with matching photos from W${prior.n} (${prior.date})` : "Line up with the previous flight",
        icon: SlidersHorizontal, state: STEP_STATE.pending, detail: null });
      plan.push({ key: "change", label: "Measure what changed", icon: TrendingUp, state: STEP_STATE.pending, detail: null });
    }
    setSteps(plan);

    // Web-size copies: photos at 2048 px, orthomosaics and panoramas up to 4096 px.
    // These are what the app keeps and shows.
    const copiesIdx = 2;
    setStep(copiesIdx, { state: STEP_STATE.active, detail: `0 of ${total}` });
    const photos = [], media = [];
    for (let i = 0; i < total; i++) {
      if (cancelRef.current) return;
      const r = received[i];
      const role = isRealEstate ? "photo" : r.role;
      let copy;
      try { copy = role === "photo" ? await makeWorkingCopy(r.file) : await makeWorkingCopy(r.file, 4096, 0.85); }
      catch { continue; }
      if (role === "photo") {
        const m = r.meta || {};
        photos.push({
          id: `${target.id}-${isRealEstate ? "listing" : "cap"}-${Date.now()}-${i}`,
          dataUrl: copy.dataUrl,
          name: r.name,
          ...(hasGps(m) ? { lat: m.lat, lon: m.lon } : {}),
          ...(Number.isFinite(m.altitude) ? { altitude: m.altitude } : {}),
          ...(Number.isFinite(m.relAltitude) ? { relAltitude: m.relAltitude } : {}),
          ...(Number.isFinite(m.gimbalYaw) ? { gimbalYaw: m.gimbalYaw } : {}),
          ...(Number.isFinite(m.gimbalPitch) ? { gimbalPitch: m.gimbalPitch } : {}),
          ...(m.takenAt ? { takenAt: m.takenAt } : {}),
        });
      } else {
        media.push({ id: `${target.id}-${role}-${Date.now()}-${i}`, type: role, url: copy.dataUrl, name: r.name, width: copy.width, height: copy.height });
      }
      setStep(copiesIdx, { detail: `${i + 1} of ${total}` });
    }
    const skippedCopies = total - photos.length - media.length;
    const orthoCount = media.filter((m) => m.type === "ortho").length;
    const panoCount = media.length - orthoCount;
    setStep(copiesIdx, {
      state: STEP_STATE.done,
      detail: [`${photos.length} photo${photos.length === 1 ? "" : "s"}`,
        orthoCount && `${orthoCount} orthomosaic${orthoCount > 1 ? "s" : ""}`,
        panoCount && `${panoCount} panorama${panoCount > 1 ? "s" : ""}`].filter(Boolean).join(", ") + " ready"
        + (skippedCopies ? `, ${skippedCopies} couldn't be read` : ""),
    });

    let summary = null;
    if (compares) {
      const alignIdx = 3, changeIdx = 4;
      if (!prior) {
        setStep(alignIdx, { state: STEP_STATE.skipped, detail: "No earlier flight on this project to compare with" });
        setStep(changeIdx, { state: STEP_STATE.skipped, detail: "This flight becomes the baseline" });
      } else if (!photos.length) {
        setStep(alignIdx, { state: STEP_STATE.skipped, detail: "No loose photos in this batch. Orthomosaics are lined up on the Ortho tab instead." });
        setStep(changeIdx, { state: STEP_STATE.skipped, detail: "No photo change figure for this flight" });
      } else {
        setStep(alignIdx, { state: STEP_STATE.active, detail: "Pairing photos taken from the same spot…" });
        const pairs = await pairWeekPhotos(prior, { photos });
        const how = pairs[0]?.how;
        let alignedCount = 0;
        for (let k = 0; k < pairs.length; k++) {
          if (cancelRef.current) return;
          setStep(alignIdx, { detail: `${k} of ${pairs.length} pairs lined up so far` });
          const { a, b } = pairs[k];
          let r = null;
          try { r = await compareImages(a.dataUrl, b.dataUrl); } catch { r = null; }
          const t = photos.find((p) => p.id === b.id);
          if (t) {
            t.compare = {
              flightId: prior.id || null,
              photoId: a.id,
              aligned: !!(r && r.aligned),
              percent: r && r.aligned && Number.isFinite(r.percent) ? Math.round(r.percent * 10) / 10 : null,
              overlap: r && r.aligned && Number.isFinite(r.overlap) ? Math.round(r.overlap * 100) / 100 : null,
              inliers: r ? r.inlierCount : 0,
            };
          }
          if (r && r.aligned) alignedCount++;
        }
        const unpaired = photos.length - pairs.length;
        setStep(alignIdx, {
          state: STEP_STATE.done,
          detail: pairs.length
            ? `${alignedCount} of ${pairs.length} pairs lined up` +
              (how === "gps" ? " (paired by GPS)" : how === "look" ? " (paired by appearance)" : "") +
              (unpaired > 0 ? `; ${unpaired} photos had no match in W${prior.n}` : "")
            : `None of these photos were taken from the same spot as W${prior.n}'s`,
        });
        summary = flightAnalysisSummary({ photos });
        setStep(changeIdx, {
          state: summary && summary.medianPercent !== null ? STEP_STATE.done : STEP_STATE.skipped,
          detail: summary && summary.medianPercent !== null
            ? `Median ${summary.medianPercent.toFixed(1)}% of shared ground changed across ${summary.alignedCount} lined-up pairs`
            : "No change figure: nothing could be lined up",
        });
      }
    }
    setProcessed({ photos, media, summary, prior, target, isNew, mode });
    setRunning(false);
  };

  const finish = () => {
    if (!processed || !(processed.photos.length || processed.media.length)) return;
    const { target, mode } = processed;
    const displayDate = formatShortDate(new Date(`${captureDate}T00:00:00`));
    if (processed.isNew) onCreateProject(target);
    if (mode === "realEstate") {
      onIngestedListing(target.id, { photos: processed.photos, capturedDate: displayDate });
    } else {
      const note = clientNote.trim();
      onIngested(target.id, {
        id: generateFlightId(target.id),
        n: 0, // recomputed from capturedAt by renumberWeeksByDate in App()
        date: displayDate,
        capturedAt: captureDate,
        real: true,
        dataUrl: processed.photos[0]?.dataUrl || processed.media[0]?.url,
        sourceCount: processed.photos.length + processed.media.length,
        trades: mode === "construction" ? tradesOnSite : [],
        photos: processed.photos,
        media: processed.media,
        ...(note ? { note, noteMode: "manual" } : {}),
      });
    }
    clearBatch();
    onOpenSite(target.id);
  };

  const done = !!processed && !running;
  const doneMode = processed?.mode;
  const field = "w-full mt-1.5 rounded-lg px-3 py-2 font-body text-sm outline-none";
  const label = "font-mono text-[10px] uppercase tracking-widest block mt-3";

  return (
    <div>
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-1">
          <FolderInput size={18} color={C.cyan} />
          <h1 className="font-display text-2xl font-semibold" style={{ color: C.text }}>Receiving engine</h1>
        </div>
        <p className="font-body text-sm" style={{ color: C.muted }}>
          Drop everything from one flight: the drone photos, plus any orthomosaic or panorama you exported (JPG or PNG).
          Pick the client's project, or start a new one right here for a one-time job. GPS in the photos is used to find
          the project when it's there, but nothing needs it.
        </p>
      </div>

      {received.length === 0 && (
        <div onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
          className="rounded-xl p-10 flex flex-col items-center justify-center text-center gap-3 transition-colors"
          style={{ background: C.panel, border: `2px dashed ${dragOver ? C.cyan : C.line}` }}>
          <div className="w-14 h-14 rounded-full flex items-center justify-center" style={{ background: C.panel2 }}>
            {reading ? <Loader2 size={22} className="animate-spin" color={C.cyan} /> : <Plane size={22} color={C.cyan} />}
          </div>
          <div className="font-body text-sm" style={{ color: C.text }}>{reading ? "Reading photo data…" : "Drop a flight's photos and exports here"}</div>
          <div className="font-mono text-[11px]" style={{ color: C.faint }}>JPG, PNG or WebP · any number of files · one photo is enough</div>
          <label className="btn-modern mt-2 px-4 py-2 rounded-lg font-body text-xs cursor-pointer flex items-center gap-2"
            style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.cyanDim}` }}>
            <ImagePlus size={13} /> Choose files
            <input type="file" accept="image/jpeg,image/png,image/webp,.tif,.tiff" multiple className="hidden"
              onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
      )}

      {rejected && (
        <div className="mt-3 mb-3 flex items-start gap-2 px-3.5 py-2.5 rounded-xl font-body text-xs"
          style={{ background: "#FFF7E6", border: "1px solid #F2C46D", color: "#7A5300" }}>
          <AlertCircle size={14} className="shrink-0 mt-0.5" /> <span>{rejected}</span>
        </div>
      )}

      {received.length > 0 && (
        <>
          <div className="rounded-xl p-4 mb-4 flex items-center justify-between flex-wrap gap-3"
            style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex items-center gap-2">
              <Images size={15} color={C.cyan} />
              <span className="font-body text-sm" style={{ color: C.text }}>
                {received.length} file{received.length === 1 ? "" : "s"} received{withGps ? ` · ${withGps} with GPS` : ""}
              </span>
            </div>
            {!steps && (
              <div className="flex items-center gap-3">
                <label className="font-mono text-[10px] uppercase tracking-wide cursor-pointer" style={{ color: C.cyan }}>
                  Add more
                  <input type="file" accept="image/jpeg,image/png,image/webp,.tif,.tiff" multiple className="hidden"
                    onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }} />
                </label>
                <button onClick={clearBatch} className="font-mono text-[10px] uppercase tracking-wide" style={{ color: C.faint }}>
                  Clear batch
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl p-4 mb-4 overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex gap-3">
              {received.map((r) => (
                <div key={r.id} className="shrink-0 w-32 rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}`, background: C.panel2 }}>
                  <div className="relative w-full" style={{ aspectRatio: "4/3" }}>
                    <img src={r.preview} className="w-full h-full object-cover" loading="lazy" />
                    {!steps && (
                      <button onClick={() => removeFile(r.id)} className="absolute top-1 right-1 rounded-full p-0.5"
                        style={{ background: "rgba(10,14,20,0.6)" }} aria-label={`Remove ${r.name}`}>
                        <X size={10} color="#fff" />
                      </button>
                    )}
                  </div>
                  <div className="p-1.5 font-mono text-[8.5px] leading-tight" style={{ color: C.faint }}>
                    {!isRealEstate && (
                      <select value={r.role} disabled={!!steps} onChange={(e) => setRole(r.id, e.target.value)}
                        aria-label={`What ${r.name} is`}
                        className="w-full mb-1 rounded px-1 py-0.5 font-mono text-[9.5px] outline-none" style={inputStyle}>
                        {FILE_ROLES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                      </select>
                    )}
                    <div className="truncate" title={r.name}>{r.name}</div>
                    {hasGps(r.meta) ? (
                      <div>{r.meta.lat.toFixed(5)}, {r.meta.lon.toFixed(5)}
                        {Number.isFinite(r.meta.relAltitude) ? ` · ${Math.round(r.meta.relAltitude * 3.28084)} ft` : ""}</div>
                    ) : r.meta.takenAt ? (
                      <div>{r.meta.takenAt.replace("T", " ").slice(0, 16)}</div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            {!isRealEstate && (
              <div className="font-mono text-[10px] mt-3" style={{ color: C.faint }}>
                Set what each file is. Orthomosaics and panoramas are kept at higher resolution and shown as the site's main image.
              </div>
            )}
          </div>

          {!steps && (
            <div className="fade-in-up rounded-xl p-5 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-2 mb-3 flex-wrap">
                {gpsMatch?.matched ? (
                  <>
                    <ShieldCheck size={14} color={C.ok} />
                    <span className="font-body text-sm" style={{ color: C.text }}>
                      Matched by GPS: <span style={{ color: C.cyan, fontWeight: 600 }}>{gpsMatch.best.site.name}</span>
                    </span>
                    <Badge tone="ok">{formatDistance(gpsMatch.best.distanceM)} from map pin</Badge>
                  </>
                ) : (
                  <>
                    <Compass size={14} color={C.faint} />
                    <span className="font-body text-sm" style={{ color: C.muted }}>
                      {!gpsMatch?.centre
                        ? "No GPS in these files, so choose the project, or start a new one."
                        : gpsMatch.best
                          ? `No project pin near these photos (closest is ${gpsMatch.best.site.name}, ${formatDistance(gpsMatch.best.distanceM)} away). Choose the project, or start a new one.`
                          : "No existing project has a map pin to match against. Choose the project, or start a new one."}
                    </span>
                  </>
                )}
              </div>
              <label className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>
                {gpsMatch?.matched ? "Not this project? Choose another" : "Project"}
              </label>
              <select value={siteId || ""} onChange={(e) => setSiteId(e.target.value || null)}
                className={field} style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
                <option value="">Choose a project…</option>
                <option value={NEW_PROJECT}>+ New client or project</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({MODE_LABEL[normalizeMode(s.mode)]})</option>)}
              </select>

              {isNew && (
                <div className="mt-3 rounded-lg p-4" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                  <div className="flex items-center gap-1.5 mb-3 font-body text-sm font-medium" style={{ color: C.text }}>
                    <UserPlus size={14} color={C.cyan} /> New project
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-1">
                    {[
                      { id: "oneTime", title: "Single visit", desc: "One capture to show and hand over" },
                      { id: "construction", title: "Ongoing", desc: "Repeat flights, compared over time" },
                    ].map((m) => {
                      const on = newProject.kind === m.id;
                      return (
                        <button key={m.id} type="button" onClick={() => setNewProject((p) => ({ ...p, kind: m.id }))}
                          className="rounded-lg px-3 py-2 text-left"
                          style={{ background: on ? C.cyan : C.panel, border: `1px solid ${on ? C.cyan : C.line}` }}>
                          <div className="font-body text-xs font-semibold" style={{ color: on ? C.onAccent : C.text }}>{m.title}</div>
                          <div className="font-mono text-[9.5px] mt-0.5" style={{ color: on ? "rgba(255,255,255,0.85)" : C.faint }}>{m.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                  <label className={label} style={{ color: C.faint }}>Project name</label>
                  <input value={newProject.name} onChange={(e) => setNewProject((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Smith barn and lot" className={field} style={{ ...inputStyle, background: C.panel }} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
                    <div>
                      <label className={label} style={{ color: C.faint }}>Client</label>
                      <input value={newProject.client} onChange={(e) => setNewProject((p) => ({ ...p, client: e.target.value }))}
                        className={field} style={{ ...inputStyle, background: C.panel }} />
                    </div>
                    <div>
                      <label className={label} style={{ color: C.faint }}>Site type</label>
                      <select value={newProject.type} onChange={(e) => setNewProject((p) => ({ ...p, type: e.target.value }))}
                        className={field} style={{ ...inputStyle, background: C.panel }}>
                        {TYPE_PRESETS.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  </div>
                  <label className={label} style={{ color: C.faint }}>Address</label>
                  <input value={newProject.address} onChange={(e) => setNewProject((p) => ({ ...p, address: e.target.value }))}
                    className={field} style={{ ...inputStyle, background: C.panel }} />
                  <div className="font-mono text-[10px] mt-2" style={{ color: C.faint }}>
                    {withGps
                      ? "The map pin is set from the photos' GPS."
                      : "No map pin needed. You can add one later in Admin controls."}
                    {" "}An access code for the client is made automatically.
                  </div>
                </div>
              )}
              {site && targetMode === "oneTime" && site._weeks.length > 0 && (
                <div className="font-mono text-[10px] mt-2" style={{ color: C.faint }}>
                  {site.name} already has a capture from {site._weeks[site._weeks.length - 1].date}. This one is added as another
                  visit; the client can pick between visits.
                </div>
              )}

              <label className={label} style={{ color: C.faint }}>Capture date</label>
              <input type="date" value={captureDate} max={todayIso}
                onChange={(e) => setCaptureDate(e.target.value)}
                className={field} style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
              <div className="font-mono text-[10px] mt-1.5" style={{ color: C.faint }}>
                {received.some((r) => r.meta.takenAt)
                  ? "Taken from the photos' own capture time. Change it only if the drone's clock was wrong."
                  : "These files don't carry a capture time, so this defaults to today. Set the real flight date if it was another day."}
              </div>
              <button onClick={begin} disabled={!ready}
                className="btn-modern w-full mt-4 py-3 rounded-lg font-body text-sm font-medium flex items-center justify-center gap-2"
                style={{ background: ready ? C.cyan : C.line, color: C.onAccent, boxShadow: ready ? "0 8px 24px -8px rgba(28,100,214,0.4)" : "none", cursor: ready ? "pointer" : "not-allowed" }}>
                <Upload size={15} /> Process batch
              </button>
              {isNew && !newProject.name.trim() && (
                <div className="font-mono text-[10px] mt-2 text-center" style={{ color: C.faint }}>Give the new project a name to continue.</div>
              )}
            </div>
          )}

          {steps && (
            <div className="fade-in-up rounded-xl p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="space-y-3">
                {steps.map((step) => <StepRow key={step.key} step={step} />)}
              </div>
              {running && (
                <p className="font-mono text-[10.5px] mt-4" style={{ color: C.faint }}>
                  Keep this page open until processing finishes.
                </p>
              )}
              {done && (
                <div className="fade-in-up mt-5 pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
                  <div className="flex items-center gap-2 mb-3 font-body text-sm" style={{ color: C.ok }}>
                    <CheckCircle2 size={15} /> {processed.photos.length + processed.media.length} files processed
                  </div>
                  <p className="font-mono text-[11px] mb-4" style={{ color: C.faint }}>
                    {doneMode === "realEstate"
                      ? "These photos become this listing's current aerial set, replacing any prior upload."
                      : doneMode === "oneTime"
                        ? "This capture becomes the client's site page, with a PDF report and downloads."
                        : processed.summary
                          ? "Each lined-up photo's change figure is saved with the flight and used in the client report."
                          : processed.prior
                            ? "Nothing lined up with the previous flight, so the client report won't give a change figure for this flight."
                            : "This is the first flight on this project. The next flight will be compared against it."}
                  </p>
                  {doneMode === "construction" && (
                    <div className="rounded-lg p-4 mb-4" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                      <div className="font-mono text-[10px] uppercase tracking-widest mb-3" style={{ color: C.faint }}>
                        Trades on site this flight
                      </div>
                      <TradesEditor trades={tradesOnSite} onChange={setTradesOnSite} />
                    </div>
                  )}
                  {doneMode === "oneTime" && (
                    <div className="rounded-lg p-4 mb-4" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                      <label className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>
                        Notes for the client (optional)
                      </label>
                      <textarea value={clientNote} onChange={(e) => setClientNote(e.target.value)} rows={3}
                        placeholder="Shown at the top of their page and in the PDF. You can add or change this later."
                        className="w-full mt-1.5 rounded-lg px-3 py-2 font-body text-xs outline-none resize-none" style={inputStyle} />
                    </div>
                  )}
                  <button onClick={finish} disabled={!(processed.photos.length || processed.media.length)}
                    className="btn-modern w-full py-2.5 rounded-lg font-body text-sm font-medium"
                    style={{ background: C.cyan, color: C.onAccent }}>
                    {doneMode === "realEstate" ? "Save aerial photos"
                      : doneMode === "oneTime" ? (processed.isNew ? "Create project & open site" : "Save capture & open site")
                      : processed.isNew ? "Create project & add first flight" : "Add to flight log & compare"}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Quick compare (ad-hoc, no site required)                            */
/* ------------------------------------------------------------------ */
function QuickCompare() {
  const [aUrl, setAUrl] = useState(null);
  const [bUrl, setBUrl] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("slider");
  const [opacity, setOpacity] = useState(85);
  const [busy, setBusy] = useState(false);

  const readFile = async (f, setUrl) => {
    if (!f) return;
    setError(null);
    try { setUrl((await makeWorkingCopy(f, 2400)).dataUrl); }
    catch (e) { setError(e.message || "Couldn't read that image."); }
  };

  useEffect(() => {
    if (!aUrl || !bUrl) return;
    let cancelled = false;
    setBusy(true); setResult(null);
    compareImages(aUrl, bUrl)
      .then((r) => { if (!cancelled) setResult(r); })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [aUrl, bUrl]);

  const Slot = ({ label, url, onPick }) => (
    <label className="btn-modern flex-1 rounded-xl flex flex-col items-center justify-center gap-2 p-6 cursor-pointer text-center"
      style={{ background: C.panel, border: `1px dashed ${C.line}`, aspectRatio: `${W}/${H}` }}>
      {url ? <img src={url} className="w-full h-full object-cover rounded-lg" /> : (
        <>
          <ImagePlus size={18} color={C.faint} />
          <span className="font-body text-xs" style={{ color: C.muted }}>{label}</span>
        </>
      )}
      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onPick(e.target.files[0])} />
    </label>
  );

  const aspect = result ? `${result.width}/${result.height}` : `${W}/${H}`;

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold" style={{ color: C.text }}>Quick compare</h1>
        <p className="font-body text-sm mt-1" style={{ color: C.muted }}>
          Drop two photos or orthomosaic exports (JPG or PNG) of the same place. They're lined up on matching
          features, then compared.
        </p>
      </div>
      <div className="flex gap-4 mb-4">
        <Slot label="Before image" url={aUrl} onPick={(f) => readFile(f, setAUrl)} />
        <Slot label="After image" url={bUrl} onPick={(f) => readFile(f, setBUrl)} />
      </div>

      {error && (
        <div className="flex items-center gap-2 font-mono text-xs mb-4" style={{ color: C.orange }}>
          <AlertCircle size={14} /> {error}
        </div>
      )}

      {busy && (
        <div className="flex items-center gap-2 font-mono text-xs mb-4" style={{ color: C.muted }}>
          <Loader2 size={14} className="animate-spin" /> Lining up the two images and measuring change…
        </div>
      )}

      {result && !busy && (
        <div className="fade-in-up rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <div className="flex items-center gap-2">
              {[
                { id: "slider", label: "Slider", icon: SlidersHorizontal },
                { id: "side", label: "Side-by-side", icon: Columns },
                { id: "highlight", label: "Highlight", icon: Layers },
              ].map((t) => (
                <button key={t.id} onClick={() => setMode(t.id)}
                  className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-body"
                  style={{ background: mode === t.id ? C.cyan : C.panel2, color: mode === t.id ? C.onAccent : C.muted, fontWeight: mode === t.id ? 600 : 400 }}>
                  <t.icon size={13} /> {t.label}
                </button>
              ))}
            </div>
            <ChangeFigure result={result} compact />
          </div>
          {mode === "slider" && <SliderCompare before={result.aUrl} after={result.bUrl} labelBefore="Before" labelAfter="After" aspect={aspect} />}
          {mode === "side" && (
            <div className="grid grid-cols-2 gap-3">
              <div><img src={result.aUrl} className="w-full rounded-lg" style={{ border: `1px solid ${C.line}` }} /><div className="mt-2"><Badge>Before</Badge></div></div>
              <div><img src={result.bUrl} className="w-full rounded-lg" style={{ border: `1px solid ${C.line}` }} /><div className="mt-2"><Badge tone="cyan">After</Badge></div></div>
            </div>
          )}
          {mode === "highlight" && (result.maskUrl ? (
            <div>
              <div className="relative w-full rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
                <img src={result.bUrl} className="w-full block" />
                <img src={result.maskUrl} className="absolute inset-0 w-full h-full" style={{ opacity: opacity / 100 }} />
              </div>
              <div className="flex items-center gap-3 mt-3">
                <span className="font-mono text-[10px]" style={{ color: C.faint }}>OVERLAY</span>
                <input type="range" min="0" max="100" value={opacity} onChange={(e) => setOpacity(+e.target.value)} className="flex-1" />
                <span className="font-mono text-[10px] w-8 text-right" style={{ color: C.muted }}>{opacity}%</span>
              </div>
            </div>
          ) : (
            <div className="font-mono text-xs p-6 text-center" style={{ color: C.muted }}>
              No change highlight: these two images couldn't be lined up.
            </div>
          ))}
          <CompareFootnote result={result} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Printable PDF report — light "paper" layout, driven by window.print */
/* ------------------------------------------------------------------ */
const INK = { text: "#12161C", muted: "#5B6672", faint: "#93A0AD", line: "#E4E7EB", panel: "#F7F8FA" };

// Prints the report on this page as a PDF. The report is copied to the top level of
// the page first: inside the app it sits in containers that can cut printing to one
// page, while on its own it runs across as many pages as it needs.
function printReport() {
  const src = document.getElementById("printable-report");
  if (!src) { window.print(); return; }
  document.getElementById("print-root")?.remove();
  const root = document.createElement("div");
  root.id = "print-root";
  root.appendChild(src.cloneNode(true));
  document.body.appendChild(root);
  document.body.classList.add("printing");
  const cleanup = () => {
    root.remove();
    document.body.classList.remove("printing");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  // Let the copied images decode before the print dialog lays out the pages.
  const imgs = Array.from(root.querySelectorAll("img"));
  Promise.all(imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())))
    .then(() => window.print());
}

// The Wisconsin Aerial Imagery banner that heads every PDF report.
function ReportBanner() {
  return (
    <img src={reportBanner} alt="Wisconsin Aerial Imagery" className="block w-full"
      style={{ height: "auto", maxHeight: "none", objectFit: "cover" }} />
  );
}

function PrintableReport({ site, weekA, weekB, weeks }) {
  const hasComparison = weekA.n !== weekB.n;
  const [imgA, setImgA] = useState(null);
  const [imgB, setImgB] = useState(null);
  const [merged, setMerged] = useState(null);
  const [pct, setPct] = useState(null);
  const [allCaptures, setAllCaptures] = useState([]);
  const [loading, setLoading] = useState(true);

  const [cmp, setCmp] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      let mergeUrl = null, result = null, bOnly = null;

      if (hasComparison) {
        // Compares the first pair of photos taken from the same spot in both flights.
        const pairs = await pairWeekPhotos(weekA, weekB);
        if (pairs.length) {
          result = await compareImages(pairs[0].a.dataUrl, pairs[0].b.dataUrl);
          if (result.maskUrl) {
            const [bImg, maskImg] = await Promise.all([loadImageEl(result.bUrl), loadImageEl(result.maskUrl)]);
            const mergeCanvas = document.createElement("canvas");
            mergeCanvas.width = result.width; mergeCanvas.height = result.height;
            const mctx = mergeCanvas.getContext("2d");
            mctx.drawImage(bImg, 0, 0);
            mctx.globalAlpha = 0.85;
            mctx.drawImage(maskImg, 0, 0);
            mctx.globalAlpha = 1;
            mergeUrl = mergeCanvas.toDataURL("image/jpeg", 0.9);
          }
        }
      }
      if (!result) bOnly = (await sceneCanvas(weekB)).toDataURL();

      const captures = await Promise.all(weeks.map(async (w) => {
        const c = await sceneCanvas(w);
        return { n: w.n, date: w.date, trades: w.trades || [], note: w.note || "", url: c.toDataURL() };
      }));

      if (cancelled) return;
      setCmp(result);
      setImgA(result ? result.aUrl : null);
      setImgB(result ? result.bUrl : bOnly);
      setMerged(mergeUrl);
      setPct(result && result.aligned ? result.percent : null);
      setAllCaptures(captures);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [site, weekA, weekB, weeks, hasComparison]);

  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

  if (loading || !imgB) {
    return (
      <div className="rounded-xl p-10 flex items-center justify-center gap-2 font-mono text-xs"
        style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
        <Loader2 size={14} className="animate-spin" /> Building printable report…
      </div>
    );
  }

  return (
    <div>
      <div className="no-print flex items-center justify-between mb-4 flex-wrap gap-3">
        <p className="font-mono text-[11px]" style={{ color: C.faint }}>
          This is exactly how the PDF will lay out. "Download PDF" opens your browser's print dialog — choose
          "Save as PDF" as the destination.
        </p>
        <button onClick={printReport}
          className="btn-modern flex items-center gap-2 px-4 py-2.5 rounded-lg font-body text-sm font-medium shrink-0"
          style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
          <Download size={15} /> Download PDF
        </button>
      </div>

      <div id="printable-report" className="rounded-xl overflow-hidden" style={{ background: "#FFFFFF" }}>
        <ReportBanner />
        <div className="p-8 md:p-10">
          <div className="flex items-center justify-between mb-8">
            <div className="font-mono text-[10px] tracking-widest" style={{ color: INK.muted }}>WISCONSIN-AERIAL.COM</div>
            <div className="text-right">
              <div className="font-mono text-[9px] tracking-widest" style={{ color: INK.faint }}>SITE PROGRESS REPORT</div>
              <div className="font-mono text-[8px] tracking-widest mt-0.5" style={{ color: C.cyan }}>PRECISION WEEK-OVER-WEEK DOCUMENTATION</div>
            </div>
          </div>

          <div className="pb-6 mb-6" style={{ borderBottom: `1px solid ${INK.line}` }}>
            <div className="font-mono text-[10px] uppercase tracking-widest mb-2" style={{ color: INK.faint }}>
              Prepared for {site.client}
            </div>
            <h1 className="font-display text-2xl font-semibold mb-1" style={{ color: INK.text }}>{site.name}</h1>
            <div className="font-mono text-xs" style={{ color: INK.muted }}>{site.address}</div>
            <div className="font-mono text-[10px] mt-2" style={{ color: INK.faint }}>Report generated {today}</div>
          </div>

          <div className="grid grid-cols-4 gap-3 mb-6">
            {[
              { label: "Total flights", value: weeks.length },
              { label: "Tracking since", value: weeks[0].date },
              hasComparison
                ? { label: "Comparing", value: `W${weekA.n} → W${weekB.n}` }
                : { label: "Latest capture", value: `W${weekB.n} · ${weekB.date}` },
              hasComparison
                ? { label: "Area changed", value: pct !== null ? `${pct.toFixed(1)}%` : "Not measured", accent: pct !== null }
                : { label: "Status", value: "Baseline flight" },
            ].map((s) => (
              <div key={s.label} className="rounded-lg p-3" style={{ background: INK.panel, border: `1px solid ${INK.line}` }}>
                <div className="font-mono text-[8.5px] uppercase tracking-widest mb-1" style={{ color: INK.faint }}>{s.label}</div>
                <div className="font-display text-base font-semibold" style={{ color: s.accent ? C.orange : INK.text }}>{s.value}</div>
              </div>
            ))}
          </div>

          <div className="rounded-lg p-4 mb-8" style={{ background: INK.panel, border: `1px solid ${INK.line}` }}>
            <div className="font-mono text-[8.5px] uppercase tracking-widest mb-1.5" style={{ color: INK.faint }}>Site activity summary — W{weekB.n} ({weekB.date})</div>
            <p className="font-body text-xs leading-relaxed" style={{ color: INK.text }}>
              {weekB.note || generateActivityNarrative(site, weekB)}
            </p>
          </div>

          {hasComparison && imgA ? (
            <>
              <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>
                Capture comparison — W{weekA.n} ({weekA.date}) to W{weekB.n} ({weekB.date})
              </div>
              <div className="grid grid-cols-2 gap-4 mb-6">
                <div>
                  <img src={imgA} className="w-full rounded-lg" style={{ border: `1px solid ${INK.line}` }} />
                  <div className="font-mono text-[10px] mt-1.5" style={{ color: INK.muted }}>Before · W{weekA.n} · {weekA.date}</div>
                </div>
                <div>
                  <img src={imgB} className="w-full rounded-lg" style={{ border: `1px solid ${INK.line}` }} />
                  <div className="font-mono text-[10px] mt-1.5" style={{ color: INK.muted }}>After · W{weekB.n} · {weekB.date}</div>
                </div>
              </div>

              {merged ? (
                <>
                  <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>Change highlight</div>
                  <img src={merged} className="w-full rounded-lg mb-1.5" style={{ border: `1px solid ${INK.line}` }} />
                  <div className="font-mono text-[10px] mb-8" style={{ color: INK.muted }}>
                    The later photo was lined up with the earlier one on {cmp.inlierCount} matching features. Orange marks
                    ground that looks different: {pct.toFixed(1)}% of the area both photos cover. Shadows, vehicles and
                    lighting can also show as change.
                  </div>
                </>
              ) : (
                <div className="font-mono text-[10px] mb-8" style={{ color: INK.muted }}>
                  These two photos couldn't be lined up with each other, so this report shows them side by side without a
                  change figure.
                </div>
              )}
            </>
          ) : (
            <>
              <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>
                Latest capture — W{weekB.n} ({weekB.date})
              </div>
              <img src={imgB} className="w-full rounded-lg mb-1.5" style={{ border: `1px solid ${INK.line}` }} />
              <div className="font-mono text-[10px] mb-8" style={{ color: INK.muted }}>
                {hasComparison
                  ? "None of the photos in these two flights were taken from the same spot, so there's no side-by-side comparison for this selection."
                  : "This is the only capture on record for the selection above, so there's no prior flight to compare it against yet. Once a second flight is logged, this report will include a comparison."}
              </div>
            </>
          )}

          <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>
            All flight captures ({allCaptures.length})
          </div>
          <div className="grid grid-cols-3 gap-3 mb-8">
            {allCaptures.map((c) => (
              <div key={c.n}>
                <img src={c.url} className="w-full rounded-lg" style={{ border: `1px solid ${INK.line}`, aspectRatio: `${W}/${H}`, objectFit: "cover" }} />
                <div className="font-mono text-[9.5px] mt-1.5" style={{ color: INK.text }}>W{c.n} · {c.date}</div>
                <div className="font-mono text-[8.5px] mt-0.5" style={{ color: INK.muted }}>
                  {c.trades.length ? c.trades.join(", ") : "No trades logged"}
                </div>
                {c.note && (
                  <div className="font-body text-[8.5px] mt-1 leading-snug" style={{ color: INK.muted }}>{c.note}</div>
                )}
              </div>
            ))}
          </div>

          <div className="pt-5 flex items-center justify-between flex-wrap gap-2" style={{ borderTop: `1px solid ${INK.line}` }}>
            <span className="font-mono text-[9.5px]" style={{ color: INK.faint }}>
              Flown &amp; processed by Wisconsin Aerial · imagery captured via DJI Air 3S
            </span>
            <span className="font-mono text-[9.5px]" style={{ color: INK.faint }}>Visual change detection, not a survey-grade measurement</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Client portal — the read-only report link sent to clients           */
/* ------------------------------------------------------------------ */
function ClientStat({ icon: Icon, label, value, tone = "muted" }) {
  const fg = tone === "orange" ? C.orange : tone === "ok" ? C.ok : C.text;
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-1.5 mb-2 font-mono text-[9px] uppercase tracking-widest" style={{ color: C.faint }}>
        <Icon size={11} /> {label}
      </div>
      <div className="font-display text-xl font-semibold" style={{ color: fg }}>{value}</div>
    </div>
  );
}

function RealEstateReport({ site }) {
  const listing = site.listing || { photos: [], capturedDate: null, description: "" };
  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

  return (
    <div>
      <div className="no-print flex items-center justify-between mb-4 flex-wrap gap-3">
        <p className="font-mono text-[11px]" style={{ color: C.faint }}>
          This is exactly how the PDF will lay out. "Download PDF" opens your browser's print dialog — choose
          "Save as PDF" as the destination.
        </p>
        <button onClick={printReport}
          className="btn-modern flex items-center gap-2 px-4 py-2.5 rounded-lg font-body text-sm font-medium shrink-0"
          style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
          <Download size={15} /> Download PDF
        </button>
      </div>

      <div id="printable-report" className="rounded-xl overflow-hidden" style={{ background: "#FFFFFF" }}>
        <ReportBanner />
        <div className="p-8 md:p-10">
          <div className="flex items-center justify-between mb-8">
            <div className="font-mono text-[10px] tracking-widest" style={{ color: INK.muted }}>WISCONSIN-AERIAL.COM</div>
            <div className="text-right">
              <div className="font-mono text-[9px] tracking-widest" style={{ color: INK.faint }}>AERIAL LISTING PACKAGE</div>
              <div className="font-mono text-[8px] tracking-widest mt-0.5" style={{ color: C.cyan }}>DRAFT — VERIFY BEFORE PUBLISHING</div>
            </div>
          </div>

          <div className="pb-6 mb-6" style={{ borderBottom: `1px solid ${INK.line}` }}>
            <div className="font-mono text-[10px] uppercase tracking-widest mb-2" style={{ color: INK.faint }}>
              Prepared for {site.client}
            </div>
            <h1 className="font-display text-2xl font-semibold mb-1" style={{ color: INK.text }}>{site.name}</h1>
            <div className="font-mono text-xs" style={{ color: INK.muted }}>{site.address}</div>
            <div className="font-mono text-[10px] mt-2" style={{ color: INK.faint }}>
              Report generated {today}{listing.capturedDate ? ` · Aerial capture ${listing.capturedDate}` : ""}
            </div>
          </div>

          <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>Aerial photos</div>
          {listing.photos.length ? (
            <div className="grid grid-cols-3 gap-3 mb-8">
              {listing.photos.map((p) => (
                <img key={p.id} src={p.dataUrl} className="w-full rounded-lg" style={{ border: `1px solid ${INK.line}`, aspectRatio: `${W}/${H}`, objectFit: "cover" }} />
              ))}
            </div>
          ) : (
            <div className="rounded-lg p-6 mb-8 text-center font-mono text-xs" style={{ background: INK.panel, color: INK.faint, border: `1px solid ${INK.line}` }}>
              No aerial photos uploaded yet.
            </div>
          )}

          <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>Listing description</div>
          <p className="font-body text-sm leading-relaxed mb-2" style={{ color: INK.text }}>
            {listing.description || "No description drafted yet."}
          </p>
          <p className="font-mono text-[9.5px] mb-8" style={{ color: INK.faint }}>
            Draft only — verify all lot, access, and proximity details before publishing to MLS.
          </p>

          <div className="pt-5 flex items-center justify-between flex-wrap gap-2" style={{ borderTop: `1px solid ${INK.line}` }}>
            <span className="font-mono text-[9.5px]" style={{ color: INK.faint }}>
              Flown &amp; processed by Wisconsin Aerial · imagery captured via DJI Air 3S
            </span>
            <span className="font-mono text-[9.5px]" style={{ color: INK.faint }}>Aerial reference only, not a survey or appraisal</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// The PDF for a single-visit client: the site's main image (the orthomosaic when
// there is one), the pilot's notes, and every photo from the capture.
function SiteCaptureReport({ site, week }) {
  const { images, counts } = captureItems(week);
  const hero = images[0];
  const rest = images.slice(1);
  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  return (
    <div>
      <div className="no-print flex items-center justify-between mb-4 flex-wrap gap-3">
        <p className="font-mono text-[11px]" style={{ color: C.faint }}>
          This is exactly how the PDF will lay out. "Download PDF" opens your browser's print dialog — choose
          "Save as PDF" as the destination.
        </p>
        <button onClick={printReport}
          className="btn-modern flex items-center gap-2 px-4 py-2.5 rounded-lg font-body text-sm font-medium shrink-0"
          style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
          <Download size={15} /> Download PDF
        </button>
      </div>

      <div id="printable-report" className="rounded-xl overflow-hidden" style={{ background: "#FFFFFF" }}>
        <ReportBanner />
        <div className="p-8 md:p-10">
          <div className="flex items-center justify-between mb-8">
            <div className="font-mono text-[10px] tracking-widest" style={{ color: INK.muted }}>WISCONSIN-AERIAL.COM</div>
            <div className="font-mono text-[9px] tracking-widest" style={{ color: INK.faint }}>SITE CAPTURE REPORT</div>
          </div>

          <div className="pb-6 mb-6" style={{ borderBottom: `1px solid ${INK.line}` }}>
            <div className="font-mono text-[10px] uppercase tracking-widest mb-2" style={{ color: INK.faint }}>
              Prepared for {site.client}
            </div>
            <h1 className="font-display text-2xl font-semibold mb-1" style={{ color: INK.text }}>{site.name}</h1>
            <div className="font-mono text-xs" style={{ color: INK.muted }}>{site.address}</div>
            <div className="font-mono text-[10px] mt-2" style={{ color: INK.faint }}>
              Aerial capture {week.date} · Report prepared {today}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 mb-6">
            {[
              { label: "Captured", value: week.date },
              { label: "Photos", value: counts.photo || "—" },
              { label: "Orthomosaic", value: counts.ortho ? "Included" : "—" },
              { label: "Site type", value: site.type || "—" },
            ].map((s) => (
              <div key={s.label} className="rounded-lg p-3" style={{ background: INK.panel, border: `1px solid ${INK.line}` }}>
                <div className="font-mono text-[8.5px] uppercase tracking-widest mb-1" style={{ color: INK.faint }}>{s.label}</div>
                <div className="font-display text-base font-semibold" style={{ color: INK.text }}>{s.value}</div>
              </div>
            ))}
          </div>

          {week.note && (
            <div className="rounded-lg p-4 mb-8" style={{ background: INK.panel, border: `1px solid ${INK.line}` }}>
              <div className="font-mono text-[8.5px] uppercase tracking-widest mb-1.5" style={{ color: INK.faint }}>Notes from your pilot</div>
              <p className="font-body text-xs leading-relaxed whitespace-pre-line" style={{ color: INK.text }}>{week.note}</p>
            </div>
          )}

          {hero ? (
            <div className="mb-8" style={{ breakInside: "avoid" }}>
              <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>
                {hero.kind === "ortho" ? "Orthomosaic" : "Site overview"}
              </div>
              <img src={hero.url} className="w-full rounded-lg mb-1.5" style={{ border: `1px solid ${INK.line}` }} />
              <div className="font-mono text-[10px]" style={{ color: INK.muted }}>
                {hero.kind === "ortho"
                  ? "Top-down map of the site stitched from this flight's photos in mapping software."
                  : `${KIND_LABEL[hero.kind]} from the ${week.date} flight.`}
              </div>
            </div>
          ) : (
            <div className="rounded-lg p-6 mb-8 text-center font-mono text-xs" style={{ background: INK.panel, color: INK.faint, border: `1px solid ${INK.line}` }}>
              No imagery in this capture yet.
            </div>
          )}

          {rest.length > 0 && (
            <>
              <div className="font-display text-sm font-semibold mb-3" style={{ color: INK.text }}>
                More from this capture ({rest.length})
              </div>
              <div className="grid grid-cols-3 gap-3 mb-8">
                {rest.map((m) => (
                  <div key={m.id} style={{ breakInside: "avoid" }}>
                    <img src={m.url} className="w-full rounded-lg" style={{ border: `1px solid ${INK.line}`, aspectRatio: `${W}/${H}`, objectFit: "cover" }} />
                    {m.kind !== "photo" && (
                      <div className="font-mono text-[8.5px] mt-1" style={{ color: INK.muted }}>{KIND_LABEL[m.kind]}</div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="pt-5 flex items-center justify-between flex-wrap gap-2" style={{ borderTop: `1px solid ${INK.line}` }}>
            <span className="font-mono text-[9.5px]" style={{ color: INK.faint }}>
              Flown &amp; processed by Wisconsin Aerial · imagery captured via DJI Air 3S
            </span>
            <span className="font-mono text-[9.5px]" style={{ color: INK.faint }}>Aerial reference only, not a survey</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// What a single-visit client sees: their site from this capture, the pilot's notes,
// downloads, and the PDF.
function OneTimeClientBody({ site, tab, setTab }) {
  const weeks = site._weeks;
  const [visitN, setVisitN] = useState(weeks.length ? weeks[weeks.length - 1].n : null);
  const week = weeks.find((w) => w.n === visitN) || weeks[weeks.length - 1];
  if (!week) {
    return (
      <div className="no-print rounded-xl p-10 text-center font-body text-sm flex flex-col items-center gap-2" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
        <Satellite size={20} color={C.faint} />
        Your site imagery is being prepared. Check back soon.
      </div>
    );
  }
  const { counts } = captureItems(week);
  return (
    <>
      <div className="no-print grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        <ClientStat icon={Calendar} label="Captured" value={week.date} />
        <ClientStat icon={ImageIcon} label="Photos" value={counts.photo || "—"} />
        <ClientStat icon={Layers} label="Orthomosaic" value={counts.ortho ? "Included" : "—"} tone={counts.ortho ? "ok" : "muted"} />
        <ClientStat icon={Building2} label="Site type" value={site.type || "—"} />
      </div>

      {weeks.length > 1 && <VisitPicker weeks={weeks} value={week.n} onChange={setVisitN} />}

      <div className="no-print flex items-center gap-2 mb-5 rounded-lg p-1 w-fit" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
        {[
          { id: "interactive", label: "Site view", icon: Maximize2 },
          { id: "pdf", label: "PDF report", icon: FileText },
        ].map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-body"
            style={{ background: tab === t.id ? C.cyan : "transparent", color: tab === t.id ? "#FFFFFF" : C.muted, fontWeight: tab === t.id ? 600 : 400 }}>
            <t.icon size={13} /> {t.label}
          </button>
        ))}
      </div>

      {tab === "interactive" ? (
        <div className="no-print">
          {week.note && (
            <div className="rounded-xl p-4 mb-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-1.5 mb-1.5 font-mono text-[9px] uppercase tracking-widest" style={{ color: C.faint }}>
                <ScrollText size={11} /> Notes from your pilot
              </div>
              <p className="font-body text-sm leading-relaxed whitespace-pre-line" style={{ color: C.text }}>{week.note}</p>
            </div>
          )}
          <CaptureViewer site={site} week={week} emptyText="Your site imagery is being prepared. Check back soon." />
          <p className="font-mono text-[10px] mt-3" style={{ color: C.faint }}>
            Click any image to view it full screen, zoom in, or download it.
          </p>
        </div>
      ) : (
        <SiteCaptureReport site={site} week={week} />
      )}
    </>
  );
}

function ClientPortal({ site, mode, onExitPreview, initialTab = "interactive" }) {
  const weeks = site._weeks;
  const [selected, setSelected] = useState(() =>
    weeks.length >= 2 ? [weeks[weeks.length - 2].n, weeks[weeks.length - 1].n] : weeks.length === 1 ? [weeks[0].n] : []
  );
  const [latestPct, setLatestPct] = useState(undefined); // undefined = measuring, null = couldn't line up
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    if (weeks.length < 2 || normalizeMode(site.mode) !== "construction") return;
    let cancelled = false;
    setLatestPct(undefined);
    (async () => {
      const a = weeks[weeks.length - 2], b = weeks[weeks.length - 1];
      const p = await changeBetweenFlights(a, b).catch(() => null);
      if (!cancelled) setLatestPct(p);
    })();
    return () => { cancelled = true; };
  }, [site]);

  const toggle = (n) => {
    setSelected((sel) => {
      if (sel.includes(n)) return sel.length === 1 ? sel : sel.filter((x) => x !== n);
      if (sel.length < 2) return [...sel, n].sort((a, b) => a - b);
      return [n];
    });
  };
  const sorted = [...selected].sort((a, b) => a - b);
  const weekA = weeks.find((w) => w.n === sorted[0]);
  const weekB = weeks.find((w) => w.n === (sorted[1] ?? sorted[0]));
  const Icon = site.icon;
  const first = weeks[0], last = weeks[weeks.length - 1];
  const canDiff = weeks.length >= 2;

  return (
    <div className="min-h-screen font-body" style={{ background: C.bg }}>
      <style>{FONTS}</style>

      {(mode === "preview" || mode === "client") && (
        <div className="no-print sticky top-0 z-20 flex items-center justify-between gap-3 px-4 py-2.5 flex-wrap"
          style={{ background: mode === "preview" ? C.orange : C.cyan, color: mode === "preview" ? "#160C05" : C.onAccent }}>
          <div className="flex items-center gap-2 font-body text-xs font-medium">
            <Compass size={13} />
            {mode === "preview" ? <>Admin preview — this is exactly what {site.client} receives</> : <>Client access — {site.name}</>}
          </div>
          <button onClick={onExitPreview} className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
            <LogOut size={12} /> {mode === "preview" ? "Exit preview" : "Sign out"}
          </button>
        </div>
      )}

      {/* client header */}
      <header className="no-print px-5 md:px-10 pt-8 pb-6" style={{ borderBottom: `1px solid ${C.line}` }}>
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center gap-2 mb-6 flex-wrap">
            <Logo size={30} />
            <span className="font-display text-sm font-semibold" style={{ color: C.text }}>Wisconsin Aerial</span>
            <span className="font-mono text-[9px] tracking-widest ml-1" style={{ color: C.faint }}>CLIENT DASHBOARD</span>
            <span className="font-mono text-[9px] tracking-widest" style={{ color: C.cyan }}>
              · {site.mode === "oneTime" ? "AERIAL SITE CAPTURE" : site.mode === "realEstate" ? "AERIAL LISTING PHOTOS" : "PRECISION WEEK-OVER-WEEK DOCUMENTATION"}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest mb-2" style={{ color: C.faint }}>
            Prepared for {site.client}
          </div>
          <div className="flex items-center gap-2.5">
            <Icon size={22} color={C.cyan} />
            <h1 className="font-display text-3xl font-semibold" style={{ color: C.text }}>{site.name}</h1>
          </div>
          <div className="font-mono text-xs mt-2 flex items-center gap-1.5" style={{ color: C.faint }}>
            <MapPin size={12} /> {site.address}
          </div>
        </div>
      </header>

      <main className="px-5 md:px-10 py-8 max-w-4xl mx-auto">
        {site.mode === "realEstate" ? (
          <>
            <div className="no-print grid grid-cols-2 md:grid-cols-3 gap-3 mb-8">
              <ClientStat icon={ImageIcon} label="Aerial photos" value={(site.listing?.photos || []).length} />
              <ClientStat icon={Clock} label="Captured" value={site.listing?.capturedDate || "—"} />
              <ClientStat icon={Building2} label="Property type" value={site.type || "—"} />
            </div>

            <div className="no-print flex items-center gap-2 mb-5 rounded-lg p-1 w-fit" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
              {[
                { id: "interactive", label: "Listing overview", icon: ImageIcon },
                { id: "pdf", label: "PDF report", icon: FileText },
              ].map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-body"
                  style={{ background: tab === t.id ? C.cyan : "transparent", color: tab === t.id ? "#FFFFFF" : C.muted, fontWeight: tab === t.id ? 600 : 400 }}>
                  <t.icon size={13} /> {t.label}
                </button>
              ))}
            </div>

            {tab === "interactive" ? (
              !(site.listing?.photos || []).length ? (
                <div className="no-print rounded-xl p-10 text-center font-body text-sm flex flex-col items-center gap-2" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
                  <Satellite size={20} color={C.faint} />
                  No aerial photos uploaded yet for this listing — check back soon.
                </div>
              ) : (
                <div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
                    {site.listing.photos.map((p) => (
                      <img key={p.id} src={p.dataUrl} className="w-full rounded-lg object-cover" style={{ border: `1px solid ${C.line}`, aspectRatio: `${W}/${H}` }} />
                    ))}
                  </div>
                  <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                    <h3 className="font-display text-sm font-semibold mb-2" style={{ color: C.text }}>Listing description</h3>
                    <p className="font-body text-sm leading-relaxed" style={{ color: C.muted }}>
                      {site.listing?.description || "No description drafted yet."}
                    </p>
                  </div>
                </div>
              )
            ) : (
              <RealEstateReport site={site} />
            )}
          </>
        ) : site.mode === "oneTime" ? (
          <OneTimeClientBody site={site} tab={tab} setTab={setTab} />
        ) : (
          <>
        <div className="no-print grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          <ClientStat icon={Plane} label="Total flights" value={weeks.length} />
          <ClientStat icon={Clock} label="Tracking since" value={first?.date ?? "—"} />
          <ClientStat icon={Calendar} label="Latest capture" value={last?.date ?? "—"} />
          <ClientStat icon={TrendingUp} label="Change, last flight" tone="orange"
            value={!canDiff ? "—" : latestPct === undefined ? "…" : latestPct === null ? "Not measured" : `${latestPct.toFixed(1)}%`} />
        </div>

        {weeks.length === 0 ? (
          <div className="no-print rounded-xl p-10 text-center font-body text-sm flex flex-col items-center gap-2" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
            <Satellite size={20} color={C.faint} />
            Your project pilot hasn't logged any flights yet — check back soon.
          </div>
        ) : (
          <>
            <div className="no-print mb-3 flex items-center gap-2">
              <ChevronDown size={13} color={C.faint} />
              <h2 className="font-display text-base font-semibold" style={{ color: C.text }}>Flight history</h2>
            </div>
            <div className="no-print mb-6">
              <FlightLogStrip weeks={weeks} selected={selected} onToggle={toggle} />
            </div>

            <div className="no-print flex items-center gap-2 mb-5 rounded-lg p-1 w-fit" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
              {[
                { id: "interactive", label: "Interactive report", icon: SlidersHorizontal },
                { id: "pdf", label: "PDF report", icon: FileText },
              ].map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className="btn-modern flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-body"
                  style={{ background: tab === t.id ? C.cyan : "transparent", color: tab === t.id ? "#FFFFFF" : C.muted, fontWeight: tab === t.id ? 600 : 400 }}>
                  <t.icon size={13} /> {t.label}
                </button>
              ))}
            </div>

            {tab === "interactive" && selected.length < 2 ? (
              <div className="no-print">
                <SingleFlightView site={site} week={weekA}
                  note={weeks.length === 1 ? "Only one capture so far. Comparisons will appear after the next flight." : "Select a second capture on the flight log to compare the two."} />
              </div>
            ) : tab === "interactive" ? (
              <MediaWorkspace site={site} weekA={weekA} weekB={weekB} />
            ) : (
              <PrintableReport site={site} weekA={weekA} weekB={weekB} weeks={weeks} />
            )}

            {tab === "interactive" && (
              <div className="mt-8">
                <div className="flex items-center gap-2 mb-3">
                  <ScrollText size={15} color={C.cyan} />
                  <h2 className="font-display text-base font-semibold" style={{ color: C.text }}>Site activity log</h2>
                </div>
                <div className="space-y-2">
                  {[...weeks].reverse().map((w) => (
                    <div key={w.n} className="rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-mono text-xs" style={{ color: C.text }}>W{w.n} · {w.date}</span>
                        <div className="flex flex-wrap gap-1.5 justify-end">
                          {(w.trades || []).map((t) => <Badge key={t} tone="cyan">{t}</Badge>)}
                        </div>
                      </div>
                      <p className="font-body text-xs leading-relaxed" style={{ color: w.note ? C.muted : C.faint }}>
                        {w.note || "No activity narrative recorded for this flight."}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
          </>
        )}

        <footer className="no-print mt-12 pt-6 flex items-center justify-between flex-wrap gap-2" style={{ borderTop: `1px solid ${C.line}` }}>
          <span className="font-mono text-[10px]" style={{ color: C.faint }}>
            Flown &amp; processed by Wisconsin Aerial · questions go to your project pilot
          </span>
          <span className="font-mono text-[10px]" style={{ color: C.faint }}>
            Latest capture {site.mode === "realEstate" ? (site.listing?.capturedDate ?? "—") : (last?.date ?? "—")}
          </span>
        </footer>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Access gate — admin sign-in vs client access code                   */
/* ------------------------------------------------------------------ */
// Demo-grade check only: there is no backend, so this can't be a real secret.
const ADMIN_PASSCODE = "AMDG";
// Links shown under the sign-in card for visitors who arrive without a code.
// Update QUOTE_URL if the Wix contact page's address changes (it is currently /blank).
const MARKETING_SITE_URL = "https://www.wisconsin-aerial.com";
const QUOTE_URL = "https://www.wisconsin-aerial.com/blank";

function AccessGate({ sites, supabaseMode, onAdminLogin, onClientAccess, onOpenProjectFile }) {
  const [mode, setMode] = useState("choose");
  const [passcode, setPasscode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submitAdmin = async (e) => {
    e.preventDefault();
    if (!supabaseMode) {
      if (passcode.trim() === ADMIN_PASSCODE) { onAdminLogin(); return; }
      setError("Incorrect passcode.");
      return;
    }
    setBusy(true); setError(null);
    try {
      await signInOperator(email.trim(), password);
      onAdminLogin();
    } catch (err) {
      setError(err.message || "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (file) => {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      onOpenProjectFile(await parseProjectFile(file));
    } catch (err) {
      setError(err.message || "Couldn't open that file.");
    } finally {
      setBusy(false);
    }
  };

  const submitClient = async (e) => {
    e.preventDefault();
    if (!supabaseMode) {
      const match = sites.find((s) => s.accessCode.toLowerCase() === code.trim().toLowerCase());
      if (!match) {
        setError(sites.length
          ? "That access code doesn't match any project."
          : "Access codes only work on the device where the project was made. Ask your pilot for the project file and choose \"I have a project file\".");
        return;
      }
      if (!match.clientAccessEnabled) { setError("Client access for this project has been disabled by the site administrator."); return; }
      onClientAccess(match.id, match, code.trim());
      return;
    }
    setBusy(true); setError(null);
    try {
      const match = await db.getSiteByAccessCode(code.trim());
      if (!match) { setError("That access code doesn't match any project, or client access has been disabled."); return; }
      onClientAccess(match.id, match, code.trim());
    } catch (err) {
      const msg = String(err?.message || "");
      setError(/failed to fetch|networkerror|load failed/i.test(msg)
        ? "The project server isn't responding right now. Try again later, or ask your pilot for a project file."
        : msg || "Couldn't look up that project.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center font-body p-5" style={{ background: C.bg }}>
      <style>{FONTS}</style>
      <div className="ambient-glow pointer-events-none fixed -top-40 -left-32 w-[560px] h-[560px] rounded-full"
        style={{ background: "radial-gradient(circle, rgba(28,100,214,0.14), transparent 70%)", filter: "blur(10px)", zIndex: 0 }} />
      <div className="ambient-glow pointer-events-none fixed -bottom-52 -right-40 w-[620px] h-[620px] rounded-full"
        style={{ background: "radial-gradient(circle, rgba(126,193,250,0.20), transparent 70%)", filter: "blur(10px)", zIndex: 0, animationDelay: "-7s" }} />

      <div className="fade-in-up relative z-10 w-full max-w-sm rounded-2xl p-7"
        style={{ background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 24px 60px -24px rgba(18,24,38,0.25)" }}>
        <div className="flex items-center gap-2 mb-6 justify-center">
          <Logo size={34} />
          <div>
            <div className="font-display text-sm font-semibold leading-none" style={{ color: C.text }}>Wisconsin</div>
            <div className="font-mono text-[9px] tracking-widest" style={{ color: C.faint }}>AERIAL</div>
          </div>
        </div>

        {mode === "choose" && (
          <div className="space-y-2.5">
            <button onClick={() => { setMode("admin"); setError(null); }}
              className="btn-modern w-full flex items-center gap-3 px-4 py-3 rounded-xl font-body text-sm"
              style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text }}>
              <UserCog size={16} color={C.cyan} /> Admin sign-in
            </button>
            <button onClick={() => { setMode("client"); setError(null); }}
              className="btn-modern w-full flex items-center gap-3 px-4 py-3 rounded-xl font-body text-sm"
              style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text }}>
              <KeyRound size={16} color={C.cyan} /> I have a client access code
            </button>
            <label className="btn-modern w-full flex items-center gap-3 px-4 py-3 rounded-xl font-body text-sm cursor-pointer"
              style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text }}>
              {busy ? <Loader2 size={16} color={C.cyan} className="animate-spin" /> : <FileUp size={16} color={C.cyan} />}
              {busy ? "Opening project file…" : "I have a project file"}
              <input type="file" accept={`${PROJECT_FILE_EXT},.json,application/json`} className="hidden"
                onChange={(e) => { openFile(e.target.files[0]); e.target.value = ""; }} />
            </label>
            {error && (
              <div className="flex items-start gap-1.5 font-body text-xs" style={{ color: C.orange }}>
                <AlertCircle size={13} className="shrink-0 mt-0.5" /> {error}
              </div>
            )}
            <p className="font-body text-[11px] leading-relaxed pt-1" style={{ color: C.faint }}>
              A project file opens only in this browser tab. Nothing in it is uploaded.
            </p>
          </div>
        )}

        {mode === "admin" && (
          <form onSubmit={submitAdmin} className="space-y-3">
            {supabaseMode ? (
              <>
                <label className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>Operator email</label>
                <div className="relative">
                  <Mail size={14} color={C.faint} className="absolute left-3 top-1/2 -translate-y-1/2" />
                  <input autoFocus type="email" value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    className="w-full rounded-lg pl-9 pr-3 py-2.5 font-body text-sm outline-none"
                    style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
                </div>
                <label className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>Password</label>
                <div className="relative">
                  <Lock size={14} color={C.faint} className="absolute left-3 top-1/2 -translate-y-1/2" />
                  <input type={showPass ? "text" : "password"} value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null); }}
                    className="w-full rounded-lg pl-9 pr-9 py-2.5 font-body text-sm outline-none"
                    style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2">
                    {showPass ? <EyeOff size={14} color={C.faint} /> : <Eye size={14} color={C.faint} />}
                  </button>
                </div>
              </>
            ) : (
              <>
                <label className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>Admin passcode</label>
                <div className="relative">
                  <Lock size={14} color={C.faint} className="absolute left-3 top-1/2 -translate-y-1/2" />
                  <input autoFocus type={showPass ? "text" : "password"} value={passcode}
                    onChange={(e) => { setPasscode(e.target.value); setError(null); }}
                    className="w-full rounded-lg pl-9 pr-9 py-2.5 font-body text-sm outline-none"
                    style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
                  <button type="button" onClick={() => setShowPass((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2">
                    {showPass ? <EyeOff size={14} color={C.faint} /> : <Eye size={14} color={C.faint} />}
                  </button>
                </div>
              </>
            )}
            {error && (
              <div className="flex items-center gap-1.5 font-body text-xs" style={{ color: C.orange }}>
                <AlertCircle size={13} /> {error}
              </div>
            )}
            <button type="submit" disabled={busy} className="btn-modern w-full py-2.5 rounded-lg font-body text-sm font-medium disabled:opacity-60"
              style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <button type="button" onClick={() => { setMode("choose"); setError(null); }}
              className="w-full font-mono text-[11px]" style={{ color: C.faint }}>
              Back
            </button>
          </form>
        )}

        {mode === "client" && (
          <form onSubmit={submitClient} className="space-y-3">
            <label className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>Project access code</label>
            <div className="relative">
              <KeyRound size={14} color={C.faint} className="absolute left-3 top-1/2 -translate-y-1/2" />
              <input autoFocus value={code}
                onChange={(e) => { setCode(e.target.value); setError(null); }}
                placeholder="e.g. 4F9K2C"
                className="w-full rounded-lg pl-9 pr-3 py-2.5 font-mono text-sm tracking-widest uppercase outline-none"
                style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }} />
            </div>
            {error && (
              <div className="flex items-center gap-1.5 font-body text-xs" style={{ color: C.orange }}>
                <AlertCircle size={13} /> {error}
              </div>
            )}
            <button type="submit" disabled={busy} className="btn-modern w-full py-2.5 rounded-lg font-body text-sm font-medium disabled:opacity-60"
              style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
              {busy ? "Looking up…" : "View my project"}
            </button>
            <button type="button" onClick={() => { setMode("choose"); setError(null); }}
              className="w-full font-mono text-[11px]" style={{ color: C.faint }}>
              Back
            </button>
          </form>
        )}

        <p className="font-mono text-[10px] text-center mt-6" style={{ color: C.faint }}>
          Access codes and project files come from your project pilot.
        </p>
        <div className="flex items-center justify-center gap-3 mt-4 font-body text-xs">
          <a href={MARKETING_SITE_URL} style={{ color: C.muted }} className="hover:underline">
            Back to wisconsin-aerial.com
          </a>
          <span style={{ color: C.line }}>|</span>
          <a href={QUOTE_URL} style={{ color: C.cyan }} className="hover:underline">
            New client? Request a quote
          </a>
        </div>
        <BuildStamp className="text-center mt-2" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Admin controls — create / edit / delete projects, manage client     */
/*  access permissions                                                  */
/* ------------------------------------------------------------------ */
const TYPE_PRESETS = [
  "Multifamily construction", "Retail build-out", "Residential listing",
  "Land / grading", "Industrial / warehouse", "Other",
];

function FormField({ label, children }) {
  return (
    <div>
      <label className="font-mono text-[10px] uppercase tracking-widest block mb-1.5" style={{ color: C.faint }}>{label}</label>
      {children}
    </div>
  );
}

const inputStyle = { background: C.panel2, color: C.text, border: `1px solid ${C.line}` };

function ProjectForm({ mode, initial, onCancel, onSave, onDelete }) {
  const [projectMode, setProjectMode] = useState(normalizeMode(initial?.mode));
  const [name, setName] = useState(initial?.name || "");
  const [client, setClient] = useState(initial?.client || "");
  const [address, setAddress] = useState(initial?.address || "");
  const [type, setType] = useState(initial?.type || TYPE_PRESETS[0]);
  const [iconKey, setIconKey] = useState(initial?.iconKey || "Building2");
  const [lat, setLat] = useState(initial?.lat ?? "");
  const [lon, setLon] = useState(initial?.lon ?? "");
  const [clientAccessEnabled, setClientAccessEnabled] = useState(initial?.clientAccessEnabled ?? true);
  const [accessCode, setAccessCode] = useState(initial?.accessCode || "");
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const regenerate = () => setAccessCode(generateAccessCode(initial?.id || name || "project"));
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(accessCode); } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      id: initial?.id,
      name: name.trim(),
      client: client.trim() || "Unassigned",
      address: address.trim(),
      type,
      iconKey,
      lat: lat === "" ? 0 : Number(lat),
      lon: lon === "" ? 0 : Number(lon),
      mode: projectMode,
      clientAccessEnabled,
      accessCode: accessCode || defaultAccessCode(initial?.id || name),
    });
  };

  return (
    <div className="glass fixed inset-0 z-50 flex items-center justify-center p-5" style={{ background: "rgba(18,24,38,0.45)" }} onClick={onCancel}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="fade-in-up w-full max-w-lg rounded-2xl p-6 max-h-[90vh] overflow-y-auto"
        style={{ background: C.panel, border: `1px solid ${C.line}`, boxShadow: "0 24px 60px -20px rgba(18,24,38,0.35)" }}>
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-lg font-semibold" style={{ color: C.text }}>
              {mode === "create" ? "New project" : "Edit project"}
            </h3>
            {mode === "edit" && (
              <Badge tone={projectMode === "construction" ? "muted" : "cyan"}>{MODE_LABEL[projectMode]}</Badge>
            )}
          </div>
          <button type="button" onClick={onCancel}><X size={16} color={C.faint} /></button>
        </div>

        {(mode === "create" || projectMode !== "realEstate") && (
          <div className="mb-4">
            <FormField label="Project type">
              <div className={`grid gap-2 ${mode === "create" ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"}`}>
                {[
                  { id: "oneTime", title: "Single visit", desc: "One capture: site viewer, photos, ortho & PDF" },
                  { id: "construction", title: "Construction", desc: "Repeat flights, week-over-week comparison" },
                  { id: "realEstate", title: "Real estate", desc: "Aerial listing photos & a draft MLS description" },
                ].filter((m) => mode === "create" || m.id !== "realEstate").map((m) => {
                  const on = projectMode === m.id;
                  return (
                    <button key={m.id} type="button" onClick={() => setProjectMode(m.id)}
                      className="rounded-lg px-3 py-2.5 text-left"
                      style={{ background: on ? C.cyan : C.panel2, border: `1px solid ${on ? C.cyan : C.line}` }}>
                      <div className="font-body text-xs font-semibold" style={{ color: on ? C.onAccent : C.text }}>{m.title}</div>
                      <div className="font-mono text-[9.5px] mt-0.5" style={{ color: on ? "rgba(255,255,255,0.85)" : C.faint }}>{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </FormField>
            {mode === "edit" && initial?.mode !== projectMode && (
              <p className="font-mono text-[10px] mt-2" style={{ color: C.faint }}>
                {projectMode === "construction"
                  ? "Its captures become the flights of a progress timeline, and new uploads are compared with the previous flight."
                  : "The client page will show one capture at a time instead of comparisons. Nothing is deleted."}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 mb-4">
          <div className="col-span-2">
            <FormField label="Project name">
              <input required value={name} onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg px-3 py-2 font-body text-sm outline-none" style={inputStyle} />
            </FormField>
          </div>
          <FormField label="Client">
            <input value={client} onChange={(e) => setClient(e.target.value)}
              className="w-full rounded-lg px-3 py-2 font-body text-sm outline-none" style={inputStyle} />
          </FormField>
          <FormField label="Project type">
            <select value={type} onChange={(e) => setType(e.target.value)}
              className="w-full rounded-lg px-3 py-2 font-body text-sm outline-none" style={inputStyle}>
              {TYPE_PRESETS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </FormField>
          <div className="col-span-2">
            <FormField label="Address">
              <input value={address} onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg px-3 py-2 font-body text-sm outline-none" style={inputStyle} />
            </FormField>
          </div>
          <FormField label="Icon">
            <select value={iconKey} onChange={(e) => setIconKey(e.target.value)}
              className="w-full rounded-lg px-3 py-2 font-body text-sm outline-none" style={inputStyle}>
              {ICON_OPTIONS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </FormField>
          <div />
          <div className="col-span-2 -mb-2">
            <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>Map pin (optional)</div>
            <p className="font-body text-[11px] mt-0.5" style={{ color: C.faint }}>
              Only used to match later uploads to this project by photo location. Leave blank if your photos don't carry GPS.
            </p>
          </div>
          <FormField label="Latitude">
            <input type="number" step="any" value={lat} onChange={(e) => setLat(e.target.value)}
              className="w-full rounded-lg px-3 py-2 font-body text-sm outline-none" style={inputStyle} />
          </FormField>
          <FormField label="Longitude">
            <input type="number" step="any" value={lon} onChange={(e) => setLon(e.target.value)}
              className="w-full rounded-lg px-3 py-2 font-body text-sm outline-none" style={inputStyle} />
          </FormField>
        </div>

        <div className="rounded-xl p-4 mb-5" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
          <div className="flex items-center gap-1.5 mb-3 font-body text-sm font-medium" style={{ color: C.text }}>
            <ShieldAlert size={14} color={C.orange} /> Access &amp; permissions
          </div>
          <label className="flex items-center justify-between mb-3 cursor-pointer">
            <span className="font-body text-xs" style={{ color: C.muted }}>Allow client access with this project's code</span>
            <input type="checkbox" checked={clientAccessEnabled} onChange={(e) => setClientAccessEnabled(e.target.checked)}
              className="w-4 h-4 accent-blue-600" />
          </label>
          {mode === "edit" && (
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 rounded-lg px-3 py-2 font-mono text-xs tracking-widest"
                style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.text }}>
                <KeyRound size={12} color={C.faint} /> {accessCode}
              </div>
              <button type="button" onClick={copyCode} className="btn-modern p-2 rounded-lg" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                {copied ? <Check size={14} color={C.ok} /> : <Copy size={14} color={C.cyan} />}
              </button>
              <button type="button" onClick={regenerate} className="btn-modern p-2 rounded-lg" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <RefreshCw size={14} color={C.faint} />
              </button>
            </div>
          )}
          {mode === "create" && (
            <p className="font-mono text-[10px]" style={{ color: C.faint }}>An access code is generated automatically once the project is created.</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          {onDelete ? (
            <button type="button"
              onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
              className="btn-modern flex items-center gap-1.5 px-3 py-2 rounded-lg font-body text-xs font-medium"
              style={{ background: "rgba(255,93,46,0.1)", color: C.orange }}>
              <Trash2 size={13} /> {confirmDelete ? "Confirm delete" : "Delete project"}
            </button>
          ) : <span />}
          <div className="flex items-center gap-2">
            <button type="button" onClick={onCancel} className="font-body text-xs px-3 py-2" style={{ color: C.muted }}>Cancel</button>
            <button type="submit" className="btn-modern px-4 py-2 rounded-lg font-body text-sm font-medium"
              style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
              {mode === "create" ? "Create project" : "Save changes"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function AdminControls({ sites, onCreate, onUpdate, onDelete, onImport }) {
  const [editing, setEditing] = useState(null); // null | "new" | site id
  const editingSite = editing && editing !== "new" ? sites.find((s) => s.id === editing) : null;

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-6 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Settings size={18} color={C.cyan} />
            <h1 className="font-display text-2xl font-semibold" style={{ color: C.text }}>Admin controls</h1>
          </div>
          <p className="font-body text-sm" style={{ color: C.muted }}>
            Set up, configure, and edit projects, and manage the access code each client needs to view their site.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="btn-modern flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg font-body text-sm font-medium cursor-pointer"
            style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.line}` }}>
            <FileUp size={15} /> Import project file
            <input type="file" accept={`${PROJECT_FILE_EXT},.json,application/json`} className="hidden"
              onChange={(e) => { onImport(e.target.files[0]); e.target.value = ""; }} />
          </label>
          <button onClick={() => setEditing("new")}
            className="btn-modern flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg font-body text-sm font-medium"
            style={{ background: C.cyan, color: C.onAccent, boxShadow: "0 8px 24px -8px rgba(28,100,214,0.4)" }}>
            <Plus size={15} /> New project
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {sites.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.id} className="rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap"
              style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: C.panel2 }}>
                  <Icon size={16} color={C.cyan} />
                </div>
                <div className="min-w-0">
                  <div className="font-body text-sm font-medium truncate" style={{ color: C.text }}>{s.name}</div>
                  <div className="font-mono text-[11px] truncate" style={{ color: C.faint }}>{s.client} · {s.type}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge tone={normalizeMode(s.mode) === "construction" ? "muted" : "cyan"}>{MODE_LABEL[normalizeMode(s.mode)]}</Badge>
                <Badge tone={s.clientAccessEnabled ? "ok" : "muted"}>{s.clientAccessEnabled ? "Client access on" : "Client access off"}</Badge>
                <span className="font-mono text-[11px] tracking-widest hidden sm:inline" style={{ color: C.faint }}>{s.accessCode}</span>
                <button onClick={() => setEditing(s.id)} className="btn-modern p-2 rounded-lg" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                  <Pencil size={14} color={C.muted} />
                </button>
              </div>
            </div>
          );
        })}
        {!sites.length && (
          <div className="rounded-xl p-8 text-center font-body text-sm" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
            No projects yet. Create one to get started.
          </div>
        )}
      </div>

      {(editing === "new" || editingSite) && (
        <ProjectForm
          mode={editing === "new" ? "create" : "edit"}
          initial={editingSite}
          onCancel={() => setEditing(null)}
          onSave={(data) => { editing === "new" ? onCreate(data) : onUpdate(data); setEditing(null); }}
          onDelete={editingSite ? () => { onDelete(editingSite.id); setEditing(null); } : null}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Root app                                                            */
/* ------------------------------------------------------------------ */
export default function App() {
  const supabaseMode = isSupabaseConfigured();
  const [sites, setSites] = useState([]);
  const [session, setSession] = useState(() => loadPersistedSession());
  const [view, setView] = useState("dashboard");
  const [activeSiteId, setActiveSiteId] = useState(null);
  const [clientPreview, setClientPreview] = useState(null); // { id, tab }
  const [clientSiteData, setClientSiteData] = useState(null);
  const [authReady, setAuthReady] = useState(!supabaseMode);
  const [clientLoading, setClientLoading] = useState(false);
  const [sitesLoading, setSitesLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const localLoaded = useRef(false);
  const [dataError, setDataError] = useState(null);
  const [localOnlySites, setLocalOnlySites] = useState([]);
  const [importing, setImporting] = useState(false);
  // Cloud saves of projects created a moment ago (in the receiving engine): a flight
  // can only be stored once its project row exists.
  const pendingCreates = useRef({});

  // Browser-only saving (no cloud sync): projects live in this browser's IndexedDB.
  // Once Supabase is configured it becomes the source of truth and this is skipped.
  useEffect(() => {
    if (supabaseMode) return;
    let cancelled = false;
    requestPersistentStorage();
    loadLocalSites()
      .then((raw) => { if (!cancelled) setSites((raw || []).map(hydrateSite)); })
      .catch(() => { if (!cancelled) setDataError("Couldn't open this browser's saved projects."); })
      .finally(() => { if (!cancelled) { localLoaded.current = true; setSitesLoading(false); } });
    return () => { cancelled = true; };
  }, [supabaseMode]);
  useEffect(() => {
    if (supabaseMode || !localLoaded.current) return;
    const t = setTimeout(() => {
      saveLocalSites(sites.map(serializeSite)).catch(() => {
        setDataError("This browser refused to save the latest change (its storage may be full), so it will be lost on reload. Export the project file to keep a copy.");
      });
    }, 500);
    return () => clearTimeout(t);
  }, [sites, supabaseMode]);
  useEffect(() => { persistSession(session); }, [session]);

  // Restores the operator's Supabase auth session on load and reacts to
  // sign-out happening elsewhere (another tab, an expired token).
  useEffect(() => {
    if (!supabaseMode) return;
    let cancelled = false;
    getOperatorSession().then((s) => {
      if (cancelled) return;
      setSession((prev) => {
        if (s) return prev.role === "admin" ? prev : { role: "admin", siteId: null };
        return prev.role === "admin" ? { role: null, siteId: null } : prev;
      });
      setAuthReady(true);
    });
    const unsubscribe = onOperatorAuthChange((s) => {
      if (!s) setSession((prev) => (prev.role === "admin" ? { role: null, siteId: null } : prev));
    });
    return () => { cancelled = true; unsubscribe(); };
  }, [supabaseMode]);

  // Loads the signed-in operator's projects (and their flights) from Supabase.
  useEffect(() => {
    if (!supabaseMode || session.role !== "admin") return;
    let cancelled = false;
    setSitesLoading(true);
    db.fetchOperatorSites()
      .then((rows) => { if (!cancelled) setSites(rows.map(hydrateSite)); })
      .catch((err) => { if (!cancelled) setDataError(friendlyCloudError(err, "Couldn't load projects.")); })
      .finally(() => { if (!cancelled) setSitesLoading(false); });
    return () => { cancelled = true; };
  }, [supabaseMode, session.role]);

  // Rehydrates a returning client session after a page reload — the project's
  // access code (not any secret token) is kept in this browser's session record
  // so the same SECURITY DEFINER lookup used at sign-in can run again.
  useEffect(() => {
    if (!supabaseMode || session.role !== "client" || !session.accessCode || session.fromFile || clientSiteData) return;
    let cancelled = false;
    setClientLoading(true);
    db.getSiteByAccessCode(session.accessCode)
      .then((site) => { if (!cancelled) setClientSiteData(site ? hydrateSite(site) : null); })
      .catch(() => { if (!cancelled) setClientSiteData(null); })
      .finally(() => { if (!cancelled) setClientLoading(false); });
    return () => { cancelled = true; };
  }, [supabaseMode, session.role, session.accessCode, clientSiteData]);

  // Projects created before cloud sync was switched on live only in this browser's
  // storage; surface them once the cloud list has loaded so they can be uploaded
  // instead of silently disappearing from view.
  useEffect(() => {
    if (!supabaseMode || session.role !== "admin" || sitesLoading) return;
    let cancelled = false;
    pendingLocalImports(sites).then((list) => { if (!cancelled) setLocalOnlySites(list); });
    return () => { cancelled = true; };
  }, [supabaseMode, session.role, sitesLoading]);

  const importLocalProjects = async () => {
    // A retry after a partial upload must skip rows that already made it up.
    const skipIfAlreadyUploaded = (pkey) => (err) => {
      if (!String(err?.message).includes(`"${pkey}"`)) throw err;
    };
    setImporting(true);
    let cloudSites = sites;
    try {
      for (const site of localOnlySites) {
        setImportState(site.id, "started");
        await db.createSite(site).catch(skipIfAlreadyUploaded("sites_pkey"));
        // Legacy flights have no id; derive a stable one so a retry hits the same row.
        const weeks = renumberWeeksByDate((site._weeks || []).map((w) => ({ ...w, id: w.id || `${site.id}-legacy-w${w.n}` })));
        for (const w of weeks) await db.addFlight(site.id, w).catch(skipIfAlreadyUploaded("flights_pkey"));
        setImportState(site.id, "done");
      }
    } catch (err) {
      setDataError(`Upload stopped partway: ${err.message || err}. Anything already uploaded is safe; click Upload again to finish.`);
    } finally {
      try { cloudSites = (await db.fetchOperatorSites()).map(hydrateSite); setSites(cloudSites); } catch {}
      setLocalOnlySites(await pendingLocalImports(cloudSites));
      setImporting(false);
    }
  };

  const openSite = (id) => { setActiveSiteId(id); setView("site"); };
  const previewClient = (id, tab = "interactive") => setClientPreview({ id, tab });
  const signOut = () => {
    if (supabaseMode) signOutOperator().catch(() => {});
    setSession({ role: null, siteId: null });
    setView("dashboard"); setActiveSiteId(null); setClientPreview(null); setClientSiteData(null);
  };

  const handleIngested = (siteId, weekEntry) => {
    const prevWeeks = sites.find((s) => s.id === siteId)?._weeks || [];
    const renumbered = renumberWeeksByDate([...prevWeeks, weekEntry]);
    setSites((prev) => prev.map((s) => (s.id === siteId ? { ...s, _weeks: renumbered } : s)));
    if (supabaseMode) {
      const inserted = renumbered.find((w) => w.id === weekEntry.id) || weekEntry;
      Promise.resolve(pendingCreates.current[siteId])
        .then(() => db.addFlight(siteId, inserted))
        .then(() => db.updateFlightNumbers(siteId, renumbered.filter((w) => w.id !== weekEntry.id)))
        .catch((err) => setDataError(err.message));
    }
  };

  const handleIngestedListing = (siteId, listingUpdate) => {
    setSites((prev) => prev.map((s) => (s.id === siteId
      ? { ...s, listing: { ...(s.listing || {}), ...listingUpdate } }
      : s)));
    if (supabaseMode) {
      const merged = { ...(sites.find((s) => s.id === siteId)?.listing || {}), ...listingUpdate };
      db.updateListing(siteId, merged).catch((err) => setDataError(err.message));
    }
  };

  const updateListingDescription = (siteId, description, descriptionMode) => {
    setSites((prev) => prev.map((s) => (s.id === siteId
      ? { ...s, listing: { ...(s.listing || {}), description, descriptionMode } }
      : s)));
    if (supabaseMode) {
      const merged = { ...(sites.find((s) => s.id === siteId)?.listing || {}), description, descriptionMode };
      db.updateListing(siteId, merged).catch((err) => setDataError(err.message));
    }
  };

  const updateWeekTrades = (siteId, weekN, trades) => {
    setSites((prev) => prev.map((s) => (s.id === siteId
      ? { ...s, _weeks: s._weeks.map((w) => (w.n === weekN ? { ...w, trades } : w)) }
      : s)));
    if (supabaseMode) db.updateFlightTrades(siteId, weekN, trades).catch((err) => setDataError(err.message));
  };

  const updateWeekNote = (siteId, weekN, note, noteMode) => {
    setSites((prev) => prev.map((s) => (s.id === siteId
      ? { ...s, _weeks: s._weeks.map((w) => (w.n === weekN ? { ...w, note, noteMode } : w)) }
      : s)));
    if (supabaseMode) db.updateFlightNote(siteId, weekN, note, noteMode).catch((err) => setDataError(err.message));
  };

  const addWeekMedia = (siteId, weekN, item) => {
    let nextMedia = [item];
    setSites((prev) => prev.map((s) => (s.id === siteId
      ? { ...s, _weeks: s._weeks.map((w) => {
          if (w.n !== weekN) return w;
          nextMedia = [...(w.media || []), item];
          return { ...w, media: nextMedia };
        }) }
      : s)));
    if (supabaseMode) db.updateFlightMedia(siteId, weekN, nextMedia).catch((err) => setDataError(err.message));
  };

  const removeWeekMedia = (siteId, weekN, mediaId) => {
    let nextMedia = [];
    setSites((prev) => prev.map((s) => (s.id === siteId
      ? { ...s, _weeks: s._weeks.map((w) => {
          if (w.n !== weekN) return w;
          nextMedia = (w.media || []).filter((m) => m.id !== mediaId);
          return { ...w, media: nextMedia };
        }) }
      : s)));
    if (supabaseMode) db.updateFlightMedia(siteId, weekN, nextMedia).catch((err) => setDataError(err.message));
  };

  // Adds a project that's already been built (by makeNewProject).
  const addProject = (project) => {
    setSites((prev) => [...prev, project]);
    if (supabaseMode) {
      const saving = db.createSite(project);
      pendingCreates.current[project.id] = saving.catch(() => {});
      saving.catch((err) => setDataError(err.message))
        .finally(() => { delete pendingCreates.current[project.id]; });
    }
  };
  const createProject = (data) => addProject(makeNewProject(data, sites.map((s) => s.id)));
  const updateProject = (data) => {
    setSites((prev) => prev.map((s) => (s.id === data.id ? { ...s, ...data, icon: resolveIcon(data.iconKey) } : s)));
    if (supabaseMode) db.updateSite(data).catch((err) => setDataError(err.message));
  };
  const deleteProject = (id) => {
    setSites((prev) => prev.filter((s) => s.id !== id));
    if (activeSiteId === id) { setActiveSiteId(null); setView("dashboard"); }
    if (supabaseMode) db.deleteSite(id).catch((err) => setDataError(err.message));
  };

  // Saves one project, photos included, as a file on this device.
  const exportProject = async (site) => {
    setNotice(`Preparing ${site.name}'s project file…`);
    try {
      const file = await buildProjectFile(site, (i, n) => {
        if (n) setNotice(`Preparing ${site.name}'s project file… flight ${Math.min(i + 1, n)} of ${n}`);
      });
      const bytes = downloadJson(file, projectFileName(site));
      setNotice(`Saved ${projectFileName(site)} (${(bytes / 1e6).toFixed(1)} MB) to your downloads.`);
    } catch (err) {
      setNotice(null);
      setDataError(friendlyCloudError(err, "Couldn't make the project file."));
    }
  };

  // Adds a project from a file. On this device a project with the same id can be
  // replaced (moving the newer copy over); otherwise it comes in as a copy.
  const importProject = async (file) => {
    if (!file) return;
    setDataError(null);
    let imported;
    try {
      imported = await parseProjectFile(file);
    } catch (err) {
      setDataError(err.message);
      return;
    }
    const { exportedAt, ...raw } = imported;
    const existing = sites.find((s) => s.id === raw.id);
    const ids = sites.map((s) => s.id);
    let project = raw;
    let replace = false;
    if (existing) {
      const when = exportedAt ? ` saved ${new Date(exportedAt).toLocaleString()}` : "";
      replace = !supabaseMode && window.confirm(
        `You already have "${existing.name}" here. Replace it with the copy in this file${when}?\n\nChoose Cancel to keep both.`);
      if (!replace) project = asCopy(raw, uniqueId(raw.id, ids), generateAccessCode(raw.id));
    }
    if (supabaseMode && sites.some((s) => s.accessCode === project.accessCode)) {
      project = { ...project, accessCode: generateAccessCode(project.id) };
    }
    const hydrated = hydrateSite(project);
    if (!supabaseMode) {
      setSites((prev) => (replace ? prev.map((s) => (s.id === project.id ? hydrated : s)) : [...prev, hydrated]));
      setNotice(`${replace ? "Replaced" : "Added"} ${project.name}.`);
      return;
    }
    setNotice(`Uploading ${project.name}…`);
    try {
      const { _weeks, ...siteRow } = project;
      await db.createSite(siteRow);
      for (const w of renumberWeeksByDate(_weeks || [])) await db.addFlight(project.id, w);
      setSites((await db.fetchOperatorSites()).map(hydrateSite));
      setNotice(`Added ${project.name}.`);
    } catch (err) {
      setNotice(null);
      setDataError(friendlyCloudError(err, "Couldn't upload that project."));
    }
  };

  const activeSite = sites.find((s) => s.id === activeSiteId);

  const clientSite = session.role === "client"
    ? (session.fromFile || supabaseMode ? clientSiteData : sites.find((s) => s.id === session.siteId))
    : null;
  // A project file is the pilot's own hand-off, so it opens whatever its saved setting.
  const clientAccessValid = !!(clientSite && (session.fromFile || clientSite.clientAccessEnabled));

  useEffect(() => {
    if (session.role === "client" && clientSite && !clientAccessValid) setSession({ role: null, siteId: null });
  }, [session.role, clientSite, clientAccessValid]);

  if (!authReady || clientLoading || (!supabaseMode && sitesLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center font-body" style={{ background: C.bg }}>
        <Loader2 className="animate-spin" size={22} color={C.cyan} />
      </div>
    );
  }

  if (session.role === null || (session.role === "client" && !clientAccessValid)) {
    return (
      <AccessGate sites={sites} supabaseMode={supabaseMode}
        onAdminLogin={() => setSession({ role: "admin", siteId: null })}
        onClientAccess={(id, siteData, accessCode) => {
          if (siteData) setClientSiteData(hydrateSite(siteData));
          setSession({ role: "client", siteId: id, accessCode });
        }}
        onOpenProjectFile={(siteData) => {
          setClientSiteData(hydrateSite(siteData));
          setSession({ role: "client", siteId: siteData.id, fromFile: true });
        }} />
    );
  }

  if (session.role === "client") {
    return <ClientPortal site={clientSite} mode="client" onExitPreview={signOut} />;
  }

  if (supabaseMode && sitesLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center font-body" style={{ background: C.bg }}>
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="animate-spin" size={22} color={C.cyan} />
          <div className="font-mono text-[11px]" style={{ color: C.faint }}>Loading your projects…</div>
        </div>
      </div>
    );
  }

  if (clientPreview) {
    const previewSite = sites.find((s) => s.id === clientPreview.id);
    return (
      <ClientPortal site={previewSite} mode="preview" initialTab={clientPreview.tab}
        onExitPreview={() => setClientPreview(null)} />
    );
  }

  return (
    <div className="min-h-screen font-body flex relative" style={{ background: C.bg }}>
      <style>{FONTS}</style>

      {/* ambient background glow — signature modern touch, quiet and slow */}
      <div className="ambient-glow pointer-events-none fixed -top-40 -left-32 w-[560px] h-[560px] rounded-full"
        style={{ background: "radial-gradient(circle, rgba(28,100,214,0.14), transparent 70%)", filter: "blur(10px)", zIndex: 0 }} />
      <div className="ambient-glow pointer-events-none fixed -bottom-52 -right-40 w-[620px] h-[620px] rounded-full"
        style={{ background: "radial-gradient(circle, rgba(126,193,250,0.20), transparent 70%)", filter: "blur(10px)", zIndex: 0, animationDelay: "-7s" }} />

      <aside className="glass w-56 shrink-0 p-4 flex-col gap-1 hidden md:flex relative z-10"
        style={{ borderRight: `1px solid ${C.line}`, background: "rgba(255,255,255,0.72)" }}>
        <div className="flex items-center gap-2 px-2 mb-6">
          <Logo size={34} />
          <div>
            <div className="font-display text-sm font-semibold leading-none" style={{ color: C.text }}>Wisconsin</div>
            <div className="font-mono text-[9px] tracking-widest" style={{ color: C.faint }}>AERIAL</div>
          </div>
        </div>
        <NavButton active={view === "dashboard"} icon={Home} label="Dashboard" onClick={() => setView("dashboard")} />
        <NavButton active={view === "ingest"} icon={FolderInput} label="Receiving engine" onClick={() => setView("ingest")} />
        <NavButton active={view === "quick"} icon={ArrowLeftRight} label="Quick compare" onClick={() => setView("quick")} />
        <NavButton active={view === "admin"} icon={Settings} label="Admin controls" onClick={() => setView("admin")} />
        {sites.length > 0 && (
          <>
            <div className="mt-6 px-2 font-mono text-[9px] uppercase tracking-widest" style={{ color: C.faint }}>Sites</div>
            {sites.map((s) => (
              <NavButton key={s.id} active={view === "site" && activeSiteId === s.id} icon={s.icon}
                label={s.name.split(" — ")[0].split(" Estates")[0]}
                onClick={() => openSite(s.id)} />
            ))}
          </>
        )}
        <div className="mt-auto px-2 pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
          <button onClick={signOut} className="btn-modern w-full flex items-center gap-2 pt-3 font-mono text-[10px]" style={{ color: C.faint }}>
            <LogOut size={12} /> Sign out (admin)
          </button>
          <BuildStamp className="mt-2" />
        </div>
      </aside>

      {/* mobile top nav */}
      <div className="glass md:hidden fixed top-0 left-0 right-0 z-30 flex items-center gap-1 p-2 overflow-x-auto"
        style={{ background: "rgba(255,255,255,0.85)", borderBottom: `1px solid ${C.line}` }}>
        <button onClick={() => setView("dashboard")} className="btn-modern p-2 rounded-lg shrink-0" style={{ background: view === "dashboard" ? C.panel2 : "transparent" }}><Home size={16} color={C.text} /></button>
        <button onClick={() => setView("ingest")} className="btn-modern p-2 rounded-lg shrink-0" style={{ background: view === "ingest" ? C.panel2 : "transparent" }}><FolderInput size={16} color={C.text} /></button>
        <button onClick={() => setView("quick")} className="btn-modern p-2 rounded-lg shrink-0" style={{ background: view === "quick" ? C.panel2 : "transparent" }}><ArrowLeftRight size={16} color={C.text} /></button>
        <button onClick={() => setView("admin")} className="btn-modern p-2 rounded-lg shrink-0" style={{ background: view === "admin" ? C.panel2 : "transparent" }}><Settings size={16} color={C.text} /></button>
        <button onClick={signOut} className="btn-modern p-2 rounded-lg shrink-0 ml-auto"><LogOut size={16} color={C.faint} /></button>
      </div>

      <main className="flex-1 p-5 md:p-8 pt-16 md:pt-8 max-w-4xl relative z-10">
        {!supabaseMode && (
          <div className="mb-4 flex items-start gap-2 px-3.5 py-2.5 rounded-xl font-body text-xs"
            style={{ background: "#FFF7E6", border: "1px solid #F2C46D", color: "#7A5300" }}>
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>
              <strong>Saved in this browser only.</strong> Projects here won't appear on your other devices, and access
              codes only work in this browser. To move a project or share it with a client, use <strong>Export project file</strong> on
              the project and <strong>Import project file</strong> in Admin controls.
            </span>
          </div>
        )}
        {supabaseMode && localOnlySites.length > 0 && (
          <div className="mb-4 flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-body text-xs flex-wrap"
            style={{ background: C.panel2, border: `1px solid ${C.cyanDim}`, color: C.text }}>
            <Upload size={14} color={C.cyan} className="shrink-0" />
            <span className="flex-1 min-w-[12rem]">
              {localOnlySites.length} project{localOnlySites.length === 1 ? " is" : "s are"} saved only in this browser
              ({localOnlySites.map((s) => s.name).join(", ")}). Upload to make {localOnlySites.length === 1 ? "it" : "them"} available
              on every device.
            </span>
            <button onClick={importLocalProjects} disabled={importing}
              className="btn-modern px-3 py-1.5 rounded-lg font-body text-xs font-medium disabled:opacity-60"
              style={{ background: C.cyan, color: C.onAccent }}>
              {importing ? "Uploading…" : "Upload to cloud"}
            </button>
          </div>
        )}
        {notice && (
          <div className="fade-in-up mb-4 flex items-center gap-2 px-3.5 py-2.5 rounded-xl font-body text-xs"
            style={{ background: C.panel2, border: `1px solid ${C.cyanDim}`, color: C.text }}>
            <HardDrive size={14} color={C.cyan} />
            <span className="flex-1">{notice}</span>
            <button onClick={() => setNotice(null)} className="font-mono text-[10px] uppercase tracking-widest" style={{ color: C.faint }}>Dismiss</button>
          </div>
        )}
        {dataError && (
          <div className="fade-in-up mb-4 flex items-center gap-2 px-3.5 py-2.5 rounded-xl font-body text-xs"
            style={{ background: "#FFF1EC", border: `1px solid ${C.orange}`, color: C.orange }}>
            <AlertCircle size={14} />
            <span className="flex-1">{dataError}</span>
            <button onClick={() => setDataError(null)} className="font-mono text-[10px] uppercase tracking-widest">Dismiss</button>
          </div>
        )}
        {view === "dashboard" && <Dashboard sites={sites} onOpen={openSite} onGoToAdmin={() => setView("admin")} />}
        {view === "site" && activeSite && (
          <SiteDetail site={activeSite} onBack={() => setView("dashboard")} onPreviewClient={previewClient}
            onGoToIngest={() => setView("ingest")} onUpdateTrades={updateWeekTrades}
            onUpdateNote={updateWeekNote} onAddMedia={addWeekMedia} onRemoveMedia={removeWeekMedia}
            onUpdateListingDescription={updateListingDescription}
            cloudSync={supabaseMode} onExport={exportProject} />
        )}
        {view === "ingest" && (
          <ReceivingEngine sites={sites} onIngested={handleIngested} onIngestedListing={handleIngestedListing}
            onCreateProject={addProject} onOpenSite={openSite} />
        )}
        {view === "quick" && <QuickCompare />}
        {view === "admin" && (
          <AdminControls sites={sites} onCreate={createProject} onUpdate={updateProject} onDelete={deleteProject}
            onImport={importProject} />
        )}
        <BuildStamp className="md:hidden mt-10 text-center" />
      </main>
    </div>
  );
}
