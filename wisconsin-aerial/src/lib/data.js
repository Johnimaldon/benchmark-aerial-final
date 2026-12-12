import { supabase } from "./supabaseClient";
import { photoListIsComplete } from "./capture";

/* ------------------------------------------------------------------ */
/*  Photo / attachment storage                                         */
/* ------------------------------------------------------------------ */
// Images and videos go to the private `site-media` bucket (see
// supabase/migrations/0002_media_storage.sql), under a folder per project. Rows
// keep only each file's `path`; when projects are loaded, paths are turned into
// short-lived signed URLs and put back into the same `dataUrl` / `url` fields the
// rest of the app already reads, so components don't need to know the difference.

const BUCKET = "site-media";
const SIGNED_URL_SECONDS = 6 * 60 * 60;
const uploaded = new Map(); // object key (no extension) -> stored path, this session

function isDataUrl(u) {
  return typeof u === "string" && u.startsWith("data:");
}

function safeName(id) {
  return String(id).replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 120);
}

function extFor(type) {
  if (type === "image/jpeg") return "jpg";
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  if (type === "video/mp4") return "mp4";
  if (type === "video/quicktime") return "mov";
  if (type === "video/webm") return "webm";
  return "bin";
}

// Photos saved before web-size copies existed can be full 48 MP frames; shrink
// those on the way up so storage and loading stay reasonable.
async function shrinkImage(blob, maxEdge) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  if (s === 1 && blob.size < 3e6) { bmp.close?.(); return blob; }
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return await new Promise((res) => c.toBlob((b) => res(b || blob), "image/jpeg", 0.85));
}

async function uploadDataUrl(key, dataUrl, maxEdge) {
  if (uploaded.has(key)) return uploaded.get(key);
  let blob = await (await fetch(dataUrl)).blob();
  if (maxEdge && blob.type.startsWith("image/") && blob.size > 1.5e6) blob = await shrinkImage(blob, maxEdge);
  const path = `${key}.${extFor(blob.type)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: true });
  if (error) throw new Error(`Couldn't upload a file to cloud storage: ${error.message}`);
  uploaded.set(key, path);
  return path;
}

// Uploads any item whose urlKey field is still a data: URL and returns the items
// as they should be saved: with `path`, without the data: URL or a signed URL.
async function storeItems(siteId, folder, items, urlKey, maxEdge) {
  const list = items || [];
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      const it = list[i];
      const { [urlKey]: url, ...rest } = it;
      if (isDataUrl(url)) {
        out[i] = { ...rest, path: await uploadDataUrl(`${safeName(siteId)}/${folder}/${safeName(it.id || i)}`, url, maxEdge) };
      } else if (it.path) {
        out[i] = rest;
      } else {
        out[i] = it;
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

// Small preview kept in the flight row for project cards.
async function makeThumb(dataUrl, maxEdge = 480) {
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const bmp = await createImageBitmap(blob);
    const s = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    return c.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  }
}

// Turns stored paths back into viewable (signed) URLs, in place.
async function resolveMedia(rawSites) {
  const refs = [];
  for (const site of rawSites) {
    for (const w of site._weeks || []) {
      for (const p of w.photos || []) if (p.path) refs.push([p, "dataUrl"]);
      for (const m of w.media || []) if (m.path) refs.push([m, "url"]);
    }
    for (const p of site.listing?.photos || []) if (p.path) refs.push([p, "dataUrl"]);
  }
  const paths = [...new Set(refs.map(([o]) => o.path))];
  const signed = new Map();
  for (let i = 0; i < paths.length; i += 100) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths.slice(i, i + 100), SIGNED_URL_SECONDS);
    if (error) { console.warn("Couldn't load stored photos:", error.message); break; }
    for (const d of data || []) if (d.signedUrl && !d.error) signed.set(d.path, d.signedUrl);
  }
  for (const [o, key] of refs) {
    const url = signed.get(o.path);
    if (url) o[key] = url;
  }
  for (const site of rawSites) {
    for (const w of site._weeks || []) {
      if (!w.dataUrl) w.dataUrl = (w.photos || []).find((p) => p.dataUrl)?.dataUrl;
    }
  }
  return rawSites;
}


