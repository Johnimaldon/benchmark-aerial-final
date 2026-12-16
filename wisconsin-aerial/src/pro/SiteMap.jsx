// The map view: one project image (orthomosaic first) with zoom and pan, and the
// pilot's markup on top of it: pins with notes and issue tags, and distance and area
// measurements. Clients see the marks the pilot shares with them and can comment.
//
// Measuring needs a scale for each image, because JPG and PNG exports carry none.
// The panel under the image always says how the scale was set, or that it isn't.
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  MapPin, Ruler, Pentagon, Hand, ZoomIn, ZoomOut, Maximize2, Trash2, X, Check, Eye, EyeOff,
  MessageSquare, Send, Scale, AlertCircle, Loader2, Settings2, ChevronDown, Undo2, CheckCircle2,
  Circle, Layers,
} from "lucide-react";
import { C } from "../lib/theme.js";
import { siteImages, defaultMapImage } from "../lib/media.js";
import { TAGS, tagInfo, annotationColor, newId, MEASURE_COLOR } from "../lib/annotations.js";
import {
  CAMERAS, LENGTH_UNITS, isStraightDown, groundWidthFromHeight, orthoWidthFromHeight, groundWidthFromGsd,
  groundWidthFromKnown, makeScale, isValidScale, pathLengthM, areaM2, formatLength, formatArea, toMeters,
  describeScale, scaleConfidence, measurementText, M_PER_FT, DEFAULT_PHOTO_SIZE, MAX_TILT_DEG,
} from "../lib/measure.js";

const UNITS_KEY = "wisconsin-aerial:units";
const NAME_KEY = "wisconsin-aerial:comment-name";
const PRO_KEY = "wisconsin-aerial:pro-mode";

export function useUnits() {
  const [units, setUnits] = useState(() => {
    try { return localStorage.getItem(UNITS_KEY) === "metric" ? "metric" : "imperial"; } catch { return "imperial"; }
  });
  const set = (u) => { setUnits(u); try { localStorage.setItem(UNITS_KEY, u); } catch {} };
  return [units, set];
}

function useProMode() {
  const [pro, setPro] = useState(() => { try { return localStorage.getItem(PRO_KEY) === "1"; } catch { return false; } });
  const set = (v) => { setPro(v); try { localStorage.setItem(PRO_KEY, v ? "1" : "0"); } catch {} };
  return [pro, set];
}

const btn = "btn-modern flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-body text-xs";
const inputCls = "w-full rounded-lg px-2.5 py-1.5 font-body text-xs outline-none";
const inputStyle = { background: C.panel2, color: C.text, border: `1px solid ${C.line}` };

