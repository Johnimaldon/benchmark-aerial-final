// The report designer: choose the cover and body pictures, add text boxes and GC or
// partner logos, reorder or hide sections, and change the formatting. The preview
// beside it is the PDF itself.
import React, { useMemo, useRef, useState } from "react";
import {
  ArrowUp, ArrowDown, Eye, EyeOff, Trash2, Plus, Type, Image as ImageIcon, Images, Upload, X,
  ChevronDown, ChevronRight, Settings2, RefreshCw, Check, AlertCircle, Palette, Download,
} from "lucide-react";
import { C } from "../lib/theme.js";
import { siteImages } from "../lib/media.js";
import {
  BLOCK_TYPES, ACCENTS, FONTS, TEXT_SCALES, SUBTITLES, MAX_LOGOS, newBlock, defaultLayout, normalizeLayout, blockId,
} from "../lib/reportLayout.js";
import ReportDocument from "./ReportDocument.jsx";

const btn = "btn-modern flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-body text-xs";
const inputCls = "w-full rounded-lg px-2.5 py-1.5 font-body text-xs outline-none";
const inputStyle = { background: C.panel2, color: C.text, border: `1px solid ${C.line}` };

function normMode(mode) {
  return mode === "realEstate" || mode === "oneTime" ? mode : "construction";
}

async function shrinkLogo(file) {
  if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) throw new Error("Use a PNG, JPG, WebP, GIF or SVG file for a logo.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Couldn't read that image."));
      i.src = url;
    });
    const w = img.naturalWidth || 600, h = img.naturalHeight || 200;
    const s = Math.min(1, 600 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    let out = c.toDataURL("image/png");
    if (out.length > 1.4e6) out = c.toDataURL("image/jpeg", 0.9);
    if (out.length > 1.4e6) throw new Error("That logo is too large. Try a smaller file.");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Section({ title, children, defaultOpen = true, right }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1.5 flex-1 text-left">
          {open ? <ChevronDown size={13} color={C.faint} /> : <ChevronRight size={13} color={C.faint} />}
          <span className="font-display text-sm font-semibold" style={{ color: C.text }}>{title}</span>
        </button>
        {right}
      </div>
      {open && <div className="px-3 pb-3 space-y-2.5">{children}</div>}
    </div>
  );
}

