// Self-checks for project files. Run: node scripts/test-project-file.mjs
import { readProjectFile, asCopy, buildProjectFile, projectFileName } from "../src/lib/projectFile.js";
const ok = (c, m) => { if (!c) { console.log("FAIL", m); process.exitCode = 1; } else console.log("PASS", m); };
const site = { id: "oak-st", name: "Oak St", icon: () => null, accessCode: "ABC123", listing: null,
  _weeks: [ { id: "f1", n: 1, dataUrl: "data:image/jpeg;base64,AAA", photos: [{ id: "p1", dataUrl: "data:image/jpeg;base64,AAA", path: "oak/x.jpg" }], media: [] },
            { id: "f2", n: 2, dataUrl: "data:image/jpeg;base64,BBB", photos: [{ id: "p2", dataUrl: "data:image/jpeg;base64,BBB", compare: { flightId: "f1" } }], media: [{ id: "m", url: "data:video/mp4;base64,CC", type: "video" }] } ] };
const file = await buildProjectFile(site);
ok(file.format === "wisconsin-aerial-project" && !("icon" in file.site), "builds a file without the icon component");
ok(!("path" in file.site._weeks[0].photos[0]), "drops storage paths");
const back = readProjectFile(JSON.parse(JSON.stringify(file)));
ok(back._weeks.length === 2 && back._weeks[1].media.length === 1, "round-trips flights and media");
const evil = JSON.parse(JSON.stringify(file)); evil.site._weeks[0].photos[0].dataUrl = "https://evil.example/x.jpg";
ok(readProjectFile(evil)._weeks[0].photos.length === 0, "refuses images that point at web addresses");
let threw = false; try { readProjectFile({ format: "x" }); } catch { threw = true; } ok(threw, "rejects other files");
const copy = asCopy(back, "oak-st-2", "ZZZ999");
ok(copy._weeks[0].id !== "f1" && copy._weeks[1].photos[0].compare.flightId === copy._weeks[0].id, "copy renames flights and keeps comparisons linked");
ok(/^oak-st-\d{4}-\d\d-\d\d\.waproject\.json$/.test(projectFileName(site)), "file name " + projectFileName(site));
