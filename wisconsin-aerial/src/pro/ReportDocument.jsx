// The PDF report, laid out from the project's report layout (pictures, text boxes,
// logos, formatting). All three project types render through here; with no saved
// layout a project gets its type's default, which matches the standard report.
//
// The app works out the figures and comparison pictures (see `data`) and this file
// only lays them out, so the preview in the report designer is the PDF.
import React, { useState } from "react";
import { C, INK, W, H } from "../lib/theme.js";
import { KIND_LABEL, captureItems, findImage, siteImages } from "../lib/media.js";
import { SUBTITLES, FONTS, TEXT_SCALES, normalizeLayout } from "../lib/reportLayout.js";
import { tagInfo, forClient } from "../lib/annotations.js";
import { describeScale, measurementText } from "../lib/measure.js";
import { MarkupOverlay, pinNumbers } from "./SiteMap.jsx";

function normMode(mode) {
  return mode === "realEstate" || mode === "oneTime" ? mode : "construction";
}

const FOOTERS = {
  construction: "Visual change detection, not a survey-grade measurement",
  oneTime: "Aerial reference only, not a survey",
  realEstate: "Aerial reference only, not a survey or appraisal",
};

// An image with its marks, sized to its own shape.
function MarkedImage({ img, marks, numbers, border }) {
  const [aspect, setAspect] = useState(img.origWidth && img.origHeight ? img.origHeight / img.origWidth : null);
  return (
    <div className="relative" style={{ breakInside: "avoid" }}>
      <img src={img.url} alt={img.label} className="block w-full rounded-lg" style={{ border }}
        onLoad={(e) => setAspect(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)} />
      {aspect && <MarkupOverlay marks={marks} aspect={aspect} numbers={numbers} printMode />}
    </div>
  );
}