// Pick one picture (or none) or several, from thumbnails.
function PicturePicker({ images, value, multiple = false, onChange, allowNone = true }) {
  const chosen = multiple ? new Set(value || []) : new Set(value ? [value] : []);
  if (!images.length) return <div className="font-body text-xs" style={{ color: C.faint }}>No pictures on this project yet.</div>;
  return (
    <div className="grid grid-cols-4 gap-1.5 max-h-56 overflow-y-auto pr-1">
      {allowNone && !multiple && (
        <button type="button" onClick={() => onChange(null)}
          className="rounded-md flex items-center justify-center font-body text-[10px]"
          style={{ aspectRatio: "4/3", background: C.panel2, color: C.muted, border: `2px solid ${!value ? C.cyan : "transparent"}` }}>
          None
        </button>
      )}
      {images.map((img) => {
        const on = chosen.has(img.key);
        return (
          <button key={img.key} type="button" title={img.label}
            onClick={() => {
              if (!multiple) return onChange(img.key);
              const next = on ? (value || []).filter((k) => k !== img.key) : [...(value || []), img.key];
              onChange(next);
            }}
            className="relative rounded-md overflow-hidden" style={{ aspectRatio: "4/3", border: `2px solid ${on ? C.cyan : "transparent"}` }}>
            <img src={img.url} alt={img.label} className="w-full h-full object-cover" />
            {on && (
              <span className="absolute top-1 right-1 rounded-full p-0.5" style={{ background: C.cyan }}>
                <Check size={10} color="#FFFFFF" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function BlockEditor({ block, images, mode, pro, onChange }) {
  switch (block.type) {
    case "text":
      return (
        <div className="space-y-1.5">
          <input value={block.title} onChange={(e) => onChange({ title: e.target.value })} maxLength={200}
            placeholder="Heading (optional)" className={inputCls} style={inputStyle} />
          <textarea value={block.body} onChange={(e) => onChange({ body: e.target.value })} rows={4} maxLength={8000}
            placeholder="Text for the report, like scope, schedule notes or next steps" className={inputCls} style={inputStyle} />
          <div className="flex gap-1">
            {[{ id: "plain", label: "Plain" }, { id: "callout", label: "Highlighted box" }].map((s) => (
              <button key={s.id} type="button" onClick={() => onChange({ style: s.id })}
                className="btn-modern px-2 py-0.5 rounded-md font-body text-[11px]"
                style={{ background: block.style === s.id ? C.cyan : C.panel2, color: block.style === s.id ? "#FFFFFF" : C.muted }}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      );
    case "image":
      return (
        <div className="space-y-1.5">
          <PicturePicker images={images} value={block.image} allowNone={false} onChange={(k) => onChange({ image: k })} />
          <input value={block.caption} onChange={(e) => onChange({ caption: e.target.value })} maxLength={400}
            placeholder="Caption (optional)" className={inputCls} style={inputStyle} />
          <div className="flex gap-1">
            {[{ id: "full", label: "Full width" }, { id: "half", label: "Half width" }].map((s) => (
              <button key={s.id} type="button" onClick={() => onChange({ size: s.id })}
                className="btn-modern px-2 py-0.5 rounded-md font-body text-[11px]"
                style={{ background: block.size === s.id ? C.cyan : C.panel2, color: block.size === s.id ? "#FFFFFF" : C.muted }}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      );
    case "gallery":
      return (
        <div className="space-y-1.5">
          <input value={block.title} onChange={(e) => onChange({ title: e.target.value })} maxLength={200}
            placeholder={mode === "realEstate" ? "Aerial photos" : "Heading, like Site photos"} className={inputCls} style={inputStyle} />
          <div className="flex gap-1">
            {[
              { id: "auto", label: mode === "construction" ? "Latest flight's pictures" : mode === "oneTime" ? "Rest of the capture" : "All listing photos" },
              { id: "chosen", label: "Pictures I choose" },
            ].map((s) => (
              <button key={s.id} type="button" onClick={() => onChange({ source: s.id })}
                className="btn-modern px-2 py-0.5 rounded-md font-body text-[11px]"
                style={{ background: block.source === s.id ? C.cyan : C.panel2, color: block.source === s.id ? "#FFFFFF" : C.muted }}>
                {s.label}
              </button>
            ))}
          </div>
          {block.source === "chosen" && (
            <>
              <div className="font-mono text-[10px]" style={{ color: C.faint }}>
                {block.images.length} chosen. They print in the order you pick them.
              </div>
              <PicturePicker images={images} value={block.images} multiple onChange={(list) => onChange({ images: list })} />
              {pro && block.images.length > 0 && (
                <div className="space-y-1">
                  <div className="font-mono text-[10px]" style={{ color: C.faint }}>Captions</div>
                  {block.images.map((k, i) => (
                    <input key={k} value={block.captions?.[k] || ""} maxLength={300}
                      onChange={(e) => onChange({ captions: { ...(block.captions || {}), [k]: e.target.value } })}
                      placeholder={`Caption for picture ${i + 1}`} className={inputCls} style={inputStyle} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      );
    case "markup":
      return (
        <div className="space-y-1.5">
          <input value={block.title} onChange={(e) => onChange({ title: e.target.value })} maxLength={200}
            placeholder="Notes and issues on the imagery" className={inputCls} style={inputStyle} />
          <label className="flex items-center gap-2 font-body text-xs" style={{ color: C.text }}>
            <input type="checkbox" checked={block.showMap} onChange={(e) => onChange({ showMap: e.target.checked })} />
            Show the pictures with numbered pins
          </label>
          <label className="flex items-center gap-2 font-body text-xs" style={{ color: C.text }}>
            <input type="checkbox" checked={block.includeResolved} onChange={(e) => onChange({ includeResolved: e.target.checked })} />
            Include resolved notes
          </label>
          <div className="font-mono text-[10px]" style={{ color: C.faint }}>Only marks your client can see go in the report.</div>
        </div>
      );
    default:
      return (
        <div className="font-body text-[11px]" style={{ color: C.faint }}>
          Filled in from the project automatically.
        </div>
      );
  }
}

export default function ReportDesigner({ site, layout: savedLayout, onChange, data, annotations, scales, units, onDownload, saveError }) {
  const mode = normMode(site.mode);
  const layout = useMemo(() => normalizeLayout(savedLayout, mode), [savedLayout, mode]);
  const images = useMemo(() => siteImages(site), [site]);
  const [pro, setPro] = useState(false);
  const [openBlock, setOpenBlock] = useState(null);
  const [logoError, setLogoError] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef(null);

  const set = (patch) => onChange({ ...layout, ...patch });
  const setHeader = (patch) => set({ header: { ...layout.header, ...patch } });
  const setStyle = (patch) => set({ style: { ...layout.style, ...patch } });
  const setBlocks = (blocks) => set({ blocks });
  const updateBlock = (id, patch) => setBlocks(layout.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= layout.blocks.length) return;
    const next = [...layout.blocks];
    [next[i], next[j]] = [next[j], next[i]];
    setBlocks(next);
  };
  const add = (type) => {
    const extra = type === "image" ? { image: images[0]?.key || null } : type === "gallery" ? { source: "chosen" } : {};
    const b = newBlock(type, extra);
    setBlocks([...layout.blocks, b]);
    setOpenBlock(b.id);
  };
  // Built-in sections that were removed can be added back.
  const missingBuiltIns = Object.entries(BLOCK_TYPES)
    .filter(([type, info]) => info.modes.includes(mode) && !["text", "image", "gallery"].includes(type))
    .filter(([type]) => !layout.blocks.some((b) => b.type === type));

  const addLogo = async (file) => {
    if (!file) return;
    setLogoError(null);
    if (layout.logos.length >= MAX_LOGOS) return setLogoError(`Up to ${MAX_LOGOS} logos fit in the header.`);
    try {
      const dataUrl = await shrinkLogo(file);
      set({ logos: [...layout.logos, { id: blockId("logo"), dataUrl, name: file.name.replace(/\.[^.]+$/, "").slice(0, 120) }] });
    } catch (err) {
      setLogoError(err.message);
    }
  };

  const blockLabel = (b) => {
    if (b.type === "text") return b.title ? `Text: ${b.title}` : "Text box";
    if (b.type === "image") return "Picture";
    if (b.type === "gallery") return b.title || BLOCK_TYPES.gallery.label;
    if (b.type === "markup" && b.title) return b.title;
    return BLOCK_TYPES[b.type].label;
  };

  return (
    <div className="grid lg:grid-cols-[340px_minmax(0,1fr)] gap-5 items-start">
      <div className="space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto pr-1">
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={onDownload} className={btn} style={{ background: C.cyan, color: "#FFFFFF" }}>
            <Download size={13} /> Download PDF
          </button>
          <button type="button" onClick={() => setPro(!pro)} className={btn}
            style={{ background: pro ? C.text : C.panel2, color: pro ? "#FFFFFF" : C.muted }}>
            <Settings2 size={12} /> {pro ? "More options on" : "More options"}
          </button>
        </div>
        <p className="font-mono text-[10px]" style={{ color: C.faint }}>
          Changes save as you make them, and your client's PDF uses this layout too.
        </p>
        {saveError && (
          <div className="rounded-lg px-3 py-2 font-body text-xs flex items-start gap-2" style={{ background: "#FFF1EC", color: C.orange }}>
            <AlertCircle size={13} className="shrink-0 mt-0.5" /> {saveError}
          </div>
        )}

        <Section title="Header picture">
          <p className="font-body text-xs" style={{ color: C.muted }}>A large picture under the title, on the first page.</p>
          <PicturePicker images={images} value={layout.header.coverImage} onChange={(k) => setHeader({ coverImage: k })} />
        </Section>

        <Section title="Logos" right={<span className="font-mono text-[10px]" style={{ color: C.faint }}>{layout.logos.length} of {MAX_LOGOS}</span>}>
          <p className="font-body text-xs" style={{ color: C.muted }}>
            Add your client's or the GC's logo. Logos show in the header, beside the project name.
          </p>
          <div className="flex flex-wrap gap-2">
            {layout.logos.map((l) => (
              <div key={l.id} className="relative rounded-lg p-1.5 flex items-center justify-center"
                style={{ background: "#FFFFFF", border: `1px solid ${C.line}`, width: 92, height: 52 }}>
                <img src={l.dataUrl} alt={l.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                <button type="button" onClick={() => set({ logos: layout.logos.filter((x) => x.id !== l.id) })}
                  className="absolute -top-1.5 -right-1.5 rounded-full p-0.5" style={{ background: C.orange }} aria-label={`Remove ${l.name || "logo"}`}>
                  <X size={10} color="#FFFFFF" />
                </button>
              </div>
            ))}
            {layout.logos.length < MAX_LOGOS && (
              <button type="button" onClick={() => fileRef.current?.click()}
                className="btn-modern rounded-lg flex flex-col items-center justify-center gap-0.5 font-body text-[10px]"
                style={{ width: 92, height: 52, background: C.panel2, color: C.cyan, border: `1px dashed ${C.cyanDim}` }}>
                <Upload size={13} /> Add logo
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="hidden"
            onChange={(e) => { addLogo(e.target.files?.[0]); e.target.value = ""; }} />
          {logoError && <div className="font-body text-xs" style={{ color: C.orange }}>{logoError}</div>}
        </Section>

        <Section title="Sections">
          <div className="space-y-1">
            {layout.blocks.map((b, i) => {
              const open = openBlock === b.id;
              const removable = ["text", "image", "gallery"].includes(b.type) || pro;
              return (
                <div key={b.id} className="rounded-lg" style={{ background: open ? C.panel2 : "transparent", border: `1px solid ${open ? C.line : "transparent"}` }}>
                  <div className="flex items-center gap-1 px-1.5 py-1">
                    <button type="button" onClick={() => setOpenBlock(open ? null : b.id)} className="flex-1 flex items-center gap-1.5 text-left min-w-0">
                      {open ? <ChevronDown size={12} color={C.faint} /> : <ChevronRight size={12} color={C.faint} />}
                      <span className="font-body text-xs truncate" style={{ color: b.hidden ? C.faint : C.text, textDecoration: b.hidden ? "line-through" : "none" }}>
                        {blockLabel(b)}
                      </span>
                    </button>
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="p-1 disabled:opacity-30" aria-label="Move up"><ArrowUp size={12} color={C.muted} /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === layout.blocks.length - 1} className="p-1 disabled:opacity-30" aria-label="Move down"><ArrowDown size={12} color={C.muted} /></button>
                    <button type="button" onClick={() => updateBlock(b.id, { hidden: !b.hidden })} className="p-1" aria-label={b.hidden ? "Show in report" : "Hide from report"}
                      title={b.hidden ? "Hidden from the report" : "In the report"}>
                      {b.hidden ? <EyeOff size={12} color={C.orange} /> : <Eye size={12} color={C.muted} />}
                    </button>
                    {removable && (
                      <button type="button" onClick={() => setBlocks(layout.blocks.filter((x) => x.id !== b.id))} className="p-1" aria-label="Remove section">
                        <Trash2 size={12} color={C.faint} />
                      </button>
                    )}
                  </div>
                  {open && (
                    <div className="px-2 pb-2">
                      <BlockEditor block={b} images={images} mode={mode} pro={pro} onChange={(patch) => updateBlock(b.id, patch)} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <button type="button" onClick={() => add("text")} className={btn} style={{ background: C.panel2, color: C.cyan }}>
              <Type size={12} /> Text box
            </button>
            <button type="button" onClick={() => add("image")} className={btn} style={{ background: C.panel2, color: C.cyan }} disabled={!images.length}>
              <ImageIcon size={12} /> Picture
            </button>
            <button type="button" onClick={() => add("gallery")} className={btn} style={{ background: C.panel2, color: C.cyan }} disabled={!images.length}>
              <Images size={12} /> Set of pictures
            </button>
          </div>
          {missingBuiltIns.length > 0 && (
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="font-mono text-[10px]" style={{ color: C.faint }}>Add back:</span>
              {missingBuiltIns.map(([type, info]) => (
                <button key={type} type="button" onClick={() => setBlocks([...layout.blocks, newBlock(type)])}
                  className="btn-modern px-2 py-0.5 rounded-md font-body text-[11px]" style={{ background: C.panel2, color: C.muted }}>
                  <Plus size={10} className="inline" /> {info.label}
                </button>
              ))}
            </div>
          )}
        </Section>

        <Section title="Look">
          <div className="font-mono text-[10px] flex items-center gap-1" style={{ color: C.faint }}><Palette size={11} /> Accent color</div>
          <div className="flex flex-wrap gap-1.5">
            {ACCENTS.map((a) => (
              <button key={a.id} type="button" onClick={() => setStyle({ accent: a.id })} title={a.label} aria-label={a.label}
                className="w-7 h-7 rounded-full flex items-center justify-center"
                style={{ background: a.id, outline: layout.style.accent === a.id ? `2px solid ${C.text}` : "none", outlineOffset: 2 }}>
                {layout.style.accent === a.id && <Check size={13} color="#FFFFFF" />}
              </button>
            ))}
            {pro && (
              <input type="color" value={layout.style.accent} onChange={(e) => setStyle({ accent: e.target.value })}
                className="w-7 h-7 rounded-full cursor-pointer" title="Any color" aria-label="Pick any color" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="font-mono text-[10px] space-y-1" style={{ color: C.faint }}>
              <span>Pictures per row</span>
              <select value={layout.style.columns} onChange={(e) => setStyle({ columns: Number(e.target.value) })} className={inputCls} style={inputStyle}>
                <option value={3}>3</option>
                <option value={2}>2 (larger)</option>
              </select>
            </label>
            <label className="font-mono text-[10px] space-y-1" style={{ color: C.faint }}>
              <span>Text size</span>
              <select value={layout.style.textScale} onChange={(e) => setStyle({ textScale: e.target.value })} className={inputCls} style={inputStyle}>
                {TEXT_SCALES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
          </div>
          {pro && (
            <div className="grid grid-cols-2 gap-2">
              <label className="font-mono text-[10px] space-y-1" style={{ color: C.faint }}>
                <span>Font</span>
                <select value={layout.style.font} onChange={(e) => setStyle({ font: e.target.value })} className={inputCls} style={inputStyle}>
                  {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </select>
              </label>
              <label className="font-mono text-[10px] space-y-1" style={{ color: C.faint }}>
                <span>Picture shape</span>
                <select value={layout.style.imageFit} onChange={(e) => setStyle({ imageFit: e.target.value })} className={inputCls} style={inputStyle}>
                  <option value="crop">Even tiles (cropped)</option>
                  <option value="whole">Whole picture</option>
                </select>
              </label>
              <label className="font-mono text-[10px] space-y-1" style={{ color: C.faint }}>
                <span>Page margins</span>
                <select value={layout.style.margins} onChange={(e) => setStyle({ margins: e.target.value })} className={inputCls} style={inputStyle}>
                  <option value="normal">Normal</option>
                  <option value="narrow">Narrow</option>
                </select>
              </label>
            </div>
          )}
        </Section>

        {pro && (
          <Section title="Title and footer">
            <input value={layout.header.title} onChange={(e) => setHeader({ title: e.target.value })} maxLength={200}
              placeholder={`Title (default: ${site.name})`} className={inputCls} style={inputStyle} />
            <input value={layout.header.subtitle} onChange={(e) => setHeader({ subtitle: e.target.value })} maxLength={120}
              placeholder={`Report name (default: ${SUBTITLES[mode].subtitle.toLowerCase()})`} className={inputCls} style={inputStyle} />
            {[
              { k: "banner", label: "Wisconsin Aerial banner at the top" },
              { k: "showPreparedFor", label: "Show \"Prepared for\" client name" },
              { k: "showAddress", label: "Show the address" },
            ].map((o) => (
              <label key={o.k} className="flex items-center gap-2 font-body text-xs" style={{ color: C.text }}>
                <input type="checkbox" checked={layout.header[o.k]} onChange={(e) => setHeader({ [o.k]: e.target.checked })} />
                {o.label}
              </label>
            ))}
            <textarea value={layout.footer.note} onChange={(e) => set({ footer: { note: e.target.value } })} rows={2} maxLength={400}
              placeholder="Footer note, like contact details or a disclaimer" className={inputCls} style={inputStyle} />
            <div className="font-mono text-[10px]" style={{ color: C.faint }}>
              The line saying what the imagery is and isn't (not a survey) always stays at the bottom.
            </div>
          </Section>
        )}

        <div className="pt-1">
          {confirmReset ? (
            <div className="flex items-center gap-2 font-body text-xs" style={{ color: C.text }}>
              Go back to the standard report?
              <button type="button" onClick={() => { onChange(null); setConfirmReset(false); setOpenBlock(null); }} className={btn} style={{ background: C.orange, color: "#FFFFFF" }}>Reset</button>
              <button type="button" onClick={() => setConfirmReset(false)} className={btn} style={{ color: C.muted }}>Keep</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)} className={btn} style={{ color: C.muted }}>
              <RefreshCw size={12} /> Reset to the standard report
            </button>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <ReportDocument site={site} layout={layout} data={data} annotations={annotations} scales={scales} units={units} />
      </div>
    </div>
  );
}
