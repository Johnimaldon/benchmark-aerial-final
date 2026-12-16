// Self-checks for measuring, markup and report layouts. Run: node scripts/test-pro-tools.mjs
import assert from "node:assert/strict";
import {
  groundWidthFromHeight, orthoWidthFromHeight, groundWidthFromGsd, groundWidthFromKnown, makeScale,
  pathLengthM, areaM2, formatLength, formatArea, toMeters, describeScale, isStraightDown, M_PER_FT,
} from "../src/lib/measure.js";
import { cleanAnnotations, remapKey, remapAnnotations, cleanScales, forClient } from "../src/lib/annotations.js";
import { defaultLayout, normalizeLayout, remapLayout, newBlock } from "../src/lib/reportLayout.js";
import { siteImages, imageKey, defaultMapImage } from "../src/lib/media.js";
import { readProjectFile, asCopy, PROJECT_FILE_FORMAT } from "../src/lib/projectFile.js";
import { measurementText } from "../src/lib/measure.js";

let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`ok ${n} - ${name}`); };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

check("flight height: 100 m straight down with a 24 mm-equivalent lens on a 4:3 frame covers ~144 m", () => {
  // 4:3 frame on a 43.27 mm diagonal is 34.61 mm wide; 100 m * 34.61 / 24 = 144.2 m.
  near(groundWidthFromHeight({ heightM: 100, f35: 24, imgW: 4000, imgH: 3000 }), 144.2, 0.2);
});

check("flight height scale doesn't depend on the stored size of the photo", () => {
  const a = groundWidthFromHeight({ heightM: 60, f35: 24, imgW: 8192, imgH: 6144 });
  const b = groundWidthFromHeight({ heightM: 60, f35: 24, imgW: 2048, imgH: 1536 });
  near(a, b, 1e-9);
});

check("ortho from height: ground per photo pixel times export width", () => {
  const photo = groundWidthFromHeight({ heightM: 60, f35: 24, imgW: 8192, imgH: 6144 });
  near(orthoWidthFromHeight({ heightM: 60, f35: 24, photoW: 8192, photoH: 6144, exportW: 16384 }), photo * 2, 1e-9);
});

check("GSD: 2 cm per pixel on a 10,000 px export is 200 m across", () => {
  near(groundWidthFromGsd({ gsdM: 0.02, exportW: 10000 }), 200, 1e-9);
});

check("known length sets the scale; measuring the same line gives the length back", () => {
  const aspect = 0.75;
  const pts = [[0.1, 0.2], [0.4, 0.6]];
  const gw = groundWidthFromKnown({ points: pts, lengthM: 12.192, aspect });
  const scale = makeScale("known", gw, aspect, { lengthM: 12.192 });
  near(pathLengthM(pts, scale), 12.192, 1e-9);
});

check("area of a rectangle covering a quarter of a 100 m x 75 m image", () => {
  const scale = makeScale("gsd", 100, 0.75);
  const pts = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]];
  near(areaM2(pts, scale), 50 * 37.5, 1e-6);
  near(pathLengthM(pts, scale, true), 2 * (50 + 37.5), 1e-9);
});

check("no scale means no number", () => {
  assert.equal(pathLengthM([[0, 0], [1, 1]], null), null);
  assert.equal(areaM2([[0, 0], [1, 0], [1, 1]], { method: "known", groundWidthM: 0, aspect: 1 }), null);
  assert.match(describeScale(null), /No scale set/);
});

check("formatting in feet, square feet and acres", () => {
  assert.equal(formatLength(100 * M_PER_FT), "100 ft");
  assert.equal(formatLength(3, "metric"), "3 m");
  assert.equal(formatArea(1000 * M_PER_FT * M_PER_FT), "1,000 sq ft");
  assert.match(formatArea(43560 * M_PER_FT * M_PER_FT), /43,560 sq ft \(1 acre\)/);
  near(toMeters("40", "ft"), 12.192, 1e-9);
  assert.equal(toMeters("-2", "ft"), null);
});

