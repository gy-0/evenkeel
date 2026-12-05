import { goPlus } from "@/plus";
import { BRAND, SUPPORT_EMAIL } from "@/brand";
import DataCheck from "@/components/DataCheck";
import WechatImport from "@/components/WechatImport";
import { useEffect, useState } from "react";
import { Bell, Check, ChevronRight, Compass, CreditCard, Fingerprint, HandCoins, LogOut, Mail, Pencil, ShieldCheck, X, type LucideIcon } from "lucide-react";
import { getJson, postJson, type ApiError, type Overview } from "@/api";
import { enablePush } from "@/auth";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CATEGORY_LABELS, catName } from "@/format";
import { useAppLang } from "@/i18n";
import { useTheme, type Theme } from "@/theme";
import { cn } from "@/lib/utils";

// One control size across the page: 40px on a phone, 36px with a pointer.
const CTL = "h-10 rounded-full px-4 sm:h-9";
const ICON_BTN = "size-10 rounded-full text-muted-foreground hover:text-foreground sm:size-8";
const SEG_TRACK = "gap-0.5 rounded-full bg-muted p-1";
const SEG_ITEM = "h-10 rounded-full px-3.5 text-[13px] text-muted-foreground hover:bg-transparent data-[state=on]:text-foreground dark:data-[state=on]:bg-foreground/10! sm:h-8";

