// What a flight (or a real-estate listing) holds, as lists of images the screens and
// reports can show. Also the stable "image key" that markup, measuring scales and
// report picture choices use to point at one image.
import { photoListIsComplete } from "./capture.js";

export const KIND_LABEL = { ortho: "Orthomosaic", photo: "Photo", panorama: "Panorama" };

// Attachments of one type for a flight. The Ortho tab shows only orthomosaics that
// were actually attached (exported from mapping software); the app doesn't stitch
// one itself.
export function mediaForWeek(week, type) {
  return (week?.media || []).filter((m) => m.type === type);
}

export function orthoImages(week) {
  return mediaForWeek(week, "ortho").filter((m) => m.url && !m.url.startsWith("data:video"));
}

// The photos a flight has to compare with: its full batch when it has one, else
// its single hero image (flights added before multi-photo batches).
export function comparablePhotos(week) {
  if (photoListIsComplete(week)) return week.photos.filter((p) => p.dataUrl);
  return week?.dataUrl ? [{ id: `${week.id || week.n}-hero`, dataUrl: week.dataUrl }] : [];
}

// Stable name for a flight inside image keys. Flights saved before ids existed fall
// back to their number.
export function flightKey(week) {
  return week?.id ? String(week.id) : `n${week?.n}`;
}

export function imageKey(week, itemId) {
  return `${flightKey(week)}|${itemId}`;
}

export function listingImageKey(itemId) {
  return `listing|${itemId}`;
}

// Images of one capture, orthomosaics first. Each carries its key and what's known
// about how it was taken (used to set a measuring scale from flight height).
export function captureItems(week) {
  if (!week) return { images: [], videos: [], counts: { ortho: 0, photo: 0, panorama: 0, video: 0 } };
  const isImage = (m) => m.url && !String(m.url).startsWith("data:video");
  const orthos = orthoImages(week).map((m) => ({
    id: m.id, key: imageKey(week, m.id), kind: "ortho", url: m.url, name: m.name,
    origWidth: m.width, origHeight: m.height,
  }));
  const photos = comparablePhotos(week).map((p) => ({
    id: p.id, key: imageKey(week, p.id), kind: "photo", url: p.dataUrl, name: p.name, takenAt: p.takenAt,
    relAltitude: p.relAltitude, gimbalPitch: p.gimbalPitch, origWidth: p.width, origHeight: p.height,
  }));
  const panos = mediaForWeek(week, "panorama").filter(isImage).map((m) => ({
    id: m.id, key: imageKey(week, m.id), kind: "panorama", url: m.url, name: m.name,
    origWidth: m.width, origHeight: m.height,
  }));
  const videos = mediaForWeek(week, "video");
  return {
    images: [...orthos, ...photos, ...panos],
    videos,
    counts: { ortho: orthos.length, photo: photos.length, panorama: panos.length, video: videos.length },
  };
}

// Every image on a project, newest capture first, each labelled with its capture.
// Real-estate projects list their listing photos.
export function siteImages(site) {
  if (!site) return [];
  if (site.mode === "realEstate") {
    return (site.listing?.photos || []).filter((p) => p.dataUrl).map((p, i) => ({
      id: p.id, key: listingImageKey(p.id), kind: "photo", url: p.dataUrl, name: p.name,
      date: site.listing?.capturedDate || "", flightN: null, label: `Listing photo ${i + 1}`,
    }));
  }
  const out = [];
  const weeks = [...(site._weeks || [])].reverse();
  for (const w of weeks) {
    const { images } = captureItems(w);
    const perKind = {};
    for (const img of images) {
      perKind[img.kind] = (perKind[img.kind] || 0) + 1;
      const many = images.filter((x) => x.kind === img.kind).length > 1;
      out.push({
        ...img, date: w.date, flightN: w.n, flightId: flightKey(w),
        label: `${KIND_LABEL[img.kind]}${many ? ` ${perKind[img.kind]}` : ""} · ${w.date}`,
      });
    }
  }
  return out;
}

export function findImage(site, key) {
  if (!key) return null;
  return siteImages(site).find((img) => img.key === key) || null;
}

// The image a project's map view opens on: the newest orthomosaic, else the newest
// photo.
export function defaultMapImage(images) {
  return images.find((i) => i.kind === "ortho") || images.find((i) => i.kind === "photo") || images[0] || null;
}