check("straight-down test allows 5 degrees", () => {
  assert.ok(isStraightDown(-90));
  assert.ok(isStraightDown(-86));
  assert.ok(!isStraightDown(-80));
  assert.ok(!isStraightDown(undefined));
});

check("annotations from a file are cleaned", () => {
  const out = cleanAnnotations([
    { kind: "pin", imageKey: "f1|p1", points: [[0.5, 1.4]], title: "Silt fence down", tag: "issue",
      comments: [{ body: "  On it  ", role: "client", name: "Pat" }, { body: "" }] },
    { kind: "area", imageKey: "f1|p1", points: [[0, 0], [1, 1]] },
    { kind: "rocket", imageKey: "f1|p1", points: [[0, 0]] },
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].points, [[0.5, 1]]);
  assert.equal(out[0].comments.length, 1);
  assert.equal(out[0].comments[0].body, "On it");
  assert.equal(out[0].comments[0].role, "client");
  assert.equal(out[0].status, "open");
});

check("hidden markup stays off the client's view", () => {
  const list = cleanAnnotations([
    { kind: "pin", imageKey: "a|b", points: [[0.1, 0.1]], clientVisible: false },
    { kind: "pin", imageKey: "a|b", points: [[0.2, 0.2]] },
  ]);
  assert.equal(forClient(list).length, 1);
});

check("copying a project points markup, scales and report pictures at the new flight ids", () => {
  const map = new Map([["old-f1", "new-f1"]]);
  assert.equal(remapKey("old-f1|p3", map), "new-f1|p3");
  assert.equal(remapKey("listing|p3", map), "listing|p3");
  assert.equal(remapAnnotations([{ imageKey: "old-f1|x" }], map)[0].imageKey, "new-f1|x");
  const layout = remapLayout({ header: { coverImage: "old-f1|o1" }, blocks: [{ type: "gallery", images: ["old-f1|p1"], captions: { "old-f1|p1": "Hi" } }] },
    (k) => remapKey(k, map));
  assert.equal(layout.header.coverImage, "new-f1|o1");
  assert.deepEqual(layout.blocks[0].images, ["new-f1|p1"]);
  assert.equal(layout.blocks[0].captions["new-f1|p1"], "Hi");
});

check("scales from a file keep numbers only", () => {
  const s = cleanScales({ "f|p": { method: "known", groundWidthM: 80, aspect: 0.75, detail: { lengthM: 12, evil: { x: 1 } } }, "f|q": { method: "x", groundWidthM: 1, aspect: 1 } });
  assert.deepEqual(Object.keys(s), ["f|p"]);
  assert.equal(s["f|p"].detail.lengthM, 12);
  assert.equal(s["f|p"].detail.evil, undefined);
});

check("default layouts match each project type's standard report", () => {
  assert.deepEqual(defaultLayout("construction").blocks.map((b) => b.type), ["stats", "summary", "comparison", "flights", "markup", "measurements"]);
  assert.deepEqual(defaultLayout("oneTime").blocks.map((b) => b.type), ["stats", "summary", "hero", "gallery", "markup", "measurements"]);
  assert.deepEqual(defaultLayout("realEstate").blocks.map((b) => b.type), ["gallery", "listing"]);
});

check("a layout read back is cleaned: bad logos, foreign blocks and duplicate ids", () => {
  const t = newBlock("text", { title: "Look ahead", body: "Crane arrives Monday." });
  const out = normalizeLayout({
    logos: [{ dataUrl: "https://example.com/x.png" }, { dataUrl: "data:image/png;base64,AAAA", name: "GC" }],
    style: { accent: "red", columns: 2, font: "comic" },
    blocks: [t, { ...t }, { type: "comparison" }, { type: "listing" }],
  }, "oneTime");
  assert.equal(out.logos.length, 1);
  assert.equal(out.style.accent, "#1C64D6");
  assert.equal(out.style.columns, 2);
  assert.equal(out.style.font, "modern");
  assert.deepEqual(out.blocks.map((b) => b.type), ["text", "text"]);
  assert.notEqual(out.blocks[0].id, out.blocks[1].id);
  assert.equal(normalizeLayout(null, "construction").blocks.length, 6);
});