export default function Settings({ d, member, onSignUp, onSignOut, onDeleted, onPrefs, setError, onPrivacy, onPaycheck, onPlanner, memory, onForgetMemory, onEditMemory, onLoadOverview }: {
  d: Overview; member?: import("@/api").Member | null; onSignUp: () => void; onSignOut: () => void; onDeleted: (plaidUnconfirmed: string[]) => void;
  onPrefs: (body: Record<string, unknown>) => Promise<void>; setError: (e: ApiError | null) => void; onPrivacy?: () => void; onPaycheck?: () => void; onPlanner?: () => void;
  memory?: import("@/api").MemoryFact[]; onForgetMemory?: (id: string) => void; onEditMemory?: (id: string, text: string) => void;
  onLoadOverview?: (o: Overview) => void;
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
  const [brief, setBrief] = useState<{ subject: string; html: string; text: string } | null>(null);
  const [briefOpen, setBriefOpen] = useState(false);
  const [briefLoading, setBriefLoading] = useState(false);
  const openBriefPreview = async () => {
    setBriefLoading(true);
    try {
      const url = m
        ? `/api/me/digest-preview?lang=${zh ? "zh" : "en"}`
        : `/api/digest-preview?demo=${encodeURIComponent(d.source.persona?.id || "maya")}&lang=${zh ? "zh" : "en"}`;
      const res = await getJson<{ subject: string; html: string; text: string }>(url);
      setBrief(res);
      setBriefOpen(true);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBriefLoading(false);
    }
  };
  useEffect(() => { getJson<{ enabled: boolean }>("/api/billing/status").then(setBilling).catch(() => setBilling({ enabled: false })); }, []);
  const dateFmt = (t: number, opts?: Intl.DateTimeFormatOptions) => new Date(t * 1000).toLocaleDateString(zh ? "zh-CN" : undefined, opts);
  const go = async (url: string, body: unknown = {}) => {
    try { const r = await postJson<{ url: string }>(url, body); window.location.href = r.url; } catch (e) { setError(e as ApiError); }
  };
  const plus = signedIn?.plan === "plus";
  const open = signedIn?.billing_subscription_open === true;
  const manage = signedIn?.can_manage_billing === true;
  const forSale = !plus && !open && billing?.enabled;
  return (
    <div className="max-w-4xl">
      <PageHeader title={zh ? "设置" : "Settings"} description={zh ? `你的账户、套餐、提醒，以及 ${BRAND} 的外观。` : `Your account, plan, alerts and how ${BRAND} looks.`} />
      <div className="space-y-8">

        <Group title={zh ? "账户" : "Account"}>
          <Row
            title={signedIn ? signedIn.name : (zh ? "还没有账户" : "No account yet")}
            description={signedIn
              ? (zh ? `已用通行密钥登录，${dateFmt(signedIn.created_at, { month: "long", year: "numeric" })}加入。` : `Signed in with a passkey. Member since ${dateFmt(signedIn.created_at, { month: "long", year: "numeric" })}.`)
              : (zh ? "你现在看的是演示或导入的文件。创建账户后，才能连接你自己的银行。" : "You're looking at a demo or an imported file. Create an account to link your own bank.")}
          >
            {!signedIn && <Button className={CTL} onClick={onSignUp}><Fingerprint />{zh ? "免费创建账户" : "Create a free account"}</Button>}
          </Row>
          <Row
            title={zh ? "套餐" : "Plan"}
            description={plus
              ? (zh
                ? `Plus 已开通${signedIn.plan_until ? `，有效期到 ${dateFmt(signedIn.plan_until)}` : ""}：不限银行数量、完整历史记录、Ask 不限次数。`
                : `Plus is active${signedIn.plan_until ? ` until ${dateFmt(signedIn.plan_until)}` : ""}: unlimited banks, full history and unlimited Ask.`)
              : m?.limits
                ? (zh
                  ? `免费版：最多 ${m.limits.banks} 家银行、${m.limits.days} 天历史记录、每月 ${m.limits.asks} 次提问（本月还剩 ${Math.max(0, m.limits.asks - m.asks_used)} 次）。`
                  : `Free: ${m.limits.banks} banks, ${m.limits.days} days of history, ${m.limits.asks} answers a month (${Math.max(0, m.limits.asks - m.asks_used)} left this month).`)
                : (zh ? "用 Plus 汇总多家银行的数据，带走每月一份跨行月结。" : "Plus brings more banks into your ledger and exports your monthly close.")}
            below={Boolean(forSale || manage || open)}
            note={open && !plus ? (zh ? "Plus 权益当前未生效。请查看已有订阅，无需再次购买。" : "Plus access is not active. Check your existing subscription rather than buying another.") : undefined}
          >
            {manage && billing?.enabled && <Button variant="outline" className={CTL} onClick={() => go("/api/billing/portal")}><CreditCard />{zh ? "管理订阅" : "Manage subscription"}</Button>}
            {(manage || open) && (billing?.enabled === false || (open && !manage)) && <p className="text-sm text-muted-foreground">{zh ? "订阅管理暂时不可用。" : "Subscription management is unavailable. "}<a href={"mailto:" + SUPPORT_EMAIL} className="underline">{zh ? "联系支持" : "Contact support"}</a></p>}
            {plus && !manage && !open && <Status tone="positive">{zh ? "已开通" : "Active"}</Status>}
            {forSale
                ? <>
                    <Button className={CTL} onClick={() => (signedIn ? goPlus("year") : onSignUp())}>{zh ? "开通 Plus · 每年 $79.99" : "Get Plus · $79.99 a year"}</Button>
                    <Button variant="outline" className={CTL} onClick={() => (signedIn ? goPlus("month") : onSignUp())}>{zh ? "每月 $7.99" : "$7.99 a month"}</Button>
                  </>
                : plus || manage || open || !billing ? null : m
                  ? d.prefs?.plus_interest
                    ? <Status tone="positive">{zh ? "已登记 Plus 意向" : "Your interest is saved"}</Status>
                    : <Button variant="outline" className={CTL} data-testid="settings-plus-tellme" onClick={() => { void onPrefs({ plus_interest: true }); }}>{zh ? "登记 Plus 意向" : "Register interest in Plus"}</Button>
                  : <span className="text-[13px] text-muted-foreground">{zh ? "Plus 即将推出。" : "Plus is coming soon."}</span>}
          </Row>
        </Group>

        <Group title={zh ? "偏好" : "Preferences"}>
          <Row
            title={zh ? "提醒" : "Alerts"}
            description={zh
              ? `现金不够付的账单、明天要扣的大额账单、涨价、异常扣款、钱到账，以及每周一的回顾。${m ? "" : `提醒需要账户，这样你不在时 ${BRAND} 也能帮你看着银行。`}`
              : <>Bills your cash can't cover, big bills tomorrow, price rises, unusual charges, money landing, and a Monday recap. {!m && `Alerts need an account, so ${BRAND} can check your banks while you're away.`}</>}
            note={push === "unsupported"
              ? (zh ? `这个浏览器不能显示通知。在 iPhone 上，请先把 ${BRAND} 添加到主屏幕（分享 → 添加到主屏幕）。` : `This browser can't show notifications. On iPhone, add ${BRAND} to your Home Screen first (Share → Add to Home Screen).`)
              : undefined}
          >
            {push === "on" ? <Status tone="positive">{zh ? "这台设备已开启通知" : "Notifications are on for this device"}</Status>
              : push === "unsupported" ? null
              : <Button variant="outline" className={CTL} disabled={!m || push === "busy"} onClick={async () => { setPush("busy"); try { setPush((await enablePush()) ? "on" : "off"); } catch { setPush("off"); } }}><Bell />{zh ? "开启通知" : "Turn on notifications"}</Button>}
          </Row>
          <Row
            title={zh ? "周一 30 秒 CFO 简报与救场预警" : "Monday 30-second CFO brief"}
            description={zh
              ? "每周一总结可放心花额度、7 天待扣账单、疑似重复扣款、订阅涨价与信用卡利息提醒，让你每次打开都心里有数。"
              : "Every Monday: your safe-to-spend number, 7-day bills, duplicate charges, price hikes, card interest alerts, and weekly wins."}
          >
            <Button
              variant="outline"
              className={CTL}
              data-testid="preview-cfo-brief"
              disabled={briefLoading}
              onClick={openBriefPreview}
            >
              <Mail className="size-3.5" aria-hidden="true" />
              {briefLoading ? (zh ? "生成中…" : "Loading…") : (zh ? "预览本周邮件" : "Preview email")}
            </Button>
          </Row>
          <Row title={zh ? "外观" : "Appearance"} description={zh ? "浅色、深色，或跟随这台设备的设置。" : "Light, dark, or whatever this device is set to."}>
            <ToggleGroup type="single" value={theme} onValueChange={(v) => v && setTheme(v as Theme)} aria-label={zh ? "外观" : "Appearance"} className={SEG_TRACK}>
              {(["light", "dark", "system"] as const).map((t) => (
                <ToggleGroupItem key={t} value={t} className={cn(SEG_ITEM, "whitespace-nowrap")}>
                  {zh ? { light: "浅色", dark: "深色", system: "跟随系统" }[t] : { light: "Light", dark: "Dark", system: "System" }[t]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
          <Row title={zh ? "语言 / Language" : "Language"} description={zh ? "切换应用界面的显示语言。Ask 本身支持用任意语言直接提问。" : "Switch the app interface between English and Chinese. Ask replies in whichever language you write in."}>
            <ToggleGroup type="single" value={lang} onValueChange={(v) => v && setLang(v as "en" | "zh")} aria-label={zh ? "语言" : "Language"} className={SEG_TRACK}>
              <ToggleGroupItem value="en" className={SEG_ITEM}>English</ToggleGroupItem>
              <ToggleGroupItem value="zh" className={SEG_ITEM}>中文</ToggleGroupItem>
            </ToggleGroup>
          </Row>
        </Group>

        {(onPrivacy || onPaycheck || onPlanner) && (
          <Group title={zh ? "工具与数据" : "Tools & data"}>
            {onPaycheck && <LinkRow icon={HandCoins} onClick={onPaycheck} title={zh ? "安全垫与税" : "Cushion & taxes"} description={zh ? "调整先留出多少，剩下的才算能放心花。" : "Change what is set aside before anything counts as safe to spend."} />}
            {onPlanner && <LinkRow icon={Compass} onClick={onPlanner} title={zh ? "规划" : "Plan"} description={zh ? "闲钱放哪里更值，先还哪笔债最省利息。" : "Where idle cash earns more, and which debt to pay first."} />}
            {onPrivacy && <LinkRow icon={ShieldCheck} onClick={onPrivacy} title={zh ? "隐私与数据" : "Privacy & data"} description={zh ? `${BRAND} 读取什么、保留什么，以及已连接的银行。` : `What ${BRAND} reads, what it keeps, and your linked banks.`} />}
          </Group>
        )}

        <Group
          title={zh ? "跨境账单导入" : "Cross-border bill imports"}
          description={zh ? "支持微信（.xlsx）与支付宝（.csv）账单解析、自动剥离中性转账并载入完整交互式账本。" : "Parse WeChat Pay (.xlsx) and Alipay (.csv) bills, separate neutral transfers, and open in the full interactive ledger."}
        >
          <WechatImport onLoadOverview={onLoadOverview} />
        </Group>

        {m && (
          <Group title={zh ? "规则" : "Rules"} description={zh ? "名称里包含这段文字的交易，过去和以后的都会按规则处理。在任意一笔交易里都能新建规则。" : "Applied to every past and future transaction whose name contains the text. Create one from any transaction."}>
            {d.prefs?.rules.length ? (
              <ul className="divide-y divide-border">
                {d.prefs.rules.map((r, i) => (
                  <li key={r.match} className="flex items-center gap-3 py-2 pl-5 pr-3 text-sm sm:py-2.5">
                    {zh
                      ? <span className="min-w-0 flex-1 leading-relaxed text-muted-foreground">名称包含 <b className="font-medium text-foreground">“{r.match}”</b>{r.merchant && <> → 显示为 <b className="font-medium text-foreground">{r.merchant}</b></>}{r.category && <> → 归入 <b className="font-medium text-foreground">{catName(CATEGORY_LABELS[r.category] ?? r.category, zh)}</b></>}</span>
                      : <span className="min-w-0 flex-1 leading-relaxed text-muted-foreground">Names containing <b className="font-medium text-foreground">“{r.match}”</b>{r.merchant && <> → shown as <b className="font-medium text-foreground">{r.merchant}</b></>}{r.category && <> → filed under <b className="font-medium text-foreground">{CATEGORY_LABELS[r.category] ?? r.category}</b></>}</span>}
                    <Button variant="ghost" size="icon-sm" className={ICON_BTN} aria-label={zh ? `删除规则 ${r.match}` : `Delete rule ${r.match}`} onClick={() => onPrefs({ remove_rule: i })}><X /></Button>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-4 text-sm text-muted-foreground">{zh ? "还没有规则。" : "No rules yet."}</p>}
          </Group>
        )}

        <MemoryCard zh={zh} memory={memory} onForgetMemory={onForgetMemory} onEditMemory={onEditMemory} signedIn={!!signedIn} />

        {/* DataCheck brings its own card; these overrides only give it the page's radius, shadow and padding. */}
        <div className="[&_[data-slot=card]]:rounded-[20px] [&_[data-slot=card]]:py-5 [&_[data-slot=card]]:ring-0 [&_[data-slot=card]]:[--card-spacing:--spacing(5)] [&_[data-slot=card]]:[box-shadow:var(--shadow-card)]">
          <DataCheck d={d} zh={zh} />
        </div>

        {signedIn && (
          <section aria-label={zh ? "退出与删除" : "Sign out and delete"} className="surface divide-y divide-border overflow-hidden">
            <Row title={zh ? "退出登录" : "Sign out"} description={zh ? "只退出这台设备。你的账户和已连接的银行都还在。" : "Signs out this device only. Your account and linked banks stay as they are."}>
              <Button variant="outline" className={CTL} onClick={onSignOut}><LogOut />{zh ? "退出登录" : "Sign out"}</Button>
            </Row>
            {m && (
              <Row
                title={<span className="text-negative">{zh ? "删除账户" : "Delete account"}</span>}
                description={zh ? "删除账户、交易、规则、目标和提醒，并要求 Plaid 撤销所有银行连接。此操作无法撤销。" : "Erases your account, transactions, rules, goals and alerts, and asks Plaid to revoke each connection. This can't be undone."}
                below={confirm}
              >
                {confirm
                  ? <>
                      <Button variant="destructive" className={CTL} onClick={async () => { try { const r = await postJson<{ plaid_unconfirmed?: string[] }>("/api/me", {}, "DELETE"); onDeleted(r.plaid_unconfirmed ?? []); } catch (e) { setError(e as ApiError); } }}>{zh ? "确定，全部删除" : "Yes, delete everything"}</Button>
                      <Button variant="ghost" className={CTL} onClick={() => setConfirm(false)}>{zh ? "保留我的账户" : "Keep my account"}</Button>
                    </>
                  : <Button variant="outline" className={cn(CTL, "text-negative hover:text-negative")} onClick={() => setConfirm(true)}>{zh ? "删除我的账户" : "Delete my account"}</Button>}
              </Row>
            )}
          </section>
        )}
      <Dialog open={briefOpen} onOpenChange={setBriefOpen}>
        <DialogContent data-testid="cfo-brief-dialog" className="max-w-xl overflow-hidden rounded-[24px] p-0">
          <DialogHeader className="border-b px-5 py-4 text-left">
            <DialogTitle className="text-[15px] font-semibold">
              {brief?.subject || (zh ? "周一 30 秒财务简报" : "Monday 30-second CFO brief")}
            </DialogTitle>
          </DialogHeader>
          {brief && (
            <iframe
              title={zh ? "周一 CFO 简报邮件预览" : "Monday CFO brief email preview"}
              sandbox=""
              srcDoc={brief.html}
              className="h-[520px] w-full border-0 bg-background"
            />
          )}
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}

/** A titled group: a small heading over one card whose rows are divided by hairlines. */
function Group({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {description && <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
      <div className="surface mt-3 divide-y divide-border overflow-hidden">{children}</div>
    </section>
  );
}

/** A settings row: what it is and what it means on the left, its control on the right (under the text on a phone, or when `below`). */
function Row({ title, description, note, below, children }: { title: React.ReactNode; description?: React.ReactNode; note?: React.ReactNode; below?: boolean | null; children?: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-3 px-5 py-4", !below && "sm:flex-row sm:items-center sm:justify-between sm:gap-8")}>
      <div className="min-w-0">
        <p className="text-[15px] font-medium">{title}</p>
        {description && <p className="mt-0.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
        {note && <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{note}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** A row that goes somewhere else in the app. */
function LinkRow({ icon: Icon, title, description, onClick }: { icon: LucideIcon; title: string; description: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex w-full items-center gap-3.5 px-5 py-4 text-left transition-colors hover:bg-[var(--recessed)]">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--tab-active)] text-[var(--acc)]"><Icon className="size-[18px]" strokeWidth={1.5} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{description}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
    </button>
  );
}

function Status({ tone, children }: { tone: "positive"; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
      <span className={cn("size-1.5 shrink-0 rounded-full", tone === "positive" && "bg-positive")} aria-hidden="true" />{children}
    </span>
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
    <Group
      title={zh ? `${BRAND} 记住的事` : `What ${BRAND} remembers`}
      description={zh
        ? "这里只有你亲口让它记住的事，每一条都先经你确认才保存。这些事实帮助 Ask 更贴合你，但从不参与任何金额计算。"
        : "Only what you asked it to keep. Each one is saved after you confirm it. These facts help Ask fit you better; they never change a figure."}
    >
      {items.length === 0
        ? (
          <div className="space-y-1 px-5 py-4">
            <p className="text-sm text-muted-foreground">{zh ? "还没有记住任何事。在 Ask 里说“记住……”，它会先给你看再存。" : "Nothing remembered yet. Say “remember…” in Ask and it shows you before saving."}</p>
            {!signedIn && <p className="text-[13px] text-muted-foreground">{zh ? "作为访客，记忆只留在这台设备上；注册后跨设备同步。" : "As a visitor, memory stays on this device; signing up syncs it everywhere."}</p>}
          </div>
        )
        : (
            <ul className="divide-y divide-border">
              {items.map((f) => (
                <li key={f.id} className="flex items-center gap-1 py-2 pl-5 pr-3 text-sm sm:py-2.5">
                  {editing === f.id ? (
                    <>
                      <input
                        aria-label={zh ? "修改这条记忆" : "Edit this memory"}
                        className="mr-2 h-10 min-w-0 flex-1 rounded-[10px] border border-input bg-background px-3 text-sm outline-none focus-visible:border-foreground sm:h-9"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && draft.trim() && onEditMemory) { onEditMemory(f.id, draft.trim()); setEditing(null); } if (e.key === "Escape") setEditing(null); }}
                        autoFocus
                      />
                      <Button variant="ghost" size="icon-sm" className={ICON_BTN} aria-label={zh ? "保存" : "Save"} onClick={() => { if (draft.trim() && onEditMemory) { onEditMemory(f.id, draft.trim()); setEditing(null); } }}><Check /></Button>
                      <Button variant="ghost" size="icon-sm" className={ICON_BTN} aria-label={zh ? "取消" : "Cancel"} onClick={() => setEditing(null)}><X /></Button>
                    </>
                  ) : (
                    <>
                      <span className="mr-2 min-w-0 flex-1 leading-relaxed">{f.text}</span>
                      {onEditMemory && <Button variant="ghost" size="icon-sm" className={ICON_BTN} aria-label={zh ? `编辑「${f.text}」` : `Edit “${f.text}”`} onClick={() => { setEditing(f.id); setDraft(f.text); }}><Pencil /></Button>}
                      {onForgetMemory && <Button variant="ghost" size="icon-sm" className={ICON_BTN} aria-label={zh ? `删除「${f.text}」` : `Delete “${f.text}”`} onClick={() => onForgetMemory(f.id)}><X /></Button>}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
    </Group>
  );
}
