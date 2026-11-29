import { useEffect, useState } from "react";
import { getJson, postJson, type Member, type Overview } from "@/api";
import { Button } from "@/components/ui/button";
import { money } from "@/format";
import { useLang } from "@/i18n";
import { goPlus } from "@/plus";

type Interval = "month" | "year";
type Offer = { enabled: boolean; prices: Record<Interval, number> };
type State = { kind: "loading" | "error" | "manage" } | { kind: "live"; prices: Offer["prices"] } | { kind: "closed"; saved: boolean };

/** Only mounted for a member whose close ZIP is gated. Never request checkout just to discover availability. */
export default function CloseUpgradeChoice({ month, onLedger }: { month: string; onLedger?: (month: string) => void }) {
  const { L } = useLang();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function read(): Promise<State> {
      const { user } = await getJson<{ user: Member | null }>("/api/me");
      if (user?.billing_subscription_open || user?.plan === "plus") return { kind: "manage" };
      const offer = await getJson<Offer>("/api/billing/status");
      if (offer.enabled === false) {
        // Re-read persisted interest when returning to this step, including after a lost save response.
        const member = await getJson<Overview>("/api/me/overview");
        return { kind: "closed", saved: member.prefs?.plus_interest === true };
      }
      if (offer.enabled !== true || ![offer.prices?.month, offer.prices?.year].every(p => Number.isSafeInteger(p) && p > 0)) throw Error();
      return { kind: "live", prices: offer.prices };
    }
    read().then(s => { if (active) setState(s); }).catch(() => { if (active) setState({ kind: "error" }); });
    return () => { active = false; };
  }, [attempt]);

  async function saveInterest() {
    setBusy(true); setSaveFailed(false);
    try {
      const result = await postJson<Overview>("/api/me/prefs", { plus_interest: true });
      if (result.prefs?.plus_interest !== true) throw Error();
      setState({ kind: "closed", saved: true });
    } catch { setSaveFailed(true); }
    finally { setBusy(false); }
  }
  async function checkout(interval: Interval) {
    setBusy(true);
    try { await goPlus(interval); } finally { setBusy(false); }
  }
  return <section className="space-y-3" aria-label={L("Export options", "导出选项")}>
    {state.kind === "loading" && <p role="status" className="text-sm">{L("Checking Plus availability…", "正在查询 Plus 开通状态…")}</p>}
    {state.kind === "error" && <>
      <p role="alert" className="text-sm">{L("Couldn’t load your Plus options.", "未能读取 Plus 选项。")}</p>
      <Button variant="outline" onClick={() => { setState({ kind: "loading" }); setAttempt(n => n + 1); }}>{L("Try again", "重试")}</Button>
    </>}
    {state.kind === "manage" && <a className="inline-flex min-h-10 items-center underline underline-offset-4" href="/?tab=settings">{L("Review your existing subscription in Settings", "前往设置查看已有订阅")}</a>}
    {state.kind === "live" && <>
      <h4 className="font-semibold">{L("Choose a Plus subscription", "选择 Plus 订阅周期")}</h4>
      <p className="text-sm text-muted-foreground">{L("Billed in USD. Review the subscription at checkout before you pay.", "以美元计费。付款前可在结账页核对订阅详情。")}</p>
      <div className="flex flex-wrap gap-2">{(["month", "year"] as const).map(interval => {
        const amount = money(state.prices[interval], "USD", true);
        return <Button key={interval} variant="outline" disabled={busy} onClick={() => void checkout(interval)}>
          {interval === "month" ? L(`USD ${amount} per month`, `每月 ${amount} 美元`) : L(`USD ${amount} per year`, `每年 ${amount} 美元`)}
        </Button>;
      })}</div>
    </>}
    {state.kind === "closed" && <>
      <h4 className="font-semibold">{L("Plus isn’t on sale yet.", "Plus 暂未开放购买。")}</h4>
      {state.saved ? <p role="status" className="text-sm">{L("Your interest in Plus is saved on your account.", "你的 Plus 意向已保存到账户。")}</p> : <>
        <p className="text-sm text-muted-foreground">{L("Register interest on your account without starting a subscription.", "可将开通意向保存到账户，不会订阅或扣费。")}</p>
        <Button variant="outline" disabled={busy} onClick={() => void saveInterest()}>{busy ? L("Saving…", "正在保存…") : L("Register interest in Plus", "登记 Plus 意向")}</Button>
        {saveFailed && <p role="alert" className="text-sm">{L("Couldn’t confirm your interest was saved. Try again.", "未能确认意向已保存，请重试。")}</p>}
      </>}
    </>}
    <div><a className="inline-flex min-h-10 items-center text-sm underline underline-offset-4" href={`/?tab=money/transactions&month=${encodeURIComponent(month)}`}
      onClick={e => {
        // Preserve link semantics for opening a new tab. Plain activation keeps this session's close bookmark.
        if (!onLedger || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        e.preventDefault(); onLedger(month);
      }}>{L("Open transactions for a free CSV", "打开交易流水，免费导出 CSV")}</a></div>
  </section>;
}