// Maps a `flights` row (Supabase) back to the "week entry" shape the rest of
// the app already works with (see makeNewProject / ReceivingEngine.finish in App.jsx).
function mapFlightRowToWeek(row) {
  return {
    id: row.id,
    n: row.n,
    date: row.date,
    capturedAt: row.captured_at ? row.captured_at.slice(0, 10) : undefined,
    real: true,
    dataUrl: row.hero_data_url,
    sourceCount: row.source_count,
    trades: row.trades || [],
    photos: row.photos || [],
    media: row.media || [],
    note: row.note || undefined,
    noteMode: row.note_mode || undefined,
    status: row.status,
    statusReason: row.status_reason || undefined,
  };
}

// Maps a `sites` row (+ its flights) back to the flat "raw" site shape that
// hydrateSite() in App.jsx already knows how to turn into an app-ready site
// (adds the resolved icon component). Keeping this shape identical to the
// localStorage one means the rest of the app needs no changes to consume it.
function mapSiteRowToRaw(row, flightRows) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    client: row.client,
    type: row.type,
    mode: row.mode === "realEstate" || row.mode === "oneTime" ? row.mode : "construction",
    iconKey: row.icon_key,
    lat: row.lat,
    lon: row.lon,
    geofenceRadiusM: row.geofence_radius_m,
    accessCode: row.access_code,
    clientAccessEnabled: row.client_access_enabled,
    listing: row.listing || { photos: [], capturedDate: null, description: "", descriptionMode: "manual" },
    _weeks: (flightRows || []).map(mapFlightRowToWeek).sort((a, b) => a.n - b.n),
  };
}

async function currentOwnerId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Not signed in.");
  return data.user.id;
}

export async function fetchOperatorSites() {
  const { data, error } = await supabase
    .from("sites")
    .select("*, flights(*)")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return resolveMedia(data.map((row) => mapSiteRowToRaw(row, row.flights)));
}

export async function createSite(appSite) {
  const ownerId = await currentOwnerId();
  // The row has to exist before files can be stored under its folder, so listing
  // photos (from projects moved up from this browser) are uploaded right after.
  const listing = appSite.listing || null;
  const listingHasFiles = (listing?.photos || []).some((p) => isDataUrl(p.dataUrl));
  const { error } = await supabase.from("sites").insert({
    id: appSite.id,
    owner_id: ownerId,
    name: appSite.name,
    address: appSite.address,
    client: appSite.client,
    type: appSite.type,
    mode: appSite.mode,
    icon_key: appSite.iconKey,
    lat: appSite.lat,
    lon: appSite.lon,
    access_code: appSite.accessCode,
    client_access_enabled: appSite.clientAccessEnabled,
    listing: listingHasFiles ? { ...listing, photos: [] } : listing,
  });
  if (error) throw error;
  if (listingHasFiles) await updateListing(appSite.id, listing);
}

export async function updateSite(appSite) {
  const { error } = await supabase
    .from("sites")
    .update({
      name: appSite.name,
      address: appSite.address,
      client: appSite.client,
      type: appSite.type,
      mode: appSite.mode,
      icon_key: appSite.iconKey,
      lat: appSite.lat,
      lon: appSite.lon,
      access_code: appSite.accessCode,
      client_access_enabled: appSite.clientAccessEnabled,
    })
    .eq("id", appSite.id);
  if (error) throw error;
}

export async function deleteSite(id) {
  const { error } = await supabase.from("sites").delete().eq("id", id);
  if (error) throw error;
}

