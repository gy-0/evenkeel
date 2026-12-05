import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Tilt from "react-parallax-tilt";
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
  const [askActiveIdx, setAskActiveIdx] = useState(0);
  const [askPick, setAskPick] = useState<{ index: number; seq: number } | null>(null);
  const onAskPhase = useCallback((ph: Phase) => setAskEnergy(ph === "thinking" ? 1 : ph === "answer" ? 0.55 : 0.15), []);
  const pickAskPrompt = (index: number) => setAskPick((prev) => ({ index, seq: (prev?.seq ?? 0) + 1 }));

  const hero = zh
    ? {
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
      <header className="dusk-header sticky top-0 z-50 backdrop-blur-xl">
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
        {/* Hero: Dusk atmospheric valley photograph with luminous fog scrim + smoked-glass live ledger card. */}
        <section className="brand-hero dusk-hero relative flex min-h-[650px] items-center overflow-hidden">
          <img
            src="/hero-dusk.jpg"
            alt=""
            aria-hidden="true"
            className="dusk-hero-photo pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-center"
          />
          <div className="dusk-hero-scrim pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="hero-copy relative z-10 mx-auto w-full max-w-[1240px] px-5 py-12 sm:px-8 sm:py-14 lg:py-16">
            <div className="grid items-center gap-12 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14">
              <div className="max-w-[36rem]">
                <h1 className="hero-h1 text-[var(--dusk-ink)]">
                  {hero.line1}
                  {!zh && <>{" "}<br /></>}
                  <span>{hero.em}</span>
                </h1>
                <p className="mt-5 max-w-[31rem] text-[17px] leading-[1.58] text-[var(--dusk-muted)] sm:text-[18px]">{hero.sub}</p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  {canLink && (
                    // A button keeps its own label while something else loads: the sentence about what is loading lives in
                    // the status line below, so no button ever grows past the screen.
                    <Button size="lg" className="brand-cta dusk-cta h-12 rounded-full px-6 text-[15px]" disabled={!!p.busy} onClick={p.onLink}>
                      {hero.connect}<span className="inline-flex w-4 justify-center">{p.busy && !pendingDemo ? <Loader2 className="size-4 animate-spin" /> : <HoverArrow />}</span>
                    </Button>
                  )}
                  <Button size="lg" variant={canLink ? "outline" : "default"} className={cn("h-12 rounded-full px-6 text-[15px]", canLink ? "dusk-ghost" : "brand-cta dusk-cta")} disabled={!!p.busy} onClick={() => demo()}>
                    {hero.demo}<span className="inline-flex w-4 justify-center">{pendingDemo === "maya" ? <Loader2 className="size-4 animate-spin" /> : <HoverArrow />}</span>
                  </Button>
                  {!canLink && <Button size="lg" variant="outline" className="dusk-ghost h-12 rounded-full px-6" disabled>{hero.connect}</Button>}
                </div>
                {p.plaid && !canLink && <p className="mt-3 text-xs text-[var(--dusk-muted)]/85">{c.hero.off}</p>}

                <ul className="mt-6 hidden flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] font-medium text-[var(--dusk-muted)] sm:flex">
                  {hero.meta.map((m) => (
                    <li key={m} className="flex items-center gap-1.5"><Check className="size-3.5 text-[var(--dusk-ink)]" strokeWidth={2.4} />{m}</li>
                  ))}
                </ul>

                <p className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-[var(--dusk-muted)]">
                  <span>{hero.more}</span>
                  {demoIds.map((id, i) => (
                    <span key={id} className="flex items-center gap-1.5">
                      {i > 0 && <span aria-hidden="true" className="opacity-40">·</span>}
                      <button type="button" disabled={!!p.busy} onClick={() => demo(id)}
                        className="font-semibold text-[var(--dusk-ink)] underline decoration-current/30 underline-offset-4 transition-colors hover:decoration-current disabled:opacity-60">
                        {c.hero.names[id] ?? p.personas.find((x) => x.id === id)?.name ?? id}
                      </button>
                      {pendingDemo === id && id !== "maya" && <Loader2 className="size-3 animate-spin" />}
                    </span>
                  ))}
                  <span aria-hidden="true" className="opacity-40">·</span>
                  <span>{c.hero.or}</span>
                  <button type="button" disabled={!!p.busy} onClick={() => fileRef.current?.click()} className="font-semibold text-[var(--dusk-ink)] underline decoration-current/30 underline-offset-4 transition-colors hover:decoration-current disabled:opacity-60">{hero.csv}</button>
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
              <h2 className={cn("mt-5 font-display type-section text-white", zh && "font-semibold")}>
                {zh
                  ? <>不是“有没有这笔钱？”<span className="mt-1 block"><span className="text-white/45">关键是</span><span className="ask-should whitespace-nowrap">“该不该花？”</span></span></>
                  : <>Not “do I have the money?”<span className="mt-1 block"><span className="text-white/45">You can see that. </span><span className="ask-should whitespace-nowrap">“Should I?”</span></span></>}
              </h2>
              <p className="mt-6 max-w-[30rem] text-[16.5px] leading-relaxed text-white/75">
                {zh
                  ? <>用你自己的话问，用你自己的语言。{BRAND} 会把问题放到你的收入、平时的花法、即将到期的账单和债务成本里，给你一个明确的判断和理由。</>
                  : <>Ask in your own words, in your own language. {BRAND} weighs it against what you earn, how you usually spend, what’s due and what your debt costs, then gives you a straight call and the reasoning behind it.</>}
              </p>
              <p className="type-body mt-4 max-w-[30rem] text-white/50">
                {zh
                  ? "这段对话来自 Maya 演示家庭的同一份账本，答案是算出来的，不是写好的宣传语。"
                  : "The conversation here comes from the Maya demo household's own ledger. The answers are calculated, not campaign copy."}
              </p>
              <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label={zh ? "点击试问演示问题" : "Try asking an example question"}>
                {(zh
                  ? [[3, "这个月还能出去吃几顿？"], [4, "先还卡还是先存钱？"], [5, "能换车吗？"]] as const
                  : [[3, "Can I take a week off?"], [4, "Pay the card or save first?"], [5, "Is my rent too high?"]] as const
                ).map(([idx, s]) => {
                  const active = askActiveIdx === idx;
                  return (
                    <button
                      key={s}
                      type="button"
                      data-testid={`ask-demo-pill-${idx}`}
                      onClick={() => pickAskPrompt(idx)}
                      className={cn(
                        "press cursor-pointer rounded-full border px-3.5 py-1.5 text-[13px] backdrop-blur transition-colors",
                        active
                          ? "border-white/45 bg-white/20 font-medium text-white"
                          : "border-white/15 bg-white/[0.06] text-white/80 hover:border-white/35 hover:bg-white/[0.14] hover:text-white",
                      )}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
            <AskDemo zh={zh} night onPhase={onAskPhase} activeTurn={askPick} onTurnChange={setAskActiveIdx} className="mx-auto w-full max-w-[560px]" />
          </div>
        </section>

        {/* Account activity: editorial split with live statement preview, zero eyebrow pills */}
        <section id="proof" className="relative scroll-mt-20 py-12 sm:py-16">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="grid items-center gap-10 lg:grid-cols-[0.84fr_1.16fr] lg:gap-16">
              <div>
                <h2 className={cn("max-w-[24rem] font-display type-section text-foreground", zh && "font-semibold")}>{hero.proofH}</h2>
                <p className="type-body mt-4 max-w-[26rem] text-muted-foreground">{hero.proofP}</p>
                <ul className="mt-7 divide-y divide-border/70 border-y border-border/70">
                  {hero.proofList.map((x) => (
                    <li key={x} className="flex items-center gap-3 py-3.5 text-[14.5px] text-foreground">
                      <Check className="size-4 shrink-0 text-[var(--acc)]" strokeWidth={2.4} aria-hidden="true" />
                      <span>{x}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="relative">
                <Tilt tiltMaxAngleX={3} tiltMaxAngleY={4} perspective={1100} glareEnable glareMaxOpacity={0.08} glareBorderRadius="24px" scale={1.005} transitionSpeed={450}>
                  <BankStatementPreview c={c.preview} lang={lang} />
                </Tilt>
              </div>
            </div>
          </div>
        </section>

        {/* How it works: 3 tactile 3D tilt cards with luminous specular glare & architectural numerals */}
        <section id="product" className="scroll-mt-16 border-t border-border/70 py-10 sm:py-14">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="max-w-xl">
              <h2 className={cn("font-display type-section text-foreground", zh && "font-semibold")}>{c.how.h}</h2>
            </div>
            <ol className="mt-8 grid gap-5 sm:grid-cols-3 lg:gap-6">
              {c.how.steps.map(([t, b], i) => (
                <li key={t}>
                  <Tilt tiltMaxAngleX={5.5} tiltMaxAngleY={5.5} perspective={950} glareEnable glareMaxOpacity={0.14} glareBorderRadius="24px" scale={1.018} transitionSpeed={450} className="h-full rounded-[24px]">
                    <div className="surface flex h-full flex-col justify-between rounded-[24px] p-6 transition-shadow motion-reduce:transition-none hover:shadow-[var(--shadow-raise)] sm:p-7">
                      <div>
                        <div className="flex items-end justify-between border-b border-border/70 pb-4">
                          <span className="figure tnum text-[34px] leading-none text-[var(--acc)]">
                            0{i + 1}
                          </span>
                          <div className="step-spectrum" aria-hidden="true">
                            {[6, 9, 12, 15, 18, 14, 10, 16, 18].map((h, idx) => (
                              <i key={idx} data-on={idx < (i + 1) * 3 ? "true" : "false"} style={{ height: `${h}px` }} />
                            ))}
                          </div>
                        </div>
                        <p className="mt-5 text-[18px] font-semibold tracking-[-0.015em] text-foreground">{t}</p>
                        <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">{b}</p>
                      </div>
                    </div>
                  </Tilt>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <details id="calculator" className="surface group scroll-mt-16 rounded-[22px] px-5 py-4 sm:px-7">
            <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3 font-medium">{c.calc.h}<ChevronDown className="size-4 transition-transform motion-reduce:transition-none group-open:rotate-180" /></summary>
            <SafeCalculator heading={<p className="mb-6 mt-2 text-muted-foreground">{c.calc.p}</p>} c={c.calc} onCta={canLink ? p.onLink : () => demo()} ctaLabel={canLink ? c.calc.connect : c.calc.demo} />
          </details>
        </div>

        {/* Security & Trust: single-layer containment (no card-inside-card) */}
        <section id="security" className="scroll-mt-16 py-10 sm:py-12">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="grid items-start gap-10 lg:grid-cols-[0.95fr_1.25fr] lg:gap-14">
              <div className="surface rounded-[26px] p-6 sm:p-8">
                <h2 className={cn("font-display type-section text-foreground", zh && "font-semibold")}>{c.trust.h}</h2>
                <div className="mt-6 grid grid-cols-1 gap-6 border-t border-border/70 pt-6 text-sm sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-foreground">{c.trust.canH}</p>
                    <ul className="mt-3 space-y-2.5 text-muted-foreground">{c.trust.can.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-[var(--acc)]" strokeWidth={2.3} />{x}</li>)}</ul>
                  </div>
                  <div className="sm:border-l sm:border-border/70 sm:pl-6">
                    <p className="font-semibold text-foreground">{c.trust.cantH}</p>
                    <ul className="mt-3 space-y-2.5 text-muted-foreground">{c.trust.cant.map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-destructive" />{x}</li>)}</ul>
                  </div>
                </div>
                <p className="mt-6 border-t border-border/70 pt-5 text-sm text-muted-foreground">{c.trust.contact} <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">{SUPPORT_EMAIL}</a></p>
              </div>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {c.trust.items.map(([t, b], i) => {
                  const Icon = [Lock, EyeOff, ShieldCheck, Trash2][i];
                  return (
                    <li key={t} className="surface rounded-[24px] p-5 transition-colors motion-reduce:transition-none sm:p-6">
                      <Icon className="size-5 text-[var(--acc)]" strokeWidth={1.75} aria-hidden="true" />
                      <p className="mt-3.5 text-[16px] font-semibold tracking-[-0.01em] text-foreground">{t}</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{b}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>

        {/* Pricing: clean editorial scale, zero eyebrow pills */}
        <section id="pricing" className="scroll-mt-16 border-t border-border/70 py-10 sm:py-12">
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
            <div className="grid gap-8 lg:grid-cols-[0.65fr_2fr] lg:gap-12">
              <div>
                <h2 className={cn("font-display type-section text-foreground", zh && "font-semibold")}>{c.pricing.h}</h2>
                <p className="mt-3 max-w-xl text-muted-foreground">{c.pricing.p}</p>
                <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground" data-testid="pricing-note">{plusLive ? c.pricing.cancel : c.pricing.soonNote}</p>
              </div>
              <div className="space-y-4">
                <div className="surface flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-[20px] px-5 py-3.5" data-testid="pricing-roi-strip">
                  <p className="text-[13.5px] font-medium text-foreground">
                    {zh ? "跨行总账 · 微信/支付宝导入 · 高息现金与商户折扣 · 年度报税包" : "Multi-bank ledger · WeChat & Alipay · Yield & merchant perks · Tax pack"}
                  </p>
                  <span className="tnum shrink-0 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {zh ? "Maya 演示账本年均多省 $1,200+" : "$1,200+/yr uncovered on Maya’s ledger"}
                  </span>
                </div>
                <div className="grid gap-5 md:grid-cols-2">
                  {[c.pricing.free, c.pricing.plus].map((plan, k) => {
                    const hi = k === 1;
                    return (
                      <Tilt key={plan.name} tiltMaxAngleX={3.5} tiltMaxAngleY={4} perspective={1000} glareEnable={hi} glareMaxOpacity={0.14} glareBorderRadius="26px" scale={1.01} transitionSpeed={450} className="h-full rounded-[26px]">
                        <div className={cn("surface flex h-full flex-col rounded-[26px] p-6 sm:p-7", hi && "ring-2 ring-[var(--acc)]/50 shadow-[var(--shadow-float)]")}>
                          <p className="flex items-center justify-between text-sm font-semibold">{plan.name}
                            {hi && !plusLive && <span className="rounded-full bg-amber-500/12 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">{c.pricing.soon}</span>}
                          </p>
                          <p className="mt-2"><span className={cn("figure text-4xl sm:text-5xl", hi && "text-[var(--acc)]")}>{plan.price}</span> <span className="text-sm text-muted-foreground">{plan.note}</span></p>
                          <ul className="mt-5 flex-1 space-y-2.5 border-t pt-5 text-sm sm:text-[15px]">
                            {plan.items.map((it) => <li key={it} className="flex gap-2.5"><Check className={cn("mt-0.5 size-4 shrink-0", hi ? "text-emerald-600" : "text-foreground")} strokeWidth={2.2} />{it}</li>)}
                          </ul>
                          {p.accountsOn && !p.member && (!hi || plusLive) && (
                            <Button className="mt-6 h-11 rounded-full" variant={hi ? "default" : "outline"} onClick={hi ? () => p.onPricing("checkout") : p.onSignUp}>
                              {hi ? c.pricing.get : c.pricing.start}
                            </Button>
                          )}
                          {p.accountsOn && !p.member && hi && !plusLive && (
                            <Button className="mt-6 h-11 rounded-full" variant="outline" data-testid="pricing-tellme" onClick={() => p.onPricing("interest")}>
                              {c.pricing.tellme}
                            </Button>
                          )}
                        </div>
                      </Tilt>
                    );
                  })}
                </div>
                <MonthCloseExcerpt lang={lang} />
              </div>
            </div>
          </div>
        </section>

        {/* FAQ: Clean Floating Editorial Accordion */}
        <section id="faq" className="scroll-mt-16 py-10 sm:py-12">
          <div className="mx-auto grid max-w-[1240px] gap-6 px-5 sm:px-8 lg:grid-cols-[0.85fr_1.65fr] lg:gap-12">
            <h2 className={cn("font-display type-section", zh && "font-semibold")}>{c.faq.h}</h2>
            <div className="surface divide-y divide-border overflow-hidden rounded-[26px]">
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
        <div className={cn("mx-auto grid max-w-[1240px] grid-cols-2 gap-8 border-x px-5 py-10 text-sm sm:px-8 md:grid-cols-5", LINE)}>
          <div className="col-span-2">
            <Brand />
            <p className="mt-3 max-w-xs text-muted-foreground">{c.footer.blurb}</p>
            <p className="mt-3 text-[11px] text-muted-foreground/70">{zh ? "首屏摄影：Thomas Bresson（CC BY 3.0）" : "Hero photo: Thomas Bresson · CC BY 3.0"}</p>
          </div>
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.product}</p><a href="#product" className="block hover:text-foreground">{c.nav.how}</a><a href="#pricing" className="block hover:text-foreground">{c.nav.pricing}</a><a href="#faq" className="block hover:text-foreground">{c.nav.faq}</a></div>
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.explore}</p><button type="button" disabled={!!p.busy} onClick={() => demo()} className="block hover:text-foreground">{c.footer.demo}</button><a href={lang === "zh" ? "/zh/cards" : "/cards"} className="block hover:text-foreground">{c.nav.cards}</a></div>
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.legal}</p><a href={zh ? "/zh/privacy" : "/privacy"} className="block hover:text-foreground">{c.footer.privacy}</a><a href={zh ? "/zh/terms" : "/terms"} className="block hover:text-foreground">{c.footer.terms}</a><a href={`mailto:${SUPPORT_EMAIL}`} className="block hover:text-foreground">{c.footer.contact}</a></div>
        </div>
      </footer>
    </div>
  );
}
