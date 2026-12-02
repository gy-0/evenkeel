import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import MonthCloseExcerpt from "@/components/MonthCloseExcerpt";
import {
  Check, ChevronDown, EyeOff, Loader2, Lock, ShieldCheck, Trash2, X,
} from "lucide-react";
import { getJson, type ApiError, type Member, type Persona, type PlaidStatus } from "@/api";
import { BRAND, SUPPORT_EMAIL } from "@/brand";
import { Brand } from "@/components/Brand";
import BrandHeroCard from "@/components/BrandHeroCard";
import ErrorBanner, { Notice } from "@/components/ErrorBanner";
import { Button } from "@/components/ui/button";
import BankStatementPreview from "@/components/BankStatementPreview";
import SilkRibbon from "@/components/SilkRibbon";
import AskDemo, { type Phase } from "@/components/AskDemo";
import AskAurora from "@/components/AskAurora";
import { HoverArrow } from "@/components/motion";
import SafeCalculator from "@/components/FreeTools";
import { COPY, type Lang } from "@/copy";
import { setAppLang, getAppLang } from "@/i18n";
import { isDark } from "@/theme";
import { cn } from "@/lib/utils";

const DEMO_IDS = ["maya", "diego", "priya", "sam"];
// The scroll theater is its own chunk: the hero paints without it, and its stage carries a still poster until the shader starts.
const LandingScene = lazy(() => import("@/components/LandingScene"));

const direction = import.meta.env.VITE_BRAND_DIRECTION;
const DIRECTION = direction === "nocturne" || direction === "spectrum" ? direction : "aurora";
const LINE = "border-border";