function fmtWhen(at) {
  if (!at) return "";
  const d = new Date(at);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// Number shown on each pin, in the order pins were made on that image.
export function pinNumbers(list) {
  const out = {};
  let n = 0;
  for (const a of [...list].sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)))) {
    if (a.kind === "pin") out[a.id] = ++n;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  The image with its marks, shared by the map view and the PDF        */
/* ------------------------------------------------------------------ */
// Draws marks over an image box. Coordinates are fractions of the width and height;
// the SVG is stretched over the image, so lines are drawn with non-scaling strokes.
export function MarkupOverlay({ marks, aspect, numbers = {}, selectedId, draft, scaleLine, zoom = 1, onSelect, printMode }) {
  const H = 1000 * aspect;
  const p = ([x, y]) => `${x * 1000},${y * H}`;
  const r = (printMode ? 9 : 11) / zoom;
  return (
    <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full"
      style={{ pointerEvents: "none", overflow: "visible" }}>
      {scaleLine && scaleLine.length === 2 && (
        <polyline points={scaleLine.map(p).join(" ")} fill="none" stroke="#111827" strokeWidth="2.5"
          strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
      )}
      {marks.filter((a) => a.kind !== "pin").map((a) => {
        const color = annotationColor(a);
        const sel = a.id === selectedId;
        const pts = a.points.map(p).join(" ");
        return (
          <g key={a.id} style={{ pointerEvents: onSelect ? "auto" : "none", cursor: onSelect ? "pointer" : "default" }}
            onPointerDown={onSelect ? (e) => { e.stopPropagation(); onSelect(a.id); } : undefined}>
            {a.kind === "area" ? (
              <polygon points={pts} fill={color} fillOpacity={sel ? 0.28 : 0.16} stroke={color}
                strokeWidth={sel ? 3.5 : 2.5} vectorEffect="non-scaling-stroke" />
            ) : (
              <polyline points={pts} fill="none" stroke={color} strokeWidth={sel ? 3.5 : 2.5}
                vectorEffect="non-scaling-stroke" />
            )}
            {/* wide invisible line to make thin marks easy to tap */}
            {onSelect && (
              a.kind === "area"
                ? <polygon points={pts} fill="transparent" stroke="transparent" strokeWidth="14" vectorEffect="non-scaling-stroke" />
                : <polyline points={pts} fill="none" stroke="transparent" strokeWidth="14" vectorEffect="non-scaling-stroke" />
            )}
          </g>
        );
      })}
      {marks.filter((a) => a.kind === "pin").map((a) => {
        const color = annotationColor(a);
        const [x, y] = a.points[0];
        const sel = a.id === selectedId;
        return (
          <g key={a.id} transform={`translate(${x * 1000},${y * H})`}
            style={{ pointerEvents: onSelect ? "auto" : "none", cursor: onSelect ? "pointer" : "default" }}
            onPointerDown={onSelect ? (e) => { e.stopPropagation(); onSelect(a.id); } : undefined}>
            <circle r={sel ? r * 1.3 : r} fill={color} stroke="#FFFFFF" strokeWidth={2 / zoom}
              opacity={a.status === "resolved" ? 0.55 : 1} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={r * 1.1} fill="#FFFFFF"
              fontFamily="system-ui, sans-serif" fontWeight="700">{numbers[a.id] || ""}</text>
          </g>
        );
      })}
      {draft && draft.points.length > 0 && (
        <g>
          {draft.kind === "area" && draft.points.length > 2 ? (
            <polygon points={draft.points.map(p).join(" ")} fill={MEASURE_COLOR} fillOpacity="0.15"
              stroke={MEASURE_COLOR} strokeWidth="2.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
          ) : (
            <polyline points={draft.points.map(p).join(" ")} fill="none"
              stroke={draft.kind === "scale" ? "#111827" : MEASURE_COLOR} strokeWidth="2.5" strokeDasharray="5 4"
              vectorEffect="non-scaling-stroke" />
          )}
          {draft.points.map(([x, y], i) => (
            <circle key={i} cx={x * 1000} cy={y * H} r={5 / zoom} fill="#FFFFFF"
              stroke={draft.kind === "scale" ? "#111827" : MEASURE_COLOR} strokeWidth={2 / zoom} />
          ))}
        </g>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Zoomable image                                                      */
/* ------------------------------------------------------------------ */
function ZoomImage({ image, tool, onPoint, children, onAspect }) {
  const boxRef = useRef(null);
  const imgRef = useRef(null);
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const pointers = useRef(new Map());
  const gesture = useRef(null);

  useEffect(() => { setView({ z: 1, x: 0, y: 0 }); }, [image?.key]);

  const clampView = useCallback((v) => {
    const box = boxRef.current;
    if (!box) return v;
    const w = box.clientWidth, h = box.clientHeight;
    const z = Math.min(12, Math.max(1, v.z));
    const minX = w - w * z, minY = h - h * z;
    return { z, x: Math.min(0, Math.max(minX, v.x)), y: Math.min(0, Math.max(minY, v.y)) };
  }, []);

  const zoomAt = (factor, cx, cy) => {
    setView((v) => {
      const z = Math.min(12, Math.max(1, v.z * factor));
      const k = z / v.z;
      return clampView({ z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k });
    });
  };

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (e) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  });

  const toImage = (clientX, clientY) => {
    const r = imgRef.current?.getBoundingClientRect();
    if (!r || !r.width) return null;
    const x = (clientX - r.left) / r.width, y = (clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    return [x, y];
  };

  const onPointerDown = (e) => {
    boxRef.current.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { type: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), view };
    } else {
      gesture.current = { type: "drag", sx: e.clientX, sy: e.clientY, view, moved: false };
    }
  };
  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.type === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = boxRef.current.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      const z = Math.min(12, Math.max(1, g.view.z * (d / g.d)));
      const k = z / g.view.z;
      setView(clampView({ z, x: cx - (cx - g.view.x) * k, y: cy - (cy - g.view.y) * k }));
    } else if (g.type === "drag") {
      const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
      if (Math.hypot(dx, dy) > 4) g.moved = true;
      if (g.moved) setView(clampView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy }));
    }
  };
  const onPointerUp = (e) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (g?.type === "drag" && !g.moved && tool !== "pan") {
      const pt = toImage(e.clientX, e.clientY);
      if (pt) onPoint(pt);
    }
    if (pointers.current.size === 0) gesture.current = null;
    else if (pointers.current.size === 1) {
      const [only] = [...pointers.current.values()];
      gesture.current = { type: "drag", sx: only.x, sy: only.y, view, moved: true };
    }
  };

  const center = (f) => {
    const box = boxRef.current;
    if (box) zoomAt(f, box.clientWidth / 2, box.clientHeight / 2);
  };

  return (
    <div className="relative">
      <div ref={boxRef}
        className="relative overflow-hidden rounded-xl select-none"
        style={{
          background: "#0B1220", border: `1px solid ${C.line}`, touchAction: "none",
          cursor: tool === "pan" ? "grab" : "crosshair",
        }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}>
        <div style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, transformOrigin: "0 0" }}>
          <div className="relative">
            <img ref={imgRef} src={image.url} alt={image.label} draggable={false} className="block w-full h-auto"
              onLoad={(e) => onAspect?.(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)} />
            {typeof children === "function" ? children(view.z) : children}
          </div>
        </div>
      </div>
      <div className="absolute top-2 right-2 flex flex-col gap-1">
        {[
          { icon: ZoomIn, f: 1.4, label: "Zoom in" },
          { icon: ZoomOut, f: 1 / 1.4, label: "Zoom out" },
        ].map((b) => (
          <button key={b.label} type="button" onClick={() => center(b.f)} title={b.label} aria-label={b.label}
            className="btn-modern p-1.5 rounded-lg" style={{ background: "rgba(255,255,255,0.92)", border: `1px solid ${C.line}` }}>
            <b.icon size={14} color={C.text} />
          </button>
        ))}
        <button type="button" onClick={() => setView({ z: 1, x: 0, y: 0 })} title="Fit" aria-label="Fit whole image"
          className="btn-modern p-1.5 rounded-lg" style={{ background: "rgba(255,255,255,0.92)", border: `1px solid ${C.line}` }}>
          <Maximize2 size={14} color={C.text} />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Scale panel                                                         */