export async function addFlight(siteId, week) {
  // A capture saved with only an orthomosaic has no photos on purpose; only older
  // flights without a photo list get their cover image stored as a photo.
  const photos = photoListIsComplete(week)
    ? week.photos
    : isDataUrl(week.dataUrl) ? [{ id: `${week.id}-hero`, dataUrl: week.dataUrl }] : [];
  const heroSrc = isDataUrl(photos[0]?.dataUrl) ? photos[0].dataUrl : isDataUrl(week.dataUrl) ? week.dataUrl : null;
  const thumb = heroSrc ? await makeThumb(heroSrc) : null;
  const storedPhotos = await storeItems(siteId, `flights/${safeName(week.id)}`, photos, "dataUrl", 2048);
  const storedMedia = await storeItems(siteId, "media", week.media, "url", 4096);
  const { error } = await supabase.from("flights").insert({
    id: week.id,
    site_id: siteId,
    n: week.n,
    date: week.date,
    captured_at: week.capturedAt || null,
    source_count: week.sourceCount,
    hero_data_url: thumb,
    photos: storedPhotos,
    media: storedMedia,
    trades: week.trades || [],
    note: week.note || null,
    note_mode: week.noteMode || null,
    status: "ready",
  });
  if (error) throw error;
}

// Keeps flight numbers in Supabase matching the recomputed chronological order
// after a backdated capture is inserted (see renumberWeeksByDate in App.jsx).
// Targets rows by their stable id, since `n` itself is what's changing.
export async function updateFlightNumbers(siteId, weeks) {
  const results = await Promise.all(
    weeks.filter((w) => w.id).map((w) => supabase.from("flights").update({ n: w.n }).eq("id", w.id))
  );
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
}

export async function updateFlightTrades(siteId, n, trades) {
  const { error } = await supabase.from("flights").update({ trades }).eq("site_id", siteId).eq("n", n);
  if (error) throw error;
}

export async function updateFlightNote(siteId, n, note, noteMode) {
  const { error } = await supabase
    .from("flights")
    .update({ note, note_mode: noteMode })
    .eq("site_id", siteId)
    .eq("n", n);
  if (error) throw error;
}

export async function updateFlightMedia(siteId, n, media) {
  const stored = await storeItems(siteId, "media", media, "url", 4096);
  const { error } = await supabase.from("flights").update({ media: stored }).eq("site_id", siteId).eq("n", n);
  if (error) throw error;
}

export async function updateListing(siteId, listing) {
  const photos = await storeItems(siteId, "listing", listing?.photos, "dataUrl", 2048);
  const { error } = await supabase.from("sites").update({ listing: { ...(listing || {}), photos } }).eq("id", siteId);
  if (error) throw error;
}

// Client-portal "enter your project access code" flow — works with no
// Supabase auth session because get_site_by_access_code() is a SECURITY
// DEFINER function that only ever returns the one matching project.
//
// Photos are private files, so the client's browser first gets an anonymous
// Supabase session (needs "Allow anonymous sign-ins" turned on), and
// claim_site_access() records that this session entered the right code; the
// storage policy then lets it read that one project's files. If 0002 hasn't been
// run yet, this falls back to the original lookup (project data without photos).
async function ensureClientSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return true;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) { console.warn("Anonymous sign-in is off, so photos can't be shown to clients:", error.message); return false; }
  return true;
}

export async function getSiteByAccessCode(code) {
  await ensureClientSession();
  let { data, error } = await supabase.rpc("claim_site_access", { p_code: code });
  if (error && /claim_site_access/.test(error.message || "")) {
    ({ data, error } = await supabase.rpc("get_site_by_access_code", { p_code: code }));
  }
  if (error) throw error;
  if (!data) return null;
  const [raw] = await resolveMedia([mapSiteRowToRaw(data.site, data.flights)]);
  return raw;
}

// Share-link tokens (unguessable, optional expiry, revocable). The CRUD UI for
// these lands with the navigation/sharing section; the table + RLS + this
// read path already exist so that section is additive, not a schema change.
export async function getSharedProject(token) {
  const { data, error } = await supabase.rpc("get_shared_project", { p_token: token });
  if (error) throw error;
  if (!data) return null;
  return mapSiteRowToRaw(data.site, data.flights);
}

export async function createShareLink(siteId, { expiresAt } = {}) {
  const ownerId = await currentOwnerId();
  const token = crypto.randomUUID().replace(/-/g, "");
  const { data, error } = await supabase
    .from("share_links")
    .insert({ site_id: siteId, token, created_by: ownerId, expires_at: expiresAt || null })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function listShareLinks(siteId) {
  const { data, error } = await supabase
    .from("share_links")
    .select("*")
    .eq("site_id", siteId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function revokeShareLink(id) {
  const { error } = await supabase.from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}
