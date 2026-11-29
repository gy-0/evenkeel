import { useMemo, useState } from "react";
import type { Overview, Txn } from "@/api";

export type SaveReview = (key: string, reviewed: boolean) => Promise<void>;

// Never fall back to browser storage for a real account or CSV, even after a failed request.
export function useTransactionReview(d: Overview, save?: SaveReview) {
  const demo = d.source.kind === "demo" && d.source.persona ? "ps.demo.reviews." + d.source.persona.id : null;
  const [revision, refresh] = useState(0);
  const keys = useMemo(() => {
    if (!demo) return new Set<string>();
    try { return new Set<string>(JSON.parse(sessionStorage.getItem(demo) || "[]")); }
    catch { return new Set<string>(); }
  }, [demo, revision]);
  const bank = useMemo(() => new Map(d.accounts.map(a => [a.id, a.institution_id])), [d.accounts]);
  function key(t: Txn) {
    return demo ? JSON.stringify([bank.get(t.account_id), t.account_id, t.id, t.pending, t.amount_cents, t.currency, t.date, t.name]) : t.review_key;
  }
  const reviewed = (t: Txn) => demo ? keys.has(key(t)!) : t.reviewed === true;
  const enabled = !!demo || (d.source.kind === "account" && !!save);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function toggle(t: Txn) {
    const id = key(t);
    if (!id || !enabled || busy) return;
    setBusy(true); setFailed(false);
    try {
      if (demo) {
        const next = new Set(keys);
        if (next.has(id)) next.delete(id); else next.add(id);
        sessionStorage.setItem(demo, JSON.stringify([...next])); refresh(n => n + 1);
      } else await save!(id, !reviewed(t));
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return { reviewed, key, enabled, toggle, busy, failed, clearError: () => setFailed(false) };
}