/* ------------------------------------------------------------------ */
function ScalePanel({ image, aspect, scale, units, pro, canEdit, flightPhoto, draftLine, onStartLine, onCancelLine, onSave, onClear }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState("known");
  const [len, setLen] = useState("");
  const [lenUnit, setLenUnit] = useState(units === "metric" ? "m" : "ft");
  const [label, setLabel] = useState("");
  const [height, setHeight] = useState("");
  const [heightUnit, setHeightUnit] = useState(units === "metric" ? "m" : "ft");
  const [camera, setCamera] = useState(CAMERAS[0].id);
  const [gsd, setGsd] = useState("");
  const [error, setError] = useState(null);

  const isOrtho = image.kind === "ortho";
  const isPano = image.kind === "panorama";
  const tilt = image.gimbalPitch;
  const straight = image.kind === "photo" ? isStraightDown(tilt) : null;

  useEffect(() => {
    setOpen(false); setError(null); setLen(""); setLabel(""); setGsd("");
    const h = image.kind === "photo" ? image.relAltitude : flightPhoto?.relAltitude;
    if (Number.isFinite(h)) setHeight(String(Math.round((heightUnit === "ft" ? h / M_PER_FT : h) * 10) / 10));
    else setHeight("");
    setMethod("known");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image.key]);

  const exportW = image.origWidth || null;

  const save = () => {
    setError(null);
    let s = null;
    if (method === "known") {
      const lengthM = toMeters(len, lenUnit);
      if (!draftLine || draftLine.length < 2) return setError("Draw a line over something you measured on site first.");
      if (!lengthM) return setError("Enter the real length of that line.");
      const gw = groundWidthFromKnown({ points: draftLine, lengthM, aspect });
      s = makeScale("known", gw, aspect, { lengthM, label: label.trim(), points: draftLine });
    } else if (method === "height") {
      const heightM = toMeters(height, heightUnit);
      const cam = CAMERAS.find((c) => c.id === camera);
      if (!heightM) return setError("Enter the flight height above the ground you're measuring.");
      if (isOrtho) {
        const photoW = flightPhoto?.origWidth || DEFAULT_PHOTO_SIZE.w;
        const photoH = flightPhoto?.origHeight || DEFAULT_PHOTO_SIZE.h;
        if (!exportW) return setError("This orthomosaic was added before the portal kept its original size. Use a known length or the ground resolution instead.");
        const gw = orthoWidthFromHeight({ heightM, f35: cam.f35, photoW, photoH, exportW });
        s = makeScale("height", gw, aspect, { heightM, camera: cam.id, forOrtho: true });
      } else {
        const w = image.origWidth || 4, h = image.origHeight || 4 * aspect;
        const gw = groundWidthFromHeight({ heightM, f35: cam.f35, imgW: w, imgH: h });
        s = makeScale("height", gw, aspect, { heightM, camera: cam.id, forOrtho: false });
      }
    } else {
      const v = parseFloat(String(gsd).replace(/,/g, ""));
      if (!(v > 0)) return setError("Enter the ground resolution in centimeters per pixel.");
      if (!exportW) return setError("This image was added before the portal kept its original size, so the ground resolution can't be applied. Use a known length instead.");
      const gw = groundWidthFromGsd({ gsdM: v / 100, exportW });
      s = makeScale("gsd", gw, aspect, { gsdM: v / 100 });
    }
    if (!s) return setError("That didn't give a usable scale. Check the numbers and try again.");
    onSave(s);
    setOpen(false);
  };

  if (isPano) {
    return (
      <div className="rounded-xl p-3 font-body text-xs flex items-start gap-2" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
        <AlertCircle size={14} className="shrink-0 mt-0.5" color={C.faint} />
        Panoramas can't be measured, because the distance across them changes from place to place. Pins and notes still work.
      </div>
    );
  }

  return (
    <div className="rounded-xl p-3" style={{ background: C.panel, border: `1px solid ${isValidScale(scale) ? C.line : "#F2C46D"}` }}>
      <div className="flex items-start gap-2">
        <Scale size={14} className="shrink-0 mt-0.5" color={isValidScale(scale) ? C.cyan : "#B7791F"} />
        <div className="flex-1 min-w-0">
          <div className="font-body text-xs" style={{ color: C.text }}>
            {describeScale(scale, units)}
          </div>
          {isValidScale(scale) ? (
            <div className="font-mono text-[10px] mt-0.5" style={{ color: C.faint }}>
              Accuracy: {scaleConfidence(scale)}. Measurements here are for planning, not a survey.
            </div>
          ) : (
            <div className="font-mono text-[10px] mt-0.5" style={{ color: C.faint }}>
              JPG and PNG exports don't carry a scale, so each image needs one before distances and areas can be shown.
            </div>
          )}
        </div>
        {canEdit && !open && (
          <button type="button" onClick={() => setOpen(true)} className={btn}
            style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.cyanDim}` }}>
            {isValidScale(scale) ? "Change scale" : "Set scale"}
          </button>
        )}
      </div>

      {canEdit && open && (
        <div className="mt-3 pt-3 space-y-2.5" style={{ borderTop: `1px solid ${C.line}` }}>
          <div className="flex flex-wrap gap-1">
            {[
              { id: "known", label: "Known length" },
              { id: "height", label: "Flight height" },
              ...(pro || method === "gsd" ? [{ id: "gsd", label: "Ground resolution" }] : []),
            ].map((m) => (
              <button key={m.id} type="button" onClick={() => { setMethod(m.id); setError(null); }}
                className="btn-modern px-2.5 py-1 rounded-md font-body text-xs"
                style={{ background: method === m.id ? C.cyan : C.panel2, color: method === m.id ? "#FFFFFF" : C.muted }}>
                {m.label}
              </button>
            ))}
          </div>

          {method === "known" && (
            <div className="space-y-2">
              <p className="font-body text-xs" style={{ color: C.muted }}>
                The most accurate way. Draw a line on the image over something you measured on site (a curb, a slab
                edge, a parking stall), then enter its real length.
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                {draftLine?.length === 2 ? (
                  <span className="font-mono text-[11px] flex items-center gap-1" style={{ color: C.ok }}>
                    <Check size={12} /> Line drawn
                  </span>
                ) : (
                  <span className="font-mono text-[11px]" style={{ color: C.faint }}>Tap the two ends of the line on the image.</span>
                )}
                <button type="button" onClick={onStartLine} className={btn} style={{ background: C.panel2, color: C.text }}>
                  <Ruler size={12} /> {draftLine?.length ? "Redraw line" : "Draw line"}
                </button>
              </div>
              <div className="flex gap-2">
                <input value={len} onChange={(e) => setLen(e.target.value)} inputMode="decimal" placeholder="Real length"
                  className={inputCls} style={inputStyle} />
                <select value={lenUnit} onChange={(e) => setLenUnit(e.target.value)} className={inputCls} style={{ ...inputStyle, width: "8rem" }}>
                  {LENGTH_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
                </select>
              </div>
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="What it is (optional), like north curb"
                maxLength={80} className={inputCls} style={inputStyle} />
            </div>
          )}

          {method === "height" && (
            <div className="space-y-2">
              <p className="font-body text-xs" style={{ color: C.muted }}>
                {isOrtho
                  ? "An estimate: it assumes the orthomosaic was exported at the photos' full resolution and the ground is flat. A known length is more reliable."
                  : "An estimate for a straight-down photo over flat ground, using the height above the ground you're measuring."}
              </p>
              {image.kind === "photo" && straight === false && (
                <div className="font-body text-xs flex items-start gap-1.5" style={{ color: C.orange }}>
                  <AlertCircle size={13} className="shrink-0 mt-0.5" />
                  This photo was taken {Number.isFinite(tilt) ? `${Math.round(Math.abs(tilt + 90))}° from straight down` : "at an angle"}, more
                  than {MAX_TILT_DEG}°, so flight height would give the wrong scale. Use a known length.
                </div>
              )}
              {image.kind === "photo" && straight === null && (
                <div className="font-body text-xs" style={{ color: C.faint }}>
                  This photo doesn't record its camera angle, so check it was taken straight down.
                </div>
              )}
              <div className="flex gap-2">
                <input value={height} onChange={(e) => setHeight(e.target.value)} inputMode="decimal" placeholder="Height above ground"
                  className={inputCls} style={inputStyle} />
                <select value={heightUnit} onChange={(e) => setHeightUnit(e.target.value)} className={inputCls} style={{ ...inputStyle, width: "8rem" }}>
                  <option value="ft">feet</option>
                  <option value="m">meters</option>
                </select>
              </div>
              <select value={camera} onChange={(e) => setCamera(e.target.value)} className={inputCls} style={inputStyle}>
                {CAMERAS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              {(image.kind === "photo" ? Number.isFinite(image.relAltitude) : Number.isFinite(flightPhoto?.relAltitude)) && (
                <div className="font-mono text-[10px]" style={{ color: C.faint }}>
                  Filled in from the drone's recorded height above its takeoff point. Change it if the ground here is higher or lower.
                </div>
              )}
            </div>
          )}

          {method === "gsd" && (
            <div className="space-y-2">
              <p className="font-body text-xs" style={{ color: C.muted }}>
                Use the ground resolution your mapping software reports for this export, in centimeters per pixel.
                {exportW ? ` This image was ${exportW.toLocaleString()} pixels wide when added.` : ""}
              </p>
              <input value={gsd} onChange={(e) => setGsd(e.target.value)} inputMode="decimal" placeholder="cm per pixel, like 1.8"
                className={inputCls} style={inputStyle} />
            </div>
          )}

          {error && <div className="font-body text-xs" style={{ color: C.orange }}>{error}</div>}
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={save} className={btn} style={{ background: C.cyan, color: "#FFFFFF" }}>
              <Check size={12} /> Save scale
            </button>
            <button type="button" onClick={() => { setOpen(false); onCancelLine(); setError(null); }} className={btn}
              style={{ background: C.panel2, color: C.muted }}>
              Cancel
            </button>
            {isValidScale(scale) && (
              <button type="button" onClick={() => { onClear(); setOpen(false); }} className={`${btn} ml-auto`}
                style={{ color: C.orange }}>
                <Trash2 size={12} /> Remove scale
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  One mark: details and comments                                      */
/* ------------------------------------------------------------------ */
function MarkDetail({ mark, number, scale, units, role, pro, commentsMode, commentsNote, onChange, onDelete, onComment, onClose }) {
  const isPilot = role === "pilot";
  const [title, setTitle] = useState(mark.title);
  const [note, setNote] = useState(mark.note);
  const [body, setBody] = useState("");
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) || ""; } catch { return ""; } });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => { setTitle(mark.title); setNote(mark.note); setConfirmDelete(false); setError(null); }, [mark.id]);

  const dirty = title !== mark.title || note !== mark.note;
  const value = measurementText(mark, scale, units);
  const tag = tagInfo(mark.tag);

  const send = async () => {
    const text = body.trim();
    if (!text) return;
    setSending(true); setError(null);
    try {
      if (role === "client") { try { localStorage.setItem(NAME_KEY, name.trim()); } catch {} }
      await onComment(mark.id, text, role === "client" ? name.trim() : "");
      setBody("");
    } catch (err) {
      setError(err?.message || "Couldn't post that comment.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-xl p-3.5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-start gap-2 mb-2">
        <span className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-bold"
          style={{ background: annotationColor(mark), color: "#FFFFFF" }}>
          {mark.kind === "pin" ? number : mark.kind === "distance" ? <Ruler size={12} /> : <Pentagon size={12} />}
        </span>
        <div className="flex-1 min-w-0">
          {isPilot ? (
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120}
              placeholder={mark.kind === "pin" ? "Title, like Silt fence down" : mark.kind === "distance" ? "Label, like Driveway length" : "Label, like Slab A"}
              className={inputCls} style={inputStyle} />
          ) : (
            <div className="font-display text-sm font-semibold" style={{ color: C.text }}>
              {mark.title || (mark.kind === "pin" ? tag.label : mark.kind === "distance" ? "Distance" : "Area")}
            </div>
          )}
          {value && (
            <div className="font-mono text-xs mt-1" style={{ color: C.text }}>{value}</div>
          )}
          {mark.kind !== "pin" && !value && (
            <div className="font-mono text-[10px] mt-1" style={{ color: C.faint }}>No scale on this image yet, so no value.</div>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close"><X size={14} color={C.faint} /></button>
      </div>

      {mark.kind === "pin" && (
        <div className="flex flex-wrap items-center gap-1 mb-2">
          {isPilot ? TAGS.map((t) => (
            <button key={t.id} type="button" onClick={() => onChange({ tag: t.id })}
              className="btn-modern px-2 py-0.5 rounded-full font-body text-[11px]"
              style={{ background: mark.tag === t.id ? t.color : C.panel2, color: mark.tag === t.id ? "#FFFFFF" : C.muted }}>
              {t.label}
            </button>
          )) : (
            <span className="px-2 py-0.5 rounded-full font-body text-[11px]" style={{ background: tag.color, color: "#FFFFFF" }}>{tag.label}</span>
          )}
          <span className="ml-auto font-mono text-[10px] flex items-center gap-1"
            style={{ color: mark.status === "resolved" ? C.ok : C.faint }}>
            {mark.status === "resolved" ? <CheckCircle2 size={11} /> : <Circle size={11} />}
            {mark.status === "resolved" ? "Resolved" : "Open"}
          </span>
        </div>
      )}

      {isPilot ? (
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000}
          placeholder="Note for this spot (what you saw, what needs doing)" className={inputCls} style={inputStyle} />
      ) : mark.note ? (
        <p className="font-body text-sm leading-relaxed whitespace-pre-line" style={{ color: C.muted }}>{mark.note}</p>
      ) : null}

      {isPilot && (
        <div className="flex items-center gap-2 flex-wrap mt-2">
          {dirty && (
            <button type="button" onClick={() => onChange({ title: title.trim(), note: note.trim() })} className={btn}
              style={{ background: C.cyan, color: "#FFFFFF" }}>
              <Check size={12} /> Save
            </button>
          )}
          {mark.kind === "pin" && (
            <button type="button" onClick={() => onChange({ status: mark.status === "resolved" ? "open" : "resolved" })}
              className={btn} style={{ background: C.panel2, color: C.text }}>
              {mark.status === "resolved" ? <Circle size={12} /> : <CheckCircle2 size={12} />}
              {mark.status === "resolved" ? "Reopen" : "Mark resolved"}
            </button>
          )}
          <button type="button" onClick={() => onChange({ clientVisible: !mark.clientVisible })} className={btn}
            style={{ background: C.panel2, color: mark.clientVisible ? C.text : C.orange }}
            title={mark.clientVisible ? "Your client can see this" : "Only you can see this"}>
            {mark.clientVisible ? <Eye size={12} /> : <EyeOff size={12} />}
            {mark.clientVisible ? "Client can see" : "Hidden from client"}
          </button>
          {confirmDelete ? (
            <span className="flex items-center gap-1.5 ml-auto">
              <button type="button" onClick={onDelete} className={btn} style={{ background: C.orange, color: "#FFFFFF" }}>Delete</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className={btn} style={{ color: C.muted }}>Keep</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className={`${btn} ml-auto`} style={{ color: C.orange }}
              aria-label="Delete this mark">
              <Trash2 size={12} />
            </button>
          )}
        </div>
      )}

      {(mark.kind === "pin" || mark.comments.length > 0) && (
        <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
          <div className="flex items-center gap-1.5 mb-2 font-mono text-[9px] uppercase tracking-widest" style={{ color: C.faint }}>
            <MessageSquare size={11} /> Comments ({mark.comments.length})
          </div>
          <div className="space-y-2 mb-2">
            {mark.comments.map((c) => (
              <div key={c.id} className="rounded-lg px-2.5 py-2" style={{ background: c.role === "pilot" ? C.panel2 : "#FFF7E6" }}>
                <div className="font-mono text-[10px] mb-0.5" style={{ color: C.faint }}>
                  {c.role === "pilot" ? "Wisconsin Aerial" : (c.name || "Client")} · {fmtWhen(c.at)}
                </div>
                <div className="font-body text-xs whitespace-pre-line" style={{ color: C.text }}>{c.body}</div>
              </div>
            ))}
          </div>
          {commentsMode === "enabled" ? (
            <div className="space-y-1.5">
              {role === "client" && (
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Your name"
                  className={inputCls} style={inputStyle} />
              )}
              <div className="flex gap-1.5">
                <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={2000}
                  placeholder={role === "client" ? "Ask a question or reply" : "Reply to your client"}
                  className={inputCls} style={inputStyle} />
                <button type="button" onClick={send} disabled={sending || !body.trim()}
                  className="btn-modern px-2.5 rounded-lg disabled:opacity-50" style={{ background: C.cyan }} aria-label="Post comment">
                  {sending ? <Loader2 size={14} className="animate-spin" color="#FFFFFF" /> : <Send size={14} color="#FFFFFF" />}
                </button>
              </div>
              {error && <div className="font-body text-xs" style={{ color: C.orange }}>{error}</div>}
            </div>
          ) : commentsNote ? (
            <div className="font-body text-[11px]" style={{ color: C.faint }}>{commentsNote}</div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  The map view                                                        */
/* ------------------------------------------------------------------ */
// role: "pilot" (can mark, measure, set scales) or "client" (reads shared marks,
//   comments, and can measure for themselves on images that have a scale).
// commentsMode: "enabled" | "disabled", with commentsNote saying why when disabled.
export default function SiteMap({
  site, role = "pilot", annotations = [], scales = {}, onSaveAnnotation, onDeleteAnnotation,
  onSaveScale, onComment, commentsMode = "enabled", commentsNote = "", saveError,
}) {
  const images = useMemo(() => siteImages(site), [site]);
  const [key, setKey] = useState(() => defaultMapImage(images)?.key || null);
  const image = images.find((i) => i.key === key) || defaultMapImage(images);
  const [aspect, setAspect] = useState(0.75);
  const [tool, setTool] = useState("pan");
  const [draft, setDraft] = useState(null); // { kind, points }
  const [scaleLine, setScaleLine] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [units, setUnits] = useUnits();
  const [pro, setPro] = useProMode();
  const [showHidden, setShowHidden] = useState(true);
  const isPilot = role === "pilot";

  // A mark opened from the list on another image is selected once that image shows.
  const pendingSelect = useRef(null);
  useEffect(() => {
    setDraft(null); setScaleLine(null); setTool("pan");
    setSelectedId(pendingSelect.current);
    pendingSelect.current = null;
  }, [image?.key]);

  const scale = image ? scales[image.key] : null;
  const marksHere = useMemo(() => annotations.filter((a) => a.imageKey === image?.key), [annotations, image?.key]);
  const visibleMarks = marksHere.filter((a) => showHidden || a.clientVisible);
  const numbers = useMemo(() => pinNumbers(marksHere), [marksHere]);
  const selected = annotations.find((a) => a.id === selectedId) || null;
  const canMeasure = image && image.kind !== "panorama";
  const flightPhoto = useMemo(() => {
    if (!image) return null;
    return images.find((i) => i.flightId === image.flightId && i.kind === "photo" && Number.isFinite(i.relAltitude)) || null;
  }, [images, image]);

  const otherCounts = useMemo(() => {
    const m = {};
    for (const a of annotations) m[a.imageKey] = (m[a.imageKey] || 0) + 1;
    return m;
  }, [annotations]);

  if (!images.length || !image) {
    return (
      <div className="rounded-xl p-8 text-center font-body text-sm" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.muted }}>
        {isPilot ? "Add a capture with photos or an orthomosaic to mark it up and measure on it." : "No imagery to show here yet."}
      </div>
    );
  }

  const startTool = (t) => {
    setSelectedId(null);
    setScaleLine(null);
    setDraft(t === "distance" || t === "area" ? { kind: t, points: [] } : null);
    setTool(t);
  };

  const finishDraft = () => {
    if (!draft) return;
    const need = draft.kind === "area" ? 3 : 2;
    if (draft.points.length < need) return;
    if (isPilot) {
      const now = new Date().toISOString();
      const a = {
        id: newId("a"), imageKey: image.key, kind: draft.kind, points: draft.points, title: "", note: "",
        tag: "note", status: "open", clientVisible: true, createdAt: now, updatedAt: now, comments: [],
      };
      onSaveAnnotation(a);
      setSelectedId(a.id);
      setDraft(null);
      setTool("pan");
    } else {
      // A client's own measurement isn't saved; it stays on screen until cleared.
      setDraft({ ...draft, done: true });
      setTool("pan");
    }
  };

  const onPoint = (pt) => {
    if (tool === "pin" && isPilot) {
      const now = new Date().toISOString();
      const a = {
        id: newId("a"), imageKey: image.key, kind: "pin", points: [pt], title: "", note: "",
        tag: "issue", status: "open", clientVisible: true, createdAt: now, updatedAt: now, comments: [],
      };
      onSaveAnnotation(a);
      setSelectedId(a.id);
      setTool("pan");
      return;
    }
    if (tool === "scale") {
      setScaleLine((line) => (!line || line.length >= 2 ? [pt] : [...line, pt]));
      return;
    }
    if (tool === "distance" || tool === "area") {
      setDraft((d) => (d && !d.done ? { ...d, points: [...d.points, pt] } : { kind: tool, points: [pt] }));
      return;
    }
    if (tool === "pan") setSelectedId(null);
  };

  const updateMark = (patch) => {
    if (!selected) return;
    onSaveAnnotation({ ...selected, ...patch, updatedAt: new Date().toISOString() });
  };

  const draftValue = draft && draft.points.length >= (draft.kind === "area" ? 3 : 2) && isValidScale(scale)
    ? draft.kind === "area"
      ? `${formatArea(areaM2(draft.points, scale), units)}, ${formatLength(pathLengthM(draft.points, scale, true), units)} around`
      : formatLength(pathLengthM(draft.points, scale), units)
    : null;

  const tools = [
    { id: "pan", label: "Move", icon: Hand, show: true },
    { id: "pin", label: "Pin a note", icon: MapPin, show: isPilot },
    { id: "distance", label: "Distance", icon: Ruler, show: canMeasure && (isPilot || isValidScale(scale)) },
    { id: "area", label: "Area", icon: Pentagon, show: canMeasure && (isPilot || isValidScale(scale)) },
  ].filter((t) => t.show);

  const hint = tool === "pin" ? "Tap the image where the note belongs."
    : tool === "distance" ? "Tap points along the line, then press Finish."
    : tool === "area" ? "Tap the corners of the area, then press Finish."
    : tool === "scale" ? "Tap the two ends of something you measured on site."
    : "Drag to move around, scroll or pinch to zoom. Tap a mark to open it.";

  return (
    <div className="space-y-3">
      {/* picture picker */}
      <div className="flex items-center gap-2 flex-wrap">
        <Layers size={14} color={C.faint} />
        <select value={image.key} onChange={(e) => setKey(e.target.value)}
          className="rounded-lg px-2.5 py-1.5 font-body text-xs outline-none max-w-full" style={inputStyle}>
          {images.map((i) => (
            <option key={i.key} value={i.key}>
              {i.label}{otherCounts[i.key] ? ` (${otherCounts[i.key]} mark${otherCounts[i.key] === 1 ? "" : "s"})` : ""}
            </option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-1 rounded-lg p-0.5" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
          {[{ id: "imperial", label: "ft" }, { id: "metric", label: "m" }].map((u) => (
            <button key={u.id} type="button" onClick={() => setUnits(u.id)}
              className="btn-modern px-2 py-0.5 rounded-md font-mono text-[11px]"
              style={{ background: units === u.id ? C.cyan : "transparent", color: units === u.id ? "#FFFFFF" : C.muted }}>
              {u.label}
            </button>
          ))}
        </div>
        {isPilot && (
          <button type="button" onClick={() => setPro(!pro)} className={btn}
            style={{ background: pro ? C.text : C.panel2, color: pro ? "#FFFFFF" : C.muted }}
            title="More options: ground-resolution scale, the scale line, and hiding private marks">
            <Settings2 size={12} /> {pro ? "Pro tools on" : "Pro tools"}
          </button>
        )}
      </div>

      {/* tools */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {tools.map((t) => (
          <button key={t.id} type="button" onClick={() => startTool(t.id)} className={btn}
            style={{ background: tool === t.id ? C.cyan : C.panel2, color: tool === t.id ? "#FFFFFF" : C.text, border: `1px solid ${tool === t.id ? C.cyan : C.line}` }}>
            <t.icon size={13} /> {t.label}
          </button>
        ))}
        {draft && !draft.done && draft.points.length > 0 && (
          <>
            <button type="button" onClick={() => setDraft({ ...draft, points: draft.points.slice(0, -1) })} className={btn}
              style={{ background: C.panel2, color: C.muted }}>
              <Undo2 size={12} /> Undo point
            </button>
            <button type="button" onClick={finishDraft}
              disabled={draft.points.length < (draft.kind === "area" ? 3 : 2)}
              className={`${btn} disabled:opacity-50`} style={{ background: C.ok, color: "#FFFFFF" }}>
              <Check size={12} /> {isPilot ? "Finish and save" : "Finish"}
            </button>
          </>
        )}
        {draft && (
          <button type="button" onClick={() => { setDraft(null); setTool("pan"); }} className={btn} style={{ color: C.muted }}>
            <X size={12} /> {draft.done ? "Clear" : "Cancel"}
          </button>
        )}
        {isPilot && pro && marksHere.some((a) => !a.clientVisible) && (
          <button type="button" onClick={() => setShowHidden(!showHidden)} className={`${btn} ml-auto`} style={{ color: C.muted }}>
            {showHidden ? <EyeOff size={12} /> : <Eye size={12} />} {showHidden ? "Hide private marks" : "Show private marks"}
          </button>
        )}
      </div>
      <div className="font-mono text-[10px]" style={{ color: C.faint }}>{hint}</div>

      <ZoomImage image={image} tool={tool} onPoint={onPoint} onAspect={setAspect}>
        {(z) => (
          <MarkupOverlay marks={visibleMarks} aspect={aspect} numbers={numbers} selectedId={selectedId}
            draft={tool === "scale" ? (scaleLine ? { kind: "scale", points: scaleLine } : null) : draft}
            scaleLine={pro && scale?.method === "known" && tool !== "scale" ? scale.detail?.points : null}
            zoom={z} onSelect={tool === "pan" ? setSelectedId : null} />
        )}
      </ZoomImage>

      {draft && draft.points.length > 0 && (
        <div className="rounded-lg px-3 py-2 font-mono text-xs flex items-center gap-2"
          style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
          {draft.kind === "area" ? <Pentagon size={13} color={MEASURE_COLOR} /> : <Ruler size={13} color={MEASURE_COLOR} />}
          {draftValue || (isValidScale(scale)
            ? (draft.kind === "area" ? "Add at least 3 corners." : "Add at least 2 points.")
            : "No scale on this image yet. The mark can be saved and will show its value once a scale is set.")}
        </div>
      )}

      {saveError && (
        <div className="rounded-lg px-3 py-2 font-body text-xs flex items-start gap-2" style={{ background: "#FFF1EC", color: C.orange }}>
          <AlertCircle size={13} className="shrink-0 mt-0.5" /> {saveError}
        </div>
      )}

      {canMeasure && (isPilot || isValidScale(scale)) && (
        <ScalePanel image={image} aspect={aspect} scale={scale} units={units} pro={pro} canEdit={isPilot}
          flightPhoto={flightPhoto} draftLine={scaleLine}
          onStartLine={() => { setScaleLine(null); setDraft(null); setSelectedId(null); setTool("scale"); }}
          onCancelLine={() => { setScaleLine(null); setTool("pan"); }}
          onSave={(s) => { onSaveScale(image.key, s); setScaleLine(null); setTool("pan"); }}
          onClear={() => onSaveScale(image.key, null)} />
      )}

      {selected && selected.imageKey === image.key && (
        <MarkDetail mark={selected} number={numbers[selected.id]} scale={scale} units={units} role={role} pro={pro}
          commentsMode={commentsMode} commentsNote={commentsNote}
          onChange={updateMark}
          onDelete={() => { onDeleteAnnotation(selected.id); setSelectedId(null); }}
          onComment={onComment}
          onClose={() => setSelectedId(null)} />
      )}

      <MarkList annotations={annotations} images={images} currentKey={image.key} scales={scales} units={units}
        role={role} selectedId={selectedId}
        onOpen={(a) => {
          if (a.imageKey === image.key) { setSelectedId(a.id); return; }
          if (!images.some((i) => i.key === a.imageKey)) return;
          pendingSelect.current = a.id;
          setKey(a.imageKey);
        }} />
    </div>
  );
}

function MarkList({ annotations, images, currentKey, scales, units, role, selectedId, onOpen }) {
  const [filter, setFilter] = useState("open");
  if (!annotations.length) {
    return (
      <div className="font-body text-xs" style={{ color: C.faint }}>
        {role === "pilot"
          ? "No marks yet. Use Pin a note to flag an issue, or Distance and Area to measure."
          : "No notes from your pilot on the imagery yet."}
      </div>
    );
  }
  const byImage = new Map(images.map((i) => [i.key, i]));
  const pins = annotations.filter((a) => a.kind === "pin");
  const measures = annotations.filter((a) => a.kind !== "pin");
  const shownPins = pins.filter((a) => filter === "all" || a.status !== "resolved");
  const numbersByImage = {};
  for (const key of new Set(annotations.map((a) => a.imageKey))) {
    Object.assign(numbersByImage, pinNumbers(annotations.filter((a) => a.imageKey === key)));
  }
  const row = (a) => {
    const img = byImage.get(a.imageKey);
    const value = measurementText(a, scales[a.imageKey], units);
    return (
      <button key={a.id} type="button" onClick={() => onOpen(a)}
        className="btn-modern w-full text-left flex items-start gap-2 rounded-lg px-2.5 py-2"
        style={{ background: a.id === selectedId ? C.panel2 : "transparent" }}>
        <span className="shrink-0 w-5 h-5 mt-0.5 rounded-full flex items-center justify-center font-mono text-[10px] font-bold"
          style={{ background: annotationColor(a), color: "#FFFFFF", opacity: a.status === "resolved" ? 0.55 : 1 }}>
          {a.kind === "pin" ? numbersByImage[a.id] : a.kind === "distance" ? <Ruler size={10} /> : <Pentagon size={10} />}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-body text-xs truncate" style={{ color: C.text }}>
            {a.title || (a.kind === "pin" ? tagInfo(a.tag).label : a.kind === "distance" ? "Distance" : "Area")}
            {value ? ` · ${value}` : ""}
          </span>
          <span className="block font-mono text-[10px] truncate" style={{ color: C.faint }}>
            {a.kind === "pin" ? `${tagInfo(a.tag).label} · ${a.status === "resolved" ? "Resolved" : "Open"} · ` : ""}
            {img ? img.label : "Image no longer on this project"}
            {a.imageKey !== currentKey ? "" : " (showing)"}
            {a.comments.length ? ` · ${a.comments.length} comment${a.comments.length === 1 ? "" : "s"}` : ""}
            {role === "pilot" && !a.clientVisible ? " · Hidden from client" : ""}
          </span>
        </span>
      </button>
    );
  };
  return (
    <div className="rounded-xl p-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      {pins.length > 0 && (
        <>
          <div className="flex items-center justify-between mb-1.5">
            <div className="font-mono text-[9px] uppercase tracking-widest" style={{ color: C.faint }}>
              Notes and issues ({pins.filter((a) => a.status !== "resolved").length} open)
            </div>
            <button type="button" onClick={() => setFilter(filter === "open" ? "all" : "open")}
              className="font-mono text-[10px] flex items-center gap-1" style={{ color: C.cyan }}>
              <ChevronDown size={11} /> {filter === "open" ? "Show resolved too" : "Open only"}
            </button>
          </div>
          <div className="space-y-0.5 mb-2">
            {shownPins.length ? shownPins.map(row) : (
              <div className="font-body text-xs px-2.5 py-1" style={{ color: C.faint }}>Nothing open.</div>
            )}
          </div>
        </>
      )}
      {measures.length > 0 && (
        <>
          <div className="font-mono text-[9px] uppercase tracking-widest mb-1.5" style={{ color: C.faint }}>
            Measurements ({measures.length})
          </div>
          <div className="space-y-0.5">{measures.map(row)}</div>
        </>
      )}
    </div>
  );
}
