import { useEffect, useState } from "react";
import { Bell, Check, Compass, CreditCard, Fingerprint, Globe, HandCoins, LogOut, Moon, ShieldCheck, Sparkles, Sun, Trash2, Wand2, X } from "lucide-react";
import { getJson, postJson, type ApiError, type Overview } from "@/api";
import { enablePush } from "@/auth";
import { PageHeader } from "@/components/AppShell";
import { HoverArrow } from "@/components/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CATEGORY_LABELS, catName } from "@/format";
import { useAppLang } from "@/i18n";
import { useTheme, type Theme } from "@/theme";

export default function Settings({ d, member, onSignUp, onSignOut, onDeleted, onPrefs, setError, onPrivacy, onPaycheck, onPlanner, memory, onForgetMemory, onEditMemory }: {
  d: Overview; member?: import("@/api").Member | null; onSignUp: () => void; onSignOut: () => void; onDeleted: () => void;
  onPrefs: (body: Record<string, unknown>) => Promise<void>; setError: (e: ApiError | null) => void; onPrivacy?: () => void; onPaycheck?: () => void; onPlanner?: () => void;
  memory?: import("@/api").MemoryFact[]; onForgetMemory?: (id: string) => void; onEditMemory?: (id: string, text: string) => void;
}) {
  const m = d.member ?? null;
  // The session member carries no limits; it proves identity when the overview is a demo's. Rich rows degrade to nothing.
  const sessionMember = member ?? null;
  const signedIn = m ?? sessionMember;
  const [theme, setTheme] = useTheme();
  const [lang, setLang] = useAppLang();
  const zh = lang === "zh";
  const [billing, setBilling] = useState<{ enabled: boolean } | null>(null);
  const [push, setPush] = useState<"off" | "on" | "unsupported" | "busy">(() => typeof Notification === "undefined" || !("serviceWorker" in navigator) ? "unsupported" : Notification.permission === "granted" ? "on" : "off");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { getJson<{ enabled: boolean }>("/api/billing/status").then(setBilling).catch(() => setBilling({ enabled: false })); }, []);
  const dateFmt = (t: number, opts?: Intl.DateTimeFormatOptions) => new Date(t * 1000).toLocaleDateString(zh ? "zh-CN" : undefined, opts);
  const go = async (url: string, body: unknown = {}) => {
    try { const r = await postJson<{ url: string }>(url, body); window.location.href = r.url; } catch (e) { setError(e as ApiError); }
  };
  return (
    <div className="space-y-6">
      <PageHeader title={zh ? "设置" : "Settings"} description={zh ? "你的账户、套餐、提醒，以及 Plainsight 的外观。" : "Your account, plan, alerts and how Plainsight looks."} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Fingerprint className="size-4" />{zh ? "账户" : "Account"}</CardTitle>
          <CardDescription>{signedIn
            ? (zh ? `你已用通行密钥登录为 ${signedIn.name}，${dateFmt(signedIn.created_at, { month: "long", year: "numeric" })}加入。` : `Signed in as ${signedIn.name} with a passkey. Member since ${dateFmt(signedIn.created_at, { month: "long", year: "numeric" })}.`)
            : (zh ? "你现在没有登录账户：连接的银行只保存在这个浏览器里。" : "You're browsing without an account: linked banks live only in this browser.")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {signedIn ? <Button variant="outline" onClick={onSignOut}><LogOut />{zh ? "退出登录" : "Sign out"}</Button> : <Button onClick={onSignUp}><Fingerprint />{zh ? "免费创建账户" : "Create a free account"}</Button>}
        </CardContent>
      </Card>

      <Card className={m?.plan === "plus" ? "" : "relative overflow-hidden"}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Sparkles className="size-4 text-emerald-500" />{zh ? "套餐" : "Plan"} {m && <Badge variant={m.plan === "plus" ? "default" : "secondary"} className="shrink-0 whitespace-nowrap">{m.plan === "plus" ? "Plus" : zh ? "免费版" : "Free"}</Badge>}</CardTitle>
          <CardDescription>
            {m?.plan === "plus"
              ? (zh
                ? `Plus 已开通${m.plan_until ? `，有效期到 ${dateFmt(m.plan_until)}` : ""}：不限银行数量、完整历史记录、Ask 不限次数。`
                : `Plus is active${m.plan_until ? ` until ${dateFmt(m.plan_until)}` : ""}: unlimited banks, full history and unlimited Ask.`)
              : m?.limits
                ? (zh
                  ? `免费版：最多 ${m.limits.banks} 家银行、${m.limits.days} 天历史记录、每月 ${m.limits.asks} 次 AI 回答（本月还剩 ${Math.max(0, m.limits.asks - m.asks_used)} 次）。`
                  : `Free: ${m.limits.banks} banks, ${m.limits.days} days of history, ${m.limits.asks} AI answers a month (${Math.max(0, m.limits.asks - m.asks_used)} left this month).`)
                : (zh ? "Plus 解锁所有银行、完整历史记录和不限次数的 Ask。" : "Plus unlocks every bank, your full history and unlimited Ask.")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {m?.plan === "plus"
            ? billing?.enabled && m.plan_until
              ? <Button variant="outline" onClick={() => go("/api/billing/portal")}><CreditCard />{zh ? "管理订阅" : "Manage subscription"}</Button>
              : <span className="text-sm text-muted-foreground">{zh ? "这个账户已开通不限银行、完整历史记录和不限次数的 Ask。" : "Unlimited banks, full history and unlimited Ask are active on this account."}</span>
            : billing?.enabled
              ? <>
                  <Button onClick={() => (m ? go("/api/billing/checkout", { interval: "year" }) : onSignUp())}>{zh ? "开通 Plus · 每年 $79.99" : "Get Plus · $79.99 a year"}</Button>
                  <Button variant="outline" onClick={() => (m ? go("/api/billing/checkout", { interval: "month" }) : onSignUp())}>{zh ? "每月 $7.99" : "$7.99 a month"}</Button>
                  <span className="text-xs text-muted-foreground">{zh ? "随时可以在这里取消。" : "Cancel any time from here."}</span>
                </>
              : <span className="text-sm text-muted-foreground">{zh ? "Plus 即将推出。" : "Plus is coming soon."}</span>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bell className="size-4" />{zh ? "提醒" : "Alerts"}</CardTitle>
          <CardDescription>{zh
            ? `现金不够付的账单、明天要扣的大额账单、涨价、异常扣款、钱到账，以及每周一的回顾。${m ? "" : "提醒需要账户，这样你不在时 Plainsight 也能帮你看着银行。"}`
            : <>Bills your cash can't cover, big bills tomorrow, price rises, unusual charges, money landing, and a Monday recap. {!m && "Alerts need an account, so Plainsight can check your banks while you're away."}</>}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {push === "on" ? <span className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><Check className="size-4" />{zh ? "这台设备已开启通知" : "Notifications are on for this device"}</span>
            : push === "unsupported" ? <span className="text-sm text-muted-foreground">{zh ? "这个浏览器不能显示通知。在 iPhone 上，请先把 Plainsight 添加到主屏幕（分享 → 添加到主屏幕）。" : "This browser can't show notifications. On iPhone, add Plainsight to your Home Screen first (Share → Add to Home Screen)."}</span>
            : <Button disabled={!m || push === "busy"} onClick={async () => { setPush("busy"); try { setPush((await enablePush()) ? "on" : "off"); } catch { setPush("off"); } }}><Bell />{zh ? "开启通知" : "Turn on notifications"}</Button>}
        </CardContent>
      </Card>

      <PrivateAskCard zh={zh} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{theme === "dark" ? <Moon className="size-4" /> : <Sun className="size-4" />}{zh ? "外观" : "Appearance"}</CardTitle>
        </CardHeader>
        <CardContent>
          <ToggleGroup type="single" value={theme} onValueChange={(v) => v && setTheme(v as Theme)} className="gap-1">
            {(["light", "dark", "system"] as const).map((t) => <ToggleGroupItem key={t} value={t} className="h-8 whitespace-nowrap rounded-full px-4 capitalize data-[state=on]:bg-foreground data-[state=on]:text-background">{zh ? { light: "浅色", dark: "深色", system: "跟随系统" }[t] : t}</ToggleGroupItem>)}
          </ToggleGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Globe className="size-4" />{zh ? "语言 / Language" : "Language"}</CardTitle>
          <CardDescription>{zh ? "切换应用界面的显示语言。Ask 本身支持用任意语言直接提问。" : "Switch the app interface between English and Chinese. Ask replies in whichever language you write in."}</CardDescription>
        </CardHeader>
        <CardContent>
          <ToggleGroup type="single" value={lang} onValueChange={(v) => v && setLang(v as "en" | "zh")} className="gap-1">
            <ToggleGroupItem value="en" className="h-8 rounded-full px-4 data-[state=on]:bg-foreground data-[state=on]:text-background">English</ToggleGroupItem>
            <ToggleGroupItem value="zh" className="h-8 rounded-full px-4 data-[state=on]:bg-foreground data-[state=on]:text-background">中文</ToggleGroupItem>
          </ToggleGroup>
        </CardContent>
      </Card>

      {(onPrivacy || onPaycheck || onPlanner) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4" />{zh ? "工具与数据" : "Tools & data"}</CardTitle>
            <CardDescription>{zh ? "调整安全垫和税款预留，打开规划，或管理已连接的银行与隐私。" : "Adjust your cushion and taxes, open your plan, or manage linked banks and privacy."}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {onPlanner && <Button variant="outline" onClick={onPlanner}><Compass />{zh ? "规划" : "Plan"} <HoverArrow /></Button>}
            {onPrivacy && <Button variant="outline" onClick={onPrivacy}><ShieldCheck />{zh ? "打开隐私与数据" : "Open Privacy & data"} <HoverArrow /></Button>}
            {onPaycheck && <Button variant="outline" onClick={onPaycheck}><HandCoins />{zh ? "安全垫与税" : "Cushion & taxes"} <HoverArrow /></Button>}
          </CardContent>
        </Card>
      )}

      {m && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Wand2 className="size-4" />{zh ? "规则" : "Rules"}</CardTitle>
            <CardDescription>{zh ? "名称里包含这段文字的交易，过去和以后的都会按规则处理。在任意一笔交易里都能新建规则。" : "Applied to every past and future transaction whose name contains the text. Create one from any transaction."}</CardDescription>
          </CardHeader>
          <CardContent>
            {d.prefs?.rules.length ? (
              <ul className="divide-y rounded-lg border">
                {d.prefs.rules.map((r, i) => (
                  <li key={r.match} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    {zh
                      ? <span className="flex-1">名称包含 <b>“{r.match}”</b>{r.merchant && <> → 显示为 <b>{r.merchant}</b></>}{r.category && <> → 归入 <b>{catName(CATEGORY_LABELS[r.category] ?? r.category, zh)}</b></>}</span>
                      : <span className="flex-1">Names containing <b>“{r.match}”</b>{r.merchant && <> → shown as <b>{r.merchant}</b></>}{r.category && <> → filed under <b>{CATEGORY_LABELS[r.category] ?? r.category}</b></>}</span>}
                    <Button variant="ghost" size="icon-sm" aria-label={zh ? `删除规则 ${r.match}` : `Delete rule ${r.match}`} onClick={() => onPrefs({ remove_rule: i })}><X /></Button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">{zh ? "还没有规则。" : "No rules yet."}</p>}
          </CardContent>
        </Card>
      )}

      <MemoryCard zh={zh} memory={memory} onForgetMemory={onForgetMemory} onEditMemory={onEditMemory} signedIn={!!signedIn} />

      {m && (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive"><Trash2 className="size-4" />{zh ? "删除账户" : "Delete account"}</CardTitle>
            <CardDescription>{zh ? "会在 Plaid 断开所有银行，并清除你的账户、交易、规则、目标和提醒。删除后无法恢复。" : "Disconnects every bank at Plaid and erases your account, transactions, rules, goals and alerts. This can't be undone."}</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center gap-2">
            {confirm
              ? <><Button variant="destructive" onClick={async () => { try { await postJson("/api/me", {}, "DELETE"); onDeleted(); } catch (e) { setError(e as ApiError); } }}>{zh ? "确定，全部删除" : "Yes, delete everything"}</Button><Button variant="ghost" onClick={() => setConfirm(false)}>{zh ? "保留我的账户" : "Keep my account"}</Button></>
              : <Button variant="outline" className="text-destructive" onClick={() => setConfirm(true)}>{zh ? "删除我的账户" : "Delete my account"}</Button>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}


/** Private Ask: on by default. The AI gets aliases instead of names; turning it off sends real names for sharper wording. */
function PrivateAskCard({ zh }: { zh: boolean }) {
  const [on, setOn] = useState(() => { try { return localStorage.getItem("plainsight.private-ask") !== "0"; } catch { return true; } });
  const flip = () => { const next = !on; setOn(next); try { localStorage.setItem("plainsight.private-ask", next ? "1" : "0"); } catch { /* ignore */ } };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-emerald-600" />{zh ? "私密 Ask" : "Private Ask"}</CardTitle>
        <CardDescription>
          {zh
            ? "Ask 的回答由第三方 AI 模型撰写。开启后，它只看到“商家 C”“账户 B”这样的化名，看不到你的商家、账户和银行名称，也从不接触账号或银行登录信息。真实名称由 Plainsight 在自己的服务器上换回。回答需要的数字（比如金额和日期）都是代码算好再发过去的，AI 从不做计算。"
            : "A third-party AI model writes Ask's replies. When this is on, it sees aliases like “Merchant C” and “Account B” instead of your merchant, account and bank names, and never sees account numbers or bank logins. Plainsight puts the real names back on its own server. The figures it needs, such as amounts and dates, are computed by code and still sent; the AI never does the arithmetic."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <button type="button" role="switch" aria-checked={on} onClick={flip} className="flex items-center gap-3 text-sm">
          <span className={on ? "relative h-6 w-11 rounded-full bg-emerald-500 transition-colors" : "relative h-6 w-11 rounded-full bg-muted transition-colors"}>
            <span className={on ? "absolute left-[22px] top-0.5 size-5 rounded-full bg-white shadow transition-all" : "absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-all"} />
          </span>
          {on ? (zh ? "已开启：名称只留在 Plainsight" : "On: names stay with Plainsight") : (zh ? "已关闭：AI 会看到真实名称" : "Off: the AI sees real names")}
        </button>
      </CardContent>
    </Card>
  );
}

/** The memory data-management row. Memory is only what the member asked Plainsight to keep — it is never input to any figure — and this card is where they audit it: every fact visible, editable, deletable, with the honest note of what it is for. */
function MemoryCard({ zh, memory, onForgetMemory, onEditMemory, signedIn }: {
  zh: boolean; memory?: import("@/api").MemoryFact[]; onForgetMemory?: (id: string) => void; onEditMemory?: (id: string, text: string) => void; signedIn: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const items = memory ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Sparkles className="size-4 text-emerald-600" />{zh ? "Plainsight 记住的事" : "What Plainsight remembers"}</CardTitle>
        <CardDescription>
          {zh
            ? "只有你亲口让它记的才会出现在这里——记东西永远先经你确认，绝不推测、绝不静默保存。这些事实帮助 Ask 更贴合你，但从不参与任何金额计算。"
            : "Only what you asked it to keep — saving always needs your confirmation, never a guess, never silent. These facts help Ask fit you better; they are never input to any figure."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0
          ? (
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{zh ? "还没有记住任何事。在 Ask 里说“记住……”，它会先给你看再存。" : "Nothing remembered yet. Say “remember…” in Ask and it shows you before saving."}</p>
              {!signedIn && <p className="text-xs text-muted-foreground">{zh ? "作为访客，记忆只留在这台设备上；注册后跨设备同步。" : "As a visitor, memory stays on this device; signing up syncs it everywhere."}</p>}
            </div>
          )
          : (
              <ul className="space-y-2">
                {items.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 text-sm">
                    {editing === f.id ? (
                      <>
                        <input
                          className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-sm"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter" && draft.trim() && onEditMemory) { onEditMemory(f.id, draft.trim()); setEditing(null); } if (e.key === "Escape") setEditing(null); }}
                          autoFocus
                        />
                        <Button variant="ghost" size="icon-sm" aria-label={zh ? "保存" : "Save"} onClick={() => { if (draft.trim() && onEditMemory) { onEditMemory(f.id, draft.trim()); setEditing(null); } }}><Check /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label={zh ? "取消" : "Cancel"} onClick={() => setEditing(null)}><X /></Button>
                      </>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 leading-snug">{f.text}</span>
                        {onEditMemory && <Button variant="ghost" size="icon-sm" aria-label={zh ? `编辑「${f.text}」` : `Edit “${f.text}”`} onClick={() => { setEditing(f.id); setDraft(f.text); }}><Wand2 /></Button>}
                        {onForgetMemory && <Button variant="ghost" size="icon-sm" aria-label={zh ? `删除「${f.text}」` : `Delete “${f.text}”`} onClick={() => onForgetMemory(f.id)}><X /></Button>}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
      </CardContent>
    </Card>
  );
}