export default function ReportDocument({ site, layout: rawLayout, data = {}, annotations, scales = {}, units = "imperial" }) {
  const mode = normMode(site.mode);
  const layout = normalizeLayout(rawLayout, mode);
  const { header, style, logos, footer } = layout;
  const accent = style.accent;
  const font = FONTS.find((f) => f.id === style.font) || FONTS[0];
  const k = (TEXT_SCALES.find((t) => t.id === style.textScale) || TEXT_SCALES[1]).factor;
  const fs = (px) => `${Math.round(px * k * 10) / 10}px`;
  const pad = style.margins === "narrow" ? "24px" : "40px";
  const cols = style.columns === 2 ? 2 : 3;
  const border = `1px solid ${INK.line}`;
  const thumbStyle = style.imageFit === "whole"
    ? { border, width: "100%", height: "auto", background: INK.panel }
    : { border, width: "100%", aspectRatio: `${W}/${H}`, objectFit: "cover" };
  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const sub = SUBTITLES[mode];
  const marks = forClient(annotations ?? site.annotations ?? []);

  const modern = style.font === "modern";
  const display = { fontFamily: font.display, ...(modern ? { letterSpacing: "-0.015em" } : {}) };
  const body = { fontFamily: font.body };
  const mono = { fontFamily: modern ? "'JetBrains Mono', ui-monospace, monospace" : font.body };
  const label = (text) => (
    <div className="uppercase tracking-widest mb-1" style={{ ...mono, fontSize: fs(8.5), color: INK.faint }}>{text}</div>
  );
  const heading = (text) => (
    <div className="font-semibold mb-3 flex items-center gap-2" style={{ ...display, fontSize: fs(14), color: INK.text }}>
      <span style={{ width: 4, height: "1em", background: accent, borderRadius: 2, display: "inline-block" }} />
      {text}
    </div>
  );
  const caption = (text, extra = {}) => (
    <div className="mt-1.5" style={{ ...mono, fontSize: fs(10), color: INK.muted, ...extra }}>{text}</div>
  );
  const statGrid = (items) => (
    <div className="grid gap-3 mb-6" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((s) => (
        <div key={s.label} className="rounded-lg p-3" style={{ background: INK.panel, border }}>
          {label(s.label)}
          <div className="font-semibold" style={{ ...display, fontSize: fs(16), color: s.accent ? C.orange : INK.text }}>{s.value}</div>
        </div>
      ))}
    </div>
  );
  const grid = (items, render) => (
    <div className="grid gap-3 mb-8" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map(render)}
    </div>
  );
  const empty = (text) => (
    <div className="rounded-lg p-6 mb-8 text-center" style={{ ...mono, fontSize: fs(12), background: INK.panel, color: INK.faint, border }}>{text}</div>
  );

  const { weekA, weekB, weeks = [], week } = data;
  const allImages = siteImages(site);

  const autoGallery = () => {
    if (mode === "realEstate") return allImages;
    if (mode === "oneTime") return week ? captureItems(week).images.slice(1).map((i) => ({ ...i, label: KIND_LABEL[i.kind] })) : [];
    const last = weeks[weeks.length - 1];
    return last ? captureItems(last).images.map((i) => ({ ...i, label: `${KIND_LABEL[i.kind]} · ${last.date}` })) : [];
  };

  const renderBlock = (b) => {
    if (b.hidden) return null;
    switch (b.type) {
      case "stats": {
        if (mode === "construction" && weekB) {
          return statGrid([
            { label: "Total flights", value: weeks.length },
            { label: "Tracking since", value: weeks[0]?.date ?? "—" },
            data.hasComparison
              ? { label: "Comparing", value: `W${weekA.n} → W${weekB.n}` }
              : { label: "Latest capture", value: `W${weekB.n} · ${weekB.date}` },
            data.hasComparison
              ? { label: "Area changed", value: data.pct !== null && data.pct !== undefined ? `${data.pct.toFixed(1)}%` : "Not measured", accent: data.pct != null }
              : { label: "Status", value: "Baseline flight" },
          ]);
        }
        if (mode === "oneTime" && week) {
          const { counts } = captureItems(week);
          return statGrid([
            { label: "Captured", value: week.date },
            { label: "Photos", value: counts.photo || "—" },
            { label: "Orthomosaic", value: counts.ortho ? "Included" : "—" },
            { label: "Site type", value: site.type || "—" },
          ]);
        }
        return null;
      }
      case "summary": {
        if (mode === "construction" && weekB) {
          return (
            <div className="rounded-lg p-4 mb-8" style={{ background: INK.panel, border, breakInside: "avoid" }}>
              {label(`Site activity summary — W${weekB.n} (${weekB.date})`)}
              <p className="leading-relaxed" style={{ ...body, fontSize: fs(12), color: INK.text }}>{data.summaryText}</p>
            </div>
          );
        }
        if (mode === "oneTime" && week?.note) {
          return (
            <div className="rounded-lg p-4 mb-8" style={{ background: INK.panel, border, breakInside: "avoid" }}>
              {label("Notes from your pilot")}
              <p className="leading-relaxed whitespace-pre-line" style={{ ...body, fontSize: fs(12), color: INK.text }}>{week.note}</p>
            </div>
          );
        }
        return null;
      }
      case "comparison": {
        if (mode !== "construction" || !weekB) return null;
        if (data.hasComparison && data.imgA) {
          return (
            <div>
              {heading(`Capture comparison — W${weekA.n} (${weekA.date}) to W${weekB.n} (${weekB.date})`)}
              <div className="grid grid-cols-2 gap-4 mb-6" style={{ breakInside: "avoid" }}>
                <div>
                  <img src={data.imgA} className="w-full rounded-lg" style={{ border }} />
                  {caption(`Before · W${weekA.n} · ${weekA.date}`)}
                </div>
                <div>
                  <img src={data.imgB} className="w-full rounded-lg" style={{ border }} />
                  {caption(`After · W${weekB.n} · ${weekB.date}`)}
                </div>
              </div>
              {data.merged ? (
                <div style={{ breakInside: "avoid" }}>
                  {heading("Change highlight")}
                  <img src={data.merged} className="w-full rounded-lg mb-1.5" style={{ border }} />
                  {caption(`The later photo was lined up with the earlier one on ${data.cmp?.inlierCount} matching features. Orange marks ground that looks different: ${data.pct?.toFixed(1)}% of the area both photos cover. Shadows, vehicles and lighting can also show as change.`, { marginBottom: 32 })}
                </div>
              ) : (
                caption("These two photos couldn't be lined up with each other, so this report shows them side by side without a change figure.", { marginBottom: 32 })
              )}
            </div>
          );
        }
        return (
          <div style={{ breakInside: "avoid" }}>
            {heading(`Latest capture — W${weekB.n} (${weekB.date})`)}
            {data.imgB && <img src={data.imgB} className="w-full rounded-lg mb-1.5" style={{ border }} />}
            {caption(data.hasComparison
              ? "None of the photos in these two flights were taken from the same spot, so there's no side-by-side comparison for this selection."
              : "This is the only capture on record for the selection above, so there's no prior flight to compare it against yet. Once a second flight is logged, this report will include a comparison.", { marginBottom: 32 })}
          </div>
        );
      }
      case "hero": {
        if (mode !== "oneTime" || !week) return null;
        const hero = captureItems(week).images[0];
        if (!hero) return empty("No imagery in this capture yet.");
        return (
          <div className="mb-8" style={{ breakInside: "avoid" }}>
            {heading(hero.kind === "ortho" ? "Orthomosaic" : "Site overview")}
            <img src={hero.url} className="w-full rounded-lg mb-1.5" style={{ border }} />
            {caption(hero.kind === "ortho"
              ? "Top-down map of the site stitched from this flight's photos in mapping software."
              : `${KIND_LABEL[hero.kind]} from the ${week.date} flight.`)}
          </div>
        );
      }
      case "flights": {
        const caps = data.captures || [];
        if (mode !== "construction" || !caps.length) return null;
        return (
          <div>
            {heading(`All flight captures (${caps.length})`)}
            {grid(caps, (c) => (
              <div key={c.n} style={{ breakInside: "avoid" }}>
                <img src={c.url} className="rounded-lg" style={thumbStyle} />
                <div className="mt-1.5" style={{ ...mono, fontSize: fs(9.5), color: INK.text }}>W{c.n} · {c.date}</div>
                <div className="mt-0.5" style={{ ...mono, fontSize: fs(8.5), color: INK.muted }}>
                  {c.trades.length ? c.trades.join(", ") : "No trades logged"}
                </div>
                {c.note && <div className="mt-1 leading-snug" style={{ ...body, fontSize: fs(8.5), color: INK.muted }}>{c.note}</div>}
              </div>
            ))}
          </div>
        );
      }
      case "gallery": {
        const items = b.source === "chosen"
          ? b.images.map((key) => findImage(site, key)).filter(Boolean)
          : autoGallery();
        const title = b.title || (mode === "realEstate" ? "Aerial photos" : "Pictures");
        if (!items.length) {
          if (mode === "realEstate") return <div>{heading(title)}{empty("No aerial photos uploaded yet.")}</div>;
          return null;
        }
        return (
          <div>
            {heading(b.source === "auto" && mode === "oneTime" ? `${title} (${items.length})` : title)}
            {grid(items, (img) => (
              <div key={img.key} style={{ breakInside: "avoid" }}>
                <img src={img.url} className="rounded-lg" style={thumbStyle} />
                {(b.captions?.[img.key] || (b.source === "auto" && mode === "oneTime" && img.kind !== "photo")) && (
                  <div className="mt-1" style={{ ...body, fontSize: fs(9), color: INK.muted }}>
                    {b.captions?.[img.key] || KIND_LABEL[img.kind]}
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      }
      case "listing": {
        if (mode !== "realEstate") return null;
        return (
          <div>
            {heading("Listing description")}
            <p className="leading-relaxed mb-2" style={{ ...body, fontSize: fs(14), color: INK.text }}>
              {site.listing?.description || "No description drafted yet."}
            </p>
            <p className="mb-8" style={{ ...mono, fontSize: fs(9.5), color: INK.faint }}>
              Draft only — verify all lot, access, and proximity details before publishing to MLS.
            </p>
          </div>
        );
      }
      case "markup": {
        const pins = marks.filter((a) => a.kind === "pin" && (b.includeResolved || a.status !== "resolved"));
        if (!pins.length) return null;
        const keys = [...new Set(pins.map((a) => a.imageKey))];
        return (
          <div>
            {heading(b.title || "Notes and issues on the imagery")}
            {keys.map((key) => {
              const img = findImage(site, key);
              const here = pins.filter((a) => a.imageKey === key);
              const numbers = pinNumbers(marks.filter((a) => a.imageKey === key));
              return (
                <div key={key} className="mb-8">
                  {img && b.showMap && (
                    <div className="mb-3">
                      <MarkedImage img={img} marks={here} numbers={numbers} border={border} />
                      {caption(img.label)}
                    </div>
                  )}
                  <div className="space-y-2">
                    {here.sort((x, y) => (numbers[x.id] || 0) - (numbers[y.id] || 0)).map((a) => {
                      const t = tagInfo(a.tag);
                      return (
                        <div key={a.id} className="flex items-start gap-2.5 rounded-lg p-2.5" style={{ border, breakInside: "avoid" }}>
                          <span className="shrink-0 rounded-full flex items-center justify-center font-bold"
                            style={{ width: 20, height: 20, background: t.color, color: "#FFFFFF", fontSize: fs(10), opacity: a.status === "resolved" ? 0.6 : 1 }}>
                            {numbers[a.id]}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold" style={{ ...display, fontSize: fs(12), color: INK.text }}>
                              {a.title || t.label}
                              <span className="font-normal ml-2" style={{ ...mono, fontSize: fs(9), color: a.status === "resolved" ? C.ok : t.color }}>
                                {t.label} · {a.status === "resolved" ? "Resolved" : "Open"}
                              </span>
                            </div>
                            {a.note && <div className="mt-0.5 whitespace-pre-line" style={{ ...body, fontSize: fs(11), color: INK.muted }}>{a.note}</div>}
                            {a.comments.length > 0 && (
                              <div className="mt-1" style={{ ...mono, fontSize: fs(9), color: INK.faint }}>
                                {a.comments.length} comment{a.comments.length === 1 ? "" : "s"} in the client portal
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        );
      }
      case "measurements": {
        const ms = marks.filter((a) => a.kind !== "pin");
        if (!ms.length) return null;
        const keys = [...new Set(ms.map((a) => a.imageKey))];
        return (
          <div className="mb-8" style={{ breakInside: "avoid" }}>
            {heading("Measurements")}
            <table className="w-full" style={{ borderCollapse: "collapse", ...body, fontSize: fs(11) }}>
              <thead>
                <tr style={{ color: INK.faint, ...mono, fontSize: fs(8.5) }} className="uppercase tracking-widest text-left">
                  <th className="py-1.5 pr-2 font-normal">What</th>
                  <th className="py-1.5 pr-2 font-normal">Measured</th>
                  <th className="py-1.5 font-normal">On</th>
                </tr>
              </thead>
              <tbody>
                {ms.map((a) => {
                  const img = findImage(site, a.imageKey);
                  return (
                    <tr key={a.id} style={{ borderTop: border, color: INK.text }}>
                      <td className="py-1.5 pr-2">{a.title || (a.kind === "distance" ? "Distance" : "Area")}</td>
                      <td className="py-1.5 pr-2">{measurementText(a, scales[a.imageKey], units) || "No scale set"}</td>
                      <td className="py-1.5" style={{ color: INK.muted }}>{img?.label || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-2 space-y-0.5" style={{ ...mono, fontSize: fs(9), color: INK.muted }}>
              {keys.map((key) => (
                <div key={key}>{findImage(site, key)?.label || "Image"}: {describeScale(scales[key], units)}</div>
              ))}
              <div>Measured on flat images; for planning, not a survey.</div>
            </div>
          </div>
        );
      }
      case "text": {
        if (!b.title && !b.body) return null;
        const callout = b.style === "callout";
        return (
          <div className={`mb-8 ${callout ? "rounded-lg p-4" : ""}`}
            style={{ breakInside: "avoid", ...(callout ? { background: INK.panel, borderLeft: `4px solid ${accent}` } : {}) }}>
            {b.title && (callout
              ? <div className="font-semibold mb-1.5" style={{ ...display, fontSize: fs(13), color: INK.text }}>{b.title}</div>
              : heading(b.title))}
            {b.body && <p className="leading-relaxed whitespace-pre-line" style={{ ...body, fontSize: fs(12), color: INK.text }}>{b.body}</p>}
          </div>
        );
      }
      case "image": {
        const img = findImage(site, b.image);
        if (!img) return null;
        return (
          <div className="mb-8" style={{ breakInside: "avoid", width: b.size === "half" ? "50%" : "100%" }}>
            <img src={img.url} className="w-full rounded-lg" style={{ border }} />
            {caption(b.caption || img.label)}
          </div>
        );
      }
      default:
        return null;
    }
  };

  const cover = findImage(site, header.coverImage);
  const listingDate = mode === "realEstate" && site.listing?.capturedDate ? ` · Aerial capture ${site.listing.capturedDate}` : "";
  const dateLine = mode === "oneTime" && week
    ? `Aerial capture ${week.date} · Report prepared ${today}`
    : `Report generated ${today}${listingDate}`;

  return (
    <div id="printable-report" className="rounded-xl overflow-hidden" style={{ background: "#FFFFFF", ...body }}>
      {header.banner && (
        <img src={data.bannerUrl} alt="Wisconsin Aerial Imagery" className="block w-full"
          style={{ height: "auto", maxHeight: "none", objectFit: "cover" }} />
      )}
      <div style={{ padding: pad }}>
        <div className="flex items-center justify-between mb-8 gap-4">
          <div className="tracking-widest" style={{ ...mono, fontSize: fs(10), color: INK.muted }}>WISCONSIN-AERIAL.COM</div>
          <div className="text-right">
            <div className="tracking-widest" style={{ ...mono, fontSize: fs(9), color: INK.faint }}>{(header.subtitle || sub.subtitle).toUpperCase()}</div>
            {sub.tagline && <div className="tracking-widest mt-0.5" style={{ ...mono, fontSize: fs(8), color: accent }}>{sub.tagline}</div>}
          </div>
        </div>

        <div className="pb-6 mb-6 flex items-end justify-between gap-6 flex-wrap" style={{ borderBottom: `2px solid ${accent}` }}>
          <div className="min-w-0 flex-1">
            {header.showPreparedFor && site.client && (
              <div className="uppercase tracking-widest mb-2" style={{ ...mono, fontSize: fs(10), color: INK.faint }}>Prepared for {site.client}</div>
            )}
            <h1 className="font-semibold mb-1" style={{ ...display, fontSize: fs(24), color: INK.text, lineHeight: 1.2 }}>{header.title || site.name}</h1>
            {header.showAddress && site.address && <div style={{ ...mono, fontSize: fs(12), color: INK.muted }}>{site.address}</div>}
            <div className="mt-2" style={{ ...mono, fontSize: fs(10), color: INK.faint }}>{dateLine}</div>
          </div>
          {logos.length > 0 && (
            <div className="flex items-center gap-4 flex-wrap justify-end">
              {logos.map((l) => (
                <img key={l.id} src={l.dataUrl} alt={l.name || "Logo"} style={{ maxHeight: 48, maxWidth: 140, objectFit: "contain" }} />
              ))}
            </div>
          )}
        </div>

        {cover && (
          <div className="mb-8" style={{ breakInside: "avoid" }}>
            <img src={cover.url} alt={cover.label} className="w-full rounded-lg" style={{ border }} />
          </div>
        )}

        {layout.blocks.map((b) => <React.Fragment key={b.id}>{renderBlock(b)}</React.Fragment>)}

        {footer.note && (
          <p className="mb-5 whitespace-pre-line" style={{ ...body, fontSize: fs(11), color: INK.muted }}>{footer.note}</p>
        )}
        <div className="pt-5 flex items-center justify-between flex-wrap gap-2" style={{ borderTop: border }}>
          <span style={{ ...mono, fontSize: fs(9.5), color: INK.faint }}>
            Flown &amp; processed by Wisconsin Aerial · imagery captured via DJI Air 3S
          </span>
          <span style={{ ...mono, fontSize: fs(9.5), color: INK.faint }}>{FOOTERS[mode]}</span>
        </div>
      </div>
    </div>
  );
}