check("site images: newest capture first, ortho before photos, stable keys", () => {
  const site = {
    mode: "construction",
    _weeks: [
      { id: "f1", n: 1, date: "Nov 20", photos: [{ id: "p1", dataUrl: "data:image/jpeg;base64,A" }], media: [] },
      { id: "f2", n: 2, date: "Dec 4", photos: [{ id: "p2", dataUrl: "data:image/jpeg;base64,B" }],
        media: [{ id: "o2", type: "ortho", url: "data:image/jpeg;base64,C", width: 9000, height: 7000 }] },
    ],
  };
  const imgs = siteImages(site);
  assert.deepEqual(imgs.map((i) => i.key), ["f2|o2", "f2|p2", "f1|p1"]);
  assert.equal(imgs[0].origWidth, 9000);
  assert.equal(imageKey(site._weeks[0], "p1"), "f1|p1");
  assert.equal(defaultMapImage(imgs).key, "f2|o2");
});

check("project files keep markup, scales and the report, cleaned", () => {
  const site = readProjectFile({
    format: PROJECT_FILE_FORMAT, version: 1,
    site: {
      id: "s1", name: "Site", mode: "oneTime", _weeks: [{ id: "f1", n: 1, photos: [], media: [] }],
      annotations: [{ id: "a1", imageKey: "f1|p1", kind: "pin", points: [[0.5, 0.5]], tag: "issue" }, { kind: "bogus" }],
      scales: { "f1|p1": { method: "known", groundWidthM: 50, aspect: 0.75, detail: { lengthM: 10 } }, bad: { method: "x" } },
      report: { logos: [{ dataUrl: "javascript:alert(1)" }], blocks: [{ type: "text", body: "Hi" }] },
    },
  });
  assert.equal(site.annotations.length, 1);
  assert.deepEqual(Object.keys(site.scales), ["f1|p1"]);
  assert.equal(site.report.logos.length, 0);
  assert.equal(site.report.blocks[0].body, "Hi");
});

check("a project imported as a copy moves its markup, scales and report pictures to the new flight ids", () => {
  const site = {
    id: "s1", name: "Site", _weeks: [{ id: "f1", n: 1, photos: [] }, { n: 2, photos: [] }],
    annotations: [{ id: "a1", imageKey: "f1|p1", kind: "pin", points: [[0.1, 0.1]], comments: [{ id: "c1", body: "x" }] },
      { id: "a2", imageKey: "n2|o1", kind: "pin", points: [[0.2, 0.2]], comments: [] }],
    scales: { "f1|p1": { method: "known", groundWidthM: 10, aspect: 1 } },
    report: { header: { coverImage: "n2|o1" }, blocks: [{ type: "image", image: "f1|p1" }] },
  };
  const copy = asCopy(site, "s1-2", "ABC123");
  const [f1, f2] = copy._weeks.map((w) => w.id);
  assert.equal(copy.annotations[0].imageKey, `${f1}|p1`);
  assert.equal(copy.annotations[1].imageKey, `${f2}|o1`);
  assert.notEqual(copy.annotations[0].id, "a1");
  assert.notEqual(copy.annotations[0].comments[0].id, "c1");
  assert.deepEqual(Object.keys(copy.scales), [`${f1}|p1`]);
  assert.equal(copy.report.header.coverImage, `${f2}|o1`);
  assert.equal(copy.report.blocks[0].image, `${f1}|p1`);
});

check("measurement text for distance and area marks", () => {
  const scale = makeScale("known", 100, 1, {});
  assert.equal(measurementText({ kind: "distance", points: [[0, 0], [0.5, 0]] }, scale, "metric"), "50 m");
  assert.equal(measurementText({ kind: "area", points: [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]] }, scale, "metric"), "100 m², 40 m around");
  assert.equal(measurementText({ kind: "distance", points: [[0, 0], [1, 0]] }, null), null);
});

console.log(`\n${n} checks passed`);
