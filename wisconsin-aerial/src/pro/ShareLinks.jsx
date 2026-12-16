// Client share links: a link the pilot sends that opens one project on any device,
// with no code to type. Needs cloud storage (Supabase) with the 0003 update.
import React, { useEffect, useState } from "react";
import { Link2, Copy, Check, Loader2, Trash2, AlertCircle, Plus } from "lucide-react";
import { C } from "../lib/theme.js";
import * as db from "../lib/data.js";

const EXPIRY = [
  { id: "never", label: "Doesn't expire", days: null },
  { id: "7", label: "7 days", days: 7 },
  { id: "30", label: "30 days", days: 30 },
  { id: "90", label: "90 days", days: 90 },
];

function fmtDate(at) {
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ShareLinks({ site }) {
  const [links, setLinks] = useState(null);
  const [error, setError] = useState(null);
  const [expiry, setExpiry] = useState("never");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(null);
  const [confirmRevoke, setConfirmRevoke] = useState(null);

  const load = async () => {
    try { setLinks(await db.listShareLinks(site.id)); setError(null); }
    catch (err) { setLinks([]); setError(err.message || "Couldn't load share links."); }
  };
  useEffect(() => { load(); }, [site.id]);

  const create = async () => {
    setBusy(true); setError(null);
    try {
      const days = EXPIRY.find((e) => e.id === expiry)?.days;
      const expiresAt = days ? new Date(Date.now() + days * 86400000).toISOString() : null;
      const link = await db.createShareLink(site.id, { expiresAt });
      await load();
      copy(link);
    } catch (err) {
      setError(err.message || "Couldn't make the link.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (link) => {
    try { await navigator.clipboard.writeText(db.shareLinkUrl(link.token)); } catch {}
    setCopied(link.id);
    setTimeout(() => setCopied(null), 1800);
  };

  const revoke = async (link) => {
    setError(null);
    try { await db.revokeShareLink(link.id); setConfirmRevoke(null); await load(); }
    catch (err) { setError(err.message || "Couldn't turn off that link."); }
  };

  const now = Date.now();
  const active = (links || []).filter((l) => !l.revoked_at && (!l.expires_at || new Date(l.expires_at).getTime() > now));
  const inactive = (links || []).filter((l) => !active.includes(l));

  return (
    <div className="rounded-xl p-3.5 mb-4" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-2 mb-1.5">
        <Link2 size={14} color={C.cyan} />
        <div className="font-display text-sm font-semibold" style={{ color: C.text }}>Share link</div>
      </div>
      <p className="font-body text-xs mb-3" style={{ color: C.muted }}>
        A link opens this project on any phone or computer, with no code to type. Anyone who has the link can see it,
        so send it only to your client. You can turn a link off at any time.
      </p>

      {!site.clientAccessEnabled && (
        <div className="flex items-start gap-2 rounded-lg px-3 py-2 mb-3 font-body text-xs" style={{ background: "rgba(255,93,46,0.08)", color: C.orange }}>
          <AlertCircle size={13} className="shrink-0 mt-0.5" /> Client access is off for this project, so links won't open it until you turn it on in Admin controls.
        </div>
      )}

      <div className="flex items-center gap-2 mb-3">
        <select value={expiry} onChange={(e) => setExpiry(e.target.value)}
          className="rounded-lg px-2.5 py-1.5 font-body text-xs outline-none"
          style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}` }}>
          {EXPIRY.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
        <button type="button" onClick={create} disabled={busy}
          className="btn-modern flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg font-body text-xs font-medium disabled:opacity-60"
          style={{ background: C.cyan, color: "#FFFFFF" }}>
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Make a link and copy it
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg px-3 py-2 mb-3 font-body text-xs" style={{ background: "#FFF1EC", color: C.orange }}>
          <AlertCircle size={13} className="shrink-0 mt-0.5" /> <span>{error}</span>
        </div>
      )}

      {links === null ? (
        <div className="font-mono text-[11px] flex items-center gap-1.5" style={{ color: C.faint }}>
          <Loader2 size={12} className="animate-spin" /> Loading links…
        </div>
      ) : active.length === 0 ? (
        <div className="font-mono text-[11px]" style={{ color: C.faint }}>No active links yet.</div>
      ) : (
        <div className="space-y-1.5">
          {active.map((l) => (
            <div key={l.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex-1 min-w-0">
                <div className="font-mono text-[11px] truncate" style={{ color: C.text }}>…{l.token.slice(-8)}</div>
                <div className="font-mono text-[10px]" style={{ color: C.faint }}>
                  Made {fmtDate(l.created_at)} · {l.expires_at ? `expires ${fmtDate(l.expires_at)}` : "no expiry"}
                </div>
              </div>
              <button type="button" onClick={() => copy(l)}
                className="btn-modern flex items-center gap-1 font-mono text-[10px] px-2 py-1 rounded"
                style={{ background: copied === l.id ? "rgba(28,154,91,0.12)" : C.panel2, color: copied === l.id ? C.ok : C.cyan }}>
                {copied === l.id ? <Check size={11} /> : <Copy size={11} />} {copied === l.id ? "Copied" : "Copy"}
              </button>
              {confirmRevoke === l.id ? (
                <>
                  <button type="button" onClick={() => revoke(l)} className="btn-modern font-mono text-[10px] px-2 py-1 rounded"
                    style={{ background: C.orange, color: "#FFFFFF" }}>Turn off</button>
                  <button type="button" onClick={() => setConfirmRevoke(null)} className="font-mono text-[10px] px-1" style={{ color: C.muted }}>Keep</button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmRevoke(l.id)} aria-label="Turn off this link" title="Turn off this link">
                  <Trash2 size={13} color={C.faint} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {inactive.length > 0 && (
        <div className="font-mono text-[10px] mt-2" style={{ color: C.faint }}>
          {inactive.length} older link{inactive.length === 1 ? " is" : "s are"} turned off or expired.
        </div>
      )}
    </div>
  );
}
