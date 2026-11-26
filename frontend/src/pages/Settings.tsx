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
import { CATEGORY_LABELS } from "@/format";
import { useAppLang } from "@/i18n";
import { useTheme, type Theme } from "@/theme";

export default function Settings({ d, onSignUp, onSignOut, onDeleted, onPrefs, setError, onPrivacy, onPaycheck, onPlanner }: {
  d: Overview; onSignUp: () => void; onSignOut: () => void; onDeleted: () => void;
  onPrefs: (body: Record<string, unknown>) => Promise<void>; setError: (e: ApiError | null) => void; onPrivacy?: () => void; onPaycheck?: () => void; onPlanner?: () => void;
}) {
  const m = d.member;
  const [theme, setTheme] = useTheme();
  const [lang, setLang] = useAppLang();
  const zh = lang === "zh";
  const [billing, setBilling] = useState<{ enabled: boolean } | null>(null);
  const [push, setPush] = useState<"off" | "on" | "unsupported" | "busy">(() => typeof Notification === "undefined" || !("serviceWorker" in navigator) ? "unsupported" : Notification.permission === "granted" ? "on" : "off");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { getJson<{ enabled: boolean }>("/api/billing/status").then(setBilling).catch(() => setBilling({ enabled: false })); }, []);
  const go = async (url: string, body: unknown = {}) => {
    try { const r = await postJson<{ url: string }>(url, body); window.location.href = r.url; } catch (e) { setError(e as ApiError); }
  };
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your account, plan, alerts and how Plainsight looks." />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Fingerprint className="size-4" />Account</CardTitle>
          <CardDescription>{m ? `Signed in as ${m.name} with a passkey. Member since ${new Date(m.created_at * 1000).toLocaleDateString(undefined, { month: "long", year: "numeric" })}.` : "You're browsing without an account: linked banks live only in this browser."}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {m ? <Button variant="outline" onClick={onSignOut}><LogOut />Sign out</Button> : <Button onClick={onSignUp}><Fingerprint />Create a free account</Button>}
        </CardContent>
      </Card>

      <Card className={m?.plan === "plus" ? "" : "relative overflow-hidden"}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Sparkles className="size-4 text-emerald-500" />Plan {m && <Badge variant={m.plan === "plus" ? "default" : "secondary"}>{m.plan === "plus" ? "Plus" : "Free"}</Badge>}</CardTitle>
          <CardDescription>
            {m?.plan === "plus"
              ? `Plus is active${m.plan_until ? ` until ${new Date(m.plan_until * 1000).toLocaleDateString()}` : ""}: unlimited banks, full history and unlimited Ask.`
              : m?.limits ? `Free: ${m.limits.banks} banks, ${m.limits.days} days of history, ${m.limits.asks} AI answers a month (${Math.max(0, m.limits.asks - m.asks_used)} left this month).`
              : "Plus unlocks every bank, your full history and unlimited Ask."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {m?.plan === "plus"
            ? billing?.enabled && m.plan_until
              ? <Button variant="outline" onClick={() => go("/api/billing/portal")}><CreditCard />Manage subscription</Button>
              : <span className="text-sm text-muted-foreground">Unlimited banks, full history and unlimited Ask are active on this account.</span>
            : billing?.enabled
              ? <>
                  <Button onClick={() => (m ? go("/api/billing/checkout", { interval: "year" }) : onSignUp())}>Get Plus · $79.99 a year</Button>
                  <Button variant="outline" onClick={() => (m ? go("/api/billing/checkout", { interval: "month" }) : onSignUp())}>$7.99 a month</Button>
                  <span className="text-xs text-muted-foreground">Cancel any time from here.</span>
                </>
              : <span className="text-sm text-muted-foreground">Plus is coming soon.</span>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bell className="size-4" />Alerts</CardTitle>
          <CardDescription>Bills your cash can't cover, big bills tomorrow, price rises, unusual charges, money landing, and a Monday recap. {!m && "Alerts need an account, so Plainsight can check your banks while you're away."}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {push === "on" ? <span className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><Check className="size-4" />Notifications are on for this device</span>
            : push === "unsupported" ? <span className="text-sm text-muted-foreground">This browser can't show notifications. On iPhone, add Plainsight to your Home Screen first (Share → Add to Home Screen).</span>
            : <Button disabled={!m || push === "busy"} onClick={async () => { setPush("busy"); try { setPush((await enablePush()) ? "on" : "off"); } catch { setPush("off"); } }}><Bell />Turn on notifications</Button>}
        </CardContent>
      </Card>

      <PrivateAskCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{theme === "dark" ? <Moon className="size-4" /> : <Sun className="size-4" />}Appearance</CardTitle>
        </CardHeader>
        <CardContent>
          <ToggleGroup type="single" value={theme} onValueChange={(v) => v && setTheme(v as Theme)} className="gap-1">
            {(["light", "dark", "system"] as const).map((t) => <ToggleGroupItem key={t} value={t} className="h-8 rounded-full px-4 capitalize data-[state=on]:bg-foreground data-[state=on]:text-background">{t}</ToggleGroupItem>)}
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
            <CardDescription>{zh ? "进入决策沙盘、自由职业发薪平滑或管理已连接银行与隐私设置。" : "Manage linked banks, open the cash & debt planner, or use freelance income smoothing."}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {onPlanner && <Button variant="outline" onClick={onPlanner}><Compass />{zh ? "省钱与决策沙盘" : "Planner & scenarios"} <HoverArrow /></Button>}
            {onPrivacy && <Button variant="outline" onClick={onPrivacy}><ShieldCheck />{zh ? "打开隐私与数据" : "Open Privacy & data"} <HoverArrow /></Button>}
            {onPaycheck && <Button variant="outline" onClick={onPaycheck}><HandCoins />{zh ? "发薪平滑 (Paycheck)" : "Income smoothing (Paycheck)"} <HoverArrow /></Button>}
          </CardContent>
        </Card>
      )}

      {m && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Wand2 className="size-4" />Rules</CardTitle>
            <CardDescription>Applied to every past and future transaction whose name contains the text. Create one from any transaction.</CardDescription>
          </CardHeader>
          <CardContent>
            {d.prefs?.rules.length ? (
              <ul className="divide-y rounded-lg border">
                {d.prefs.rules.map((r, i) => (
                  <li key={r.match} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="flex-1">Names containing <b>“{r.match}”</b>{r.merchant && <> → shown as <b>{r.merchant}</b></>}{r.category && <> → filed under <b>{CATEGORY_LABELS[r.category] ?? r.category}</b></>}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete rule ${r.match}`} onClick={() => onPrefs({ remove_rule: i })}><X /></Button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No rules yet.</p>}
          </CardContent>
        </Card>
      )}

      {m && (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive"><Trash2 className="size-4" />Delete account</CardTitle>
            <CardDescription>Disconnects every bank at Plaid and erases your account, transactions, rules, goals and alerts. This can't be undone.</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center gap-2">
            {confirm
              ? <><Button variant="destructive" onClick={async () => { try { await postJson("/api/me", {}, "DELETE"); onDeleted(); } catch (e) { setError(e as ApiError); } }}>Yes, delete everything</Button><Button variant="ghost" onClick={() => setConfirm(false)}>Keep my account</Button></>
              : <Button variant="outline" className="text-destructive" onClick={() => setConfirm(true)}>Delete my account</Button>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}


/** Private Ask: on by default. The AI gets aliases instead of names; turning it off sends real names for sharper wording. */
function PrivateAskCard() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem("plainsight.private-ask") !== "0"; } catch { return true; } });
  const flip = () => { const next = !on; setOn(next); try { localStorage.setItem("plainsight.private-ask", next ? "1" : "0"); } catch { /* ignore */ } };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-emerald-600" />Private Ask</CardTitle>
        <CardDescription>
          When this is on, the AI that writes Ask's answers sees aliases like “Merchant C” and “Account B” instead of your merchant, account and bank names, and never sees account numbers.
          Plainsight puts the real names back on its own server. The figures it needs, such as amounts and dates, are still sent.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <button type="button" role="switch" aria-checked={on} onClick={flip} className="flex items-center gap-3 text-sm">
          <span className={on ? "relative h-6 w-11 rounded-full bg-emerald-500 transition-colors" : "relative h-6 w-11 rounded-full bg-muted transition-colors"}>
            <span className={on ? "absolute left-[22px] top-0.5 size-5 rounded-full bg-white shadow transition-all" : "absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-all"} />
          </span>
          {on ? "On: names stay with Plainsight" : "Off: the AI sees real names"}
        </button>
      </CardContent>
    </Card>
  );
}