function subscribeTheme(onChange: () => void) {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener("change", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    query.removeEventListener("change", onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Public entry points: a colour-led hero, then proof, then the product story. */
export default function Welcome(p: {
  linked: number; onResume: () => void; onForget: () => void; personas: Persona[]; plaid: PlaidStatus | null; busy: string | null; error: ApiError | null;
  onDismiss: () => void; onDemo: (id: string) => void; onLink: () => void; onSandbox: (id: string, name: string) => void; onCsv: (t: string) => void;
  member: Member | null; accountsOn: boolean; onPricing: (intent: "checkout" | "interest") => void; onSignIn: () => void; onSignUp: () => void; onSignOut: () => void;
}) {
  const useDarkPalette = useSyncExternalStore(subscribeTheme, isDark, () => false);
  const [lang, setLang] = useState<Lang>(getAppLang);
  const c = COPY[lang];
  const zh = lang === "zh";
  useEffect(() => {
    setAppLang(lang);   // the landing page and the app share one saved choice
  }, [lang]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pendingDemo, setPendingDemo] = useState<string | null>(null);
  useEffect(() => { if (!p.busy) setPendingDemo(null); }, [p.busy]);
  const readFile = (f: File | undefined) => {
    setFileError(null);
    if (!f) return;
    if (f.size === 0) return setFileError(c.demos.empty);
    if (f.size > 2_000_000) return setFileError(c.demos.big);
    f.text().then(p.onCsv);
  };
  const canLink = !!p.plaid?.enabled && (p.accountsOn || !!p.member);
  const demo = (id = "maya") => { setPendingDemo(id); p.onDemo(id); };
  const demoIds = p.personas.length ? p.personas.map((x) => x.id) : DEMO_IDS;
  const switchLang = () => {
    const next = zh ? "en" : "zh";
    setLang(next);
    setAppLang(next);
    window.history.replaceState(null, "", next === "zh" ? "/zh" : "/");
  };
  // Plus is only offered for sale when checkout really works; until then the page says so plainly.
  const [plusLive, setPlusLive] = useState(false);
  useEffect(() => { getJson<{ enabled: boolean }>("/api/billing/status").then((b) => setPlusLive(!!b.enabled)).catch(() => {}); }, []);

  // The Ask stage's light follows the demo: bright while it thinks, calm once the answer is read.
  const [askEnergy, setAskEnergy] = useState(0.15);
  const onAskPhase = useCallback((ph: Phase) => setAskEnergy(ph === "thinking" ? 1 : ph === "answer" ? 0.55 : 0.15), []);

  const display = zh ? "font-semibold tracking-[-0.01em]" : "tracking-[-0.015em]";
  const hero = zh
    ? {
        eyebrow: "每一家银行，都在一处。",
        line1: "所有的钱，",
        em: "都在一处。",
        sub: "每一家银行、信用卡、贷款和投资，汇总在一个屏幕上。一个余额、一份流水，不用再挨家登录银行的 App。",
        connect: c.hero.connect, demo: c.hero.demo, opening: c.hero.opening,
        meta: ["两家银行免费", "通过 Plaid 只读", "美国和加拿大"],
        more: "换一个演示家庭：", csv: "导入 CSV",
        proofKicker: "账户明细",
        proofH: "每个数字，都能追回银行流水。",
        proofP: "连接之后看到的就是这张对账单：按账户列余额，按日期列每一笔，不同货币不硬凑成一个总数。",
        proofList: ["只读权限，不能转账或付款", "银行密码只交给银行或 Plaid", "随时移除银行，或删除账户"],
      }
    : {
        eyebrow: "Every bank. One place.",
        line1: "All your money,",
        em: "in one place.",
        sub: "See every bank, card, loan and investment in one screen. One balance and one transaction list, instead of logging into five different bank apps.",
        connect: c.hero.connect, demo: c.hero.demo, opening: c.hero.opening,
        meta: ["Free for 2 banks", "Read-only via Plaid", "US and Canada"],
        more: "More demo households:", csv: "import a CSV",
        proofKicker: "Account activity",
        proofH: "Follow the money back to your accounts.",
        proofP: "Compare balances and filter transactions by bank. Each amount stays in its original currency.",
        proofList: ["Read-only access. Nothing can move money.", "Your bank login never reaches us.", "Remove a bank or delete your account anytime."],
      };

  return (
    <div data-brand={DIRECTION} className={cn("brand-shell min-h-dvh overflow-x-clip bg-background text-foreground", useDarkPalette && "dark", zh && "lang-zh")}>
      <header className="sticky top-0 z-50 border-b border-border/70 bg-background/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-8">
          <a href={zh ? "/zh" : "/"} aria-label={BRAND}><Brand /></a>
          <nav className="hidden items-center gap-7 text-[13.5px] font-medium text-muted-foreground md:flex">
            <a href="#product" className="transition-colors hover:text-foreground">{c.nav.how}</a>
            <a href={lang === "zh" ? "/zh/cards" : "/cards"} className="transition-colors hover:text-foreground">{c.nav.cards}</a>
            <a href="#security" className="transition-colors hover:text-foreground">{c.nav.security}</a>
            <a href="#pricing" className="transition-colors hover:text-foreground">{c.nav.pricing}</a>
            <a href="#faq" className="transition-colors hover:text-foreground">{c.nav.faq}</a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={switchLang} aria-label={zh ? "Switch to English" : "切换到中文"}>{c.nav.other}</Button>
            {p.accountsOn && (p.member
              ? <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={p.onSignOut}>{c.nav.signOut}</Button>
              : <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={p.onSignIn}>{c.nav.signIn}</Button>)}
            <Button size="sm" className="hidden h-9 rounded-full px-4 sm:inline-flex" disabled={!!p.busy || !canLink} onClick={p.onLink}>
              {p.busy ? <Loader2 className="size-3.5 animate-spin" /> : null}{c.nav.connect}{!p.busy && <HoverArrow />}
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero: the ribbon is the brand; the card is the answer. */}
        <section className="brand-hero relative overflow-hidden">
          <div className="hero-ribbon" aria-hidden="true">
            <SilkRibbon palette={DIRECTION} speed={DIRECTION === "nocturne" ? 0.72 : 0.9} tilt={DIRECTION === "spectrum" ? 0.36 : 0.52} />
          </div>
          <div className="hero-copy relative z-10 mx-auto max-w-[1240px] px-5 pb-16 pt-12 sm:px-8 sm:pt-16 lg:pb-24 lg:pt-20">
            <div className="grid items-center gap-12 lg:grid-cols-[1.04fr_0.96fr] lg:gap-10">
              <div className="max-w-[40rem]">
                <p className="hero-eyebrow">
                  <ShieldCheck className="size-3.5 text-brand" aria-hidden="true" />
                  {hero.eyebrow}
                </p>
                <h1 className="hero-h1 mt-6 text-foreground">
                  {hero.line1}
                  {!zh && <>{" "}<br /></>}
                  <span className={DIRECTION === "spectrum" ? "hero-em" : "brand-gradient-text"}>{hero.em}</span>
                </h1>
                <p className="mt-6 max-w-[34rem] text-[17px] leading-[1.6] text-muted-foreground sm:text-[18px]">{hero.sub}</p>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {canLink && (
                    // A button keeps its own label while something else loads: the sentence about what is loading lives in
                    // the status line below, so no button ever grows past the screen.
                    <Button size="lg" className="brand-cta h-12 rounded-full px-6 text-[15px]" disabled={!!p.busy} onClick={p.onLink}>
                      {hero.connect}<span className="inline-flex w-4 justify-center">{p.busy && !pendingDemo ? <Loader2 className="size-4 animate-spin" /> : <HoverArrow />}</span>
                    </Button>
                  )}
                  <Button size="lg" variant={canLink ? "outline" : "default"} className={cn("h-12 rounded-full px-6 text-[15px]", !canLink && "brand-cta")} disabled={!!p.busy} onClick={() => demo()}>
                    {hero.demo}<span className="inline-flex w-4 justify-center">{pendingDemo === "maya" ? <Loader2 className="size-4 animate-spin" /> : <HoverArrow />}</span>
                  </Button>
                  {!canLink && <Button size="lg" variant="outline" className="h-12 rounded-full px-6" disabled>{hero.connect}</Button>}
                </div>
                {p.plaid && !canLink && <p className="mt-3 text-xs text-muted-foreground">{c.hero.off}</p>}

                <ul className="mt-7 hidden flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] font-medium text-muted-foreground sm:flex">
                  {hero.meta.map((m) => (
                    <li key={m} className="flex items-center gap-1.5"><Check className="size-3.5 text-brand" strokeWidth={2.6} />{m}</li>
                  ))}
                </ul>

                <p className="mt-5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-muted-foreground">
                  <span>{hero.more}</span>
                  {demoIds.map((id, i) => (
                    <span key={id} className="flex items-center gap-1.5">
                      {i > 0 && <span aria-hidden="true" className="text-border">·</span>}
                      <button type="button" disabled={!!p.busy} onClick={() => demo(id)}
                        className="font-semibold text-foreground underline decoration-foreground/20 underline-offset-4 transition-colors hover:decoration-brand disabled:opacity-60">
                        {c.hero.names[id] ?? p.personas.find((x) => x.id === id)?.name ?? id}
                      </button>
                      {pendingDemo === id && id !== "maya" && <Loader2 className="size-3 animate-spin" />}
                    </span>
                  ))}
                  <span aria-hidden="true" className="text-border">·</span>
                  <span>{c.hero.or}</span>
                  <button type="button" disabled={!!p.busy} onClick={() => fileRef.current?.click()} className="font-semibold text-foreground underline decoration-foreground/20 underline-offset-4 transition-colors hover:decoration-brand disabled:opacity-60">{hero.csv}</button>
                  <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
                </p>

                <div className="mt-5 max-w-lg space-y-3 empty:hidden">
                  {p.member && <Notice>{c.hero.signedIn(p.member.name)}</Notice>}
                  {p.busy && <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />{p.busy}</p>}
                  {p.error && <ErrorBanner error={p.error} onDismiss={p.onDismiss} />}
                  {fileError && <p className="text-sm text-destructive" role="alert">{fileError}</p>}
                  {p.linked > 0 && (
                    <Notice action={<span className="flex shrink-0 gap-2"><Button size="sm" disabled={!!p.busy} onClick={p.onResume}>{c.hero.open}</Button><Button size="sm" variant="ghost" disabled={!!p.busy} onClick={p.onForget}>{c.hero.forget}</Button></span>}>{c.hero.linked(p.linked)}</Notice>
                  )}
                </div>
              </div>

              <div className="relative lg:self-end lg:pl-4">
                <div className="pointer-events-none absolute left-1/2 top-1/2 -z-0 size-[30rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_oklch,var(--brand)_28%,transparent),transparent_66%)] blur-2xl" aria-hidden="true" />
                <BrandHeroCard lang={lang} />
              </div>
            </div>
          </div>
        </section>

        <Suspense fallback={<div className="h-[300svh]" aria-hidden="true" />}>
          <LandingScene lang={lang} />
        </Suspense>

        {/* Ask: the question a balance cannot answer. This is the front-end demo again, not a live API call. */}
        <section id="ask-demo" data-ask-stage className="ask-stage dark relative isolate scroll-mt-20 overflow-hidden text-white">
          <AskAurora energy={askEnergy} className="absolute inset-0 -z-10" />
          <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:py-28">
            <div>
              <p className="flex items-center gap-2.5 text-sm font-medium text-white/80">
                <span className={cn("ai-orb size-5", askEnergy > 0.5 && "is-thinking")} aria-hidden="true" />Ask {BRAND}
              </p>
              <h2 className={cn("mt-5 font-display leading-[1.02] tracking-[-0.035em] text-white", display, zh ? "text-[30px] sm:text-[46px] lg:text-[44px] xl:text-[50px]" : "text-[40px] sm:text-[52px] lg:text-[48px] xl:text-[54px]")}>
                {zh
                  ? <>不是“有没有这笔钱？”<span className="mt-1 block"><span className="text-white/45">关键是</span><span className="ask-should whitespace-nowrap">“该不该花？”</span></span></>
                  : <>Not “do I have the money?”<span className="mt-1 block"><span className="text-white/45">You can see that. </span><span className="ask-should whitespace-nowrap">“Should I?”</span></span></>}
              </h2>
              <p className="mt-6 max-w-[30rem] text-[16.5px] leading-relaxed text-white/75">
                {zh
                  ? <>用你自己的话问，用你自己的语言。{BRAND} 会把问题放到你的收入、平时的花法、即将到期的账单和债务成本里，给你一个明确的判断和理由。</>
                  : <>Ask in your own words, in your own language. {BRAND} weighs it against what you earn, how you usually spend, what's due and what your debt costs, then gives you a straight call and the reasoning behind it.</>}
              </p>
              <p className="mt-4 max-w-[30rem] text-[14.5px] leading-relaxed text-white/50">
                {zh
                  ? "这段对话来自 Maya 演示家庭的同一份账本，答案是算出来的，不是写好的宣传语。"
                  : "The conversation here comes from the Maya demo household's own ledger. The answers are calculated, not campaign copy."}
              </p>
              <div className="mt-8 flex flex-wrap gap-2">
                {(zh ? ["这个月还能出去吃几顿？", "先还卡还是先存钱？", "能换车吗？"] : ["Can I take a week off?", "Pay the card or save first?", "Is my rent too high?"]).map((s) => (
                  <span key={s} className="rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-[13px] text-white/75 backdrop-blur">{s}</span>
                ))}
              </div>
            </div>
            <AskDemo zh={zh} night onPhase={onAskPhase} className="mx-auto w-full max-w-[560px]" />
          </div>
        </section>

        {/* Second screen: the statement is evidence now, not the opening image. */}
        <section id="proof" className="relative scroll-mt-20">
          <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 py-9 sm:px-8 lg:grid-cols-[0.78fr_1.22fr] lg:gap-16 lg:py-12">
            <div>
              <p className="section-kicker">{hero.proofKicker}</p>
              <h2 className="mt-4 max-w-[24rem] font-display text-[38px] font-normal leading-[1.02] tracking-[-0.045em] sm:text-[42px]">{hero.proofH}</h2>
              <p className="mt-5 max-w-[28rem] text-[15.5px] leading-relaxed text-muted-foreground">{hero.proofP}</p>
              <ul className="mt-6 space-y-3">
                {hero.proofList.map((x) => (
                  <li key={x} className="flex items-start gap-2.5 text-[14px] text-muted-foreground">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink"><Check className="size-3" strokeWidth={3} /></span>{x}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative">
              <div className="pointer-events-none absolute -inset-6 -z-10 rounded-[32px] bg-[radial-gradient(70%_70%_at_80%_20%,color-mix(in_oklch,var(--brand)_16%,transparent),transparent_70%)] blur-xl" aria-hidden="true" />
              <BankStatementPreview c={c.preview} lang={lang} />
            </div>
          </div>
        </section>

        {/* 2. How it works */}
        <section id="product" className={cn("scroll-mt-16 border-t", LINE)}>
          <div className={cn("mx-auto grid max-w-6xl gap-6 border-x px-5 py-8 sm:px-8 lg:grid-cols-[0.62fr_3fr] lg:gap-10 lg:py-12", LINE)}>
            <h2 className={cn("font-display text-[32px] leading-[1.05] sm:text-[38px]", display)}>{c.how.h}</h2>
            <ol className="grid gap-5 sm:grid-cols-3 sm:gap-8">
              {c.how.steps.map(([t, b], i) => (
                <li key={t} className="grid grid-cols-[auto_1fr] gap-x-3 sm:block sm:pr-2">
                  <span className="tnum row-span-2 flex size-7 items-center justify-center rounded-full text-[13px] font-medium text-foreground ring-1 ring-foreground/20">{i + 1}</span>
                  <p className="text-[17px] font-medium sm:mt-3">{t}</p>
                  <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{b}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <details id="calculator" className="group mx-auto max-w-6xl scroll-mt-16 border-x border-t border-border px-5 py-4 sm:px-8">
          <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3 font-medium">{c.calc.h}<ChevronDown className="size-4 group-open:rotate-180" /></summary>
          <SafeCalculator heading={<p className="mb-6 mt-2 text-muted-foreground">{c.calc.p}</p>} c={c.calc} onCta={canLink ? p.onLink : () => demo()} ctaLabel={canLink ? c.calc.connect : c.calc.demo} />
        </details>

        <section id="security" className={cn("scroll-mt-16 border-t", LINE)}>
          <div className={cn("mx-auto grid max-w-6xl gap-8 border-x px-5 py-9 sm:px-8 lg:grid-cols-[1fr_1.35fr] lg:gap-14 lg:py-12", LINE)}>
            <div>
              <h2 className={cn("font-display text-[34px] leading-[1.05] sm:text-[44px]", display)}>{c.trust.h}</h2>
              <div className="mt-6 grid grid-cols-2 gap-6 text-sm">
                <div>
                  <p className="font-medium">{c.trust.canH}</p>
                  <ul className="mt-2.5 space-y-2 text-muted-foreground">{c.trust.can.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-foreground" strokeWidth={2.2} />{x}</li>)}</ul>
                </div>
                <div>
                  <p className="font-medium">{c.trust.cantH}</p>
                  <ul className="mt-2.5 space-y-2 text-muted-foreground">{c.trust.cant.map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-muted-foreground/70" />{x}</li>)}</ul>
                </div>
              </div>
              <p className="mt-7 text-sm text-muted-foreground">{c.trust.contact} <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">{SUPPORT_EMAIL}</a></p>
            </div>
            <ul className="surface grid grid-cols-1 overflow-hidden sm:grid-cols-2">
              {c.trust.items.map(([t, b], i) => {
                const Icon = [Lock, EyeOff, ShieldCheck, Trash2][i];
                return (
                  <li key={t} className={cn("p-5 sm:p-6", i > 0 && "border-t border-border", i === 1 && "sm:border-t-0", i % 2 === 1 && "sm:border-l")}>
                    <Icon className="size-5 text-foreground" strokeWidth={1.75} />
                    <p className="mt-3 font-medium">{t}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{b}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* 6. Pricing */}
        <section id="pricing" className={cn("scroll-mt-16 border-t", LINE)}>
          <div className={cn("mx-auto grid max-w-6xl gap-6 border-x px-5 py-9 sm:px-8 lg:grid-cols-[0.62fr_2fr] lg:gap-10 lg:py-12", LINE)}>
            <div>
              <h2 className={cn("font-display text-[34px] leading-[1.05] sm:text-[44px]", display)}>{c.pricing.h}</h2>
              <p className="mt-3 max-w-xl text-muted-foreground">{c.pricing.p}</p>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground" data-testid="pricing-note">{plusLive ? c.pricing.cancel : c.pricing.soonNote}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {[c.pricing.free, c.pricing.plus].map((plan, k) => {
                const hi = k === 1;
                return (
                  <div key={plan.name} className={cn("surface flex flex-col p-5 sm:p-7", hi && "shadow-[0_0_0_1.5px_var(--foreground),0_16px_40px_-20px_oklch(0.2_0.006_70/0.3)]")}>
                    <p className="flex items-center justify-between text-sm font-medium">{plan.name}
                      {hi && !plusLive && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{c.pricing.soon}</span>}
                    </p>
                    <p className="mt-2"><span className="figure text-4xl sm:text-5xl">{plan.price}</span> <span className="text-sm text-muted-foreground">{plan.note}</span></p>
                    <ul className="mt-5 flex-1 space-y-2 border-t pt-5 text-sm sm:text-[15px]">
                      {plan.items.map((it) => <li key={it} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-foreground" strokeWidth={2.2} />{it}</li>)}
                    </ul>
                    {p.accountsOn && !p.member && (!hi || plusLive) && (
                      <Button className="mt-6 h-10 rounded-full" variant={hi ? "default" : "outline"} onClick={hi ? () => p.onPricing("checkout") : p.onSignUp}>
                        {hi ? c.pricing.get : c.pricing.start}
                      </Button>
                    )}
                    {p.accountsOn && !p.member && hi && !plusLive && (
                      // The pricing dead end is where the highest-intent visitors stand. A button that does nothing
                      // loses them; this one starts the free account that is the launch list's front door.
                      <Button className="mt-6 h-10 rounded-full" variant="outline" data-testid="pricing-tellme" onClick={() => p.onPricing("interest")}>
                        {c.pricing.tellme}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
            <MonthCloseExcerpt lang={lang} />
          </div>
        </section>

        {/* 7. FAQ */}
        <section id="faq" className={cn("scroll-mt-16 border-t bg-muted/50", LINE)}>
          <div className={cn("mx-auto grid max-w-6xl gap-6 border-x px-5 py-9 sm:px-8 lg:grid-cols-[1fr_1.6fr] lg:py-12", LINE)}>
            <h2 className={cn("font-display text-[34px] leading-[1.02] sm:text-[44px]", display)}>{c.faq.h}</h2>
            <div className="surface divide-y divide-border">
              {c.faq.items.map(([q, a], i) => (
                <details key={q} className="group px-5 py-3.5" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium marker:hidden">{q}<ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" /></summary>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className={cn("border-t", LINE)}>
        <div className={cn("mx-auto grid max-w-6xl grid-cols-2 gap-8 border-x px-5 py-10 text-sm sm:px-8 md:grid-cols-5", LINE)}>
          <div className="col-span-2">
            <Brand />
            <p className="mt-3 max-w-xs text-muted-foreground">{c.footer.blurb}</p>
          </div>
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.product}</p><a href="#product" className="block hover:text-foreground">{c.nav.how}</a><a href="#pricing" className="block hover:text-foreground">{c.nav.pricing}</a><a href="#faq" className="block hover:text-foreground">{c.nav.faq}</a></div>
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.explore}</p><button type="button" disabled={!!p.busy} onClick={() => demo()} className="block hover:text-foreground">{c.footer.demo}</button><a href={lang === "zh" ? "/zh/cards" : "/cards"} className="block hover:text-foreground">{c.nav.cards}</a></div>
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.legal}</p><a href={zh ? "/zh/privacy" : "/privacy"} className="block hover:text-foreground">{c.footer.privacy}</a><a href={zh ? "/zh/terms" : "/terms"} className="block hover:text-foreground">{c.footer.terms}</a><a href={`mailto:${SUPPORT_EMAIL}`} className="block hover:text-foreground">{c.footer.contact}</a></div>
        </div>
      </footer>
    </div>
  );
}
