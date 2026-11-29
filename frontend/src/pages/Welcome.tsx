import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, EyeOff, Loader2, Lock, ShieldCheck, Trash2, X } from "lucide-react";
import { getJson, type ApiError, type Member, type Persona, type PlaidStatus } from "@/api";
import { BRAND, SUPPORT_EMAIL } from "@/brand";
import { Brand } from "@/components/Brand";
import ErrorBanner, { Notice } from "@/components/ErrorBanner";
import { Button } from "@/components/ui/button";
import SilkRibbon from "@/components/SilkRibbon";
import { HoverArrow } from "@/components/motion";
import AskDemo, { HERO_TURNS, ZH_TURNS } from "@/components/AskDemo";
import HeroSafeCard from "@/components/HeroAccounts";
import SafeCalculator from "@/components/FreeTools";
import { COPY, type Copy, type Lang } from "@/copy";
import { setAppLang, getAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const DEMO_IDS = ["maya", "diego", "priya"];
const LINE = "border-border";

/**
 * The public landing page: one story, top to bottom.
 * Know what's safe to spend → how it works → ask before you buy → try the formula → privacy → pricing → FAQ.
 * Nothing here waits for a scroll to become visible, so screenshots, crawlers and link previews see the whole page.
 */
export default function Welcome(p: {
  linked: number; onResume: () => void; onForget: () => void; personas: Persona[]; plaid: PlaidStatus | null; busy: string | null; error: ApiError | null;
  onDismiss: () => void; onDemo: (id: string) => void; onLink: () => void; onSandbox: (id: string, name: string) => void; onCsv: (t: string) => void;
  member: Member | null; accountsOn: boolean; onSignIn: () => void; onSignUp: () => void; onSignOut: () => void;
}) {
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
  const canLink = !!p.plaid?.enabled;
  const demo = (id = "maya") => { setPendingDemo(id); p.onDemo(id); };
  const demoIds = p.personas.length ? p.personas.map((x) => x.id) : DEMO_IDS;
  const switchLang = () => {
    const next = zh ? "en" : "zh";
    setLang(next);
    setAppLang(next);
    window.history.replaceState(null, "", next === "zh" ? "/zh" : "/");
  };
  const toTop = () => window.scrollTo({ top: 0, behavior: "smooth" });
  const display = zh ? "font-semibold tracking-[-0.01em]" : "tracking-[-0.015em]";
  // Plus is only offered for sale when checkout really works; until then the page says so plainly.
  const [plusLive, setPlusLive] = useState(false);
  useEffect(() => { getJson<{ enabled: boolean }>("/api/billing/status").then((b) => setPlusLive(!!b.enabled)).catch(() => {}); }, []);

  return (
    <div className={cn("min-h-dvh overflow-x-hidden bg-background text-foreground", zh && "lang-zh")}>
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <a href={zh ? "/zh" : "/"} aria-label={`${BRAND}`}><Brand /></a>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
            <a href="#product" className="hover:text-foreground">{c.nav.how}</a>
            <a href="#calculator" className="hover:text-foreground">{c.nav.calc}</a>
            <a href={lang === "zh" ? "/zh/cards" : "/cards"} className="hover:text-foreground">{c.nav.cards}</a>
            <a href="#security" className="hover:text-foreground">{c.nav.security}</a>
            <a href="#pricing" className="hover:text-foreground">{c.nav.pricing}</a>
            <a href="#faq" className="hover:text-foreground">{c.nav.faq}</a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={switchLang} aria-label={zh ? "Switch to English" : "切换到中文"}>{c.nav.other}</Button>
            {p.accountsOn && (p.member
              ? <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={p.onSignOut}>{c.nav.signOut}</Button>
              : <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={p.onSignIn}>{c.nav.signIn}</Button>)}
            <Button size="sm" className="hidden h-8 rounded-full px-4 sm:inline-flex" disabled={!!p.busy || !canLink} onClick={p.onLink}>{p.busy ? <Loader2 className="size-3.5 animate-spin" /> : null}{c.nav.connect} {!p.busy && <HoverArrow />}</Button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Hero: the promise, and the number itself */}
        <section className="relative">
          <Ribbon />
          <div className={cn("relative mx-auto grid max-w-6xl items-center gap-9 border-x px-5 pb-10 pt-8 sm:px-8 lg:grid-cols-[1.08fr_1fr] lg:gap-14 lg:pb-16 lg:pt-14", LINE)}>
            <div className="relative z-10">
              <h1 className={cn("text-balance font-display", display, zh ? "text-[38px] !leading-[1.18] sm:text-[60px]" : "text-[44px] !leading-[1.02] sm:text-[80px]")}>
                {/* Chinese has no spaces to wrap at, so keep each half of the headline whole. */}
                {zh ? c.hero.h.split(/(?<=，)/).map((part) => <span key={part} className="inline-block">{part}</span>) : c.hero.h}
              </h1>
              <p className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-muted-foreground sm:text-[19px]">{c.hero.sub1}</p>
              <p className="mt-2 max-w-[34rem] text-[17px] leading-relaxed text-foreground sm:text-[19px]">{c.hero.sub2}</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                {canLink && <Button size="lg" className="h-11 rounded-full px-6 text-[15px]" disabled={!!p.busy} onClick={p.onLink}>{p.busy ? <><Loader2 className="size-4 animate-spin" />{p.busy}</> : <>{c.hero.connect} <HoverArrow /></>}</Button>}
                <Button size="lg" variant={canLink ? "outline" : "default"} className={cn("h-11 rounded-full px-6 text-[15px]", canLink && "backdrop-blur")} disabled={!!p.busy} onClick={() => demo()}>
                  {pendingDemo === "maya" ? <>{c.hero.opening} <Loader2 className="size-4 animate-spin" /></> : <>{c.hero.demo} <HoverArrow /></>}
                </Button>
                {!canLink && <Button size="lg" variant="outline" className="h-11 rounded-full px-6 text-[15px] backdrop-blur" disabled onClick={p.onLink}>{c.hero.connect}</Button>}
              </div>
              <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                {c.hero.meta.map((m, i) => <span key={m} className="flex items-center gap-2">{i > 0 && <span className="size-1 rounded-full bg-foreground/15" aria-hidden="true" />}{m}</span>)}
              </p>
              <p className="mt-3 text-[13.5px] text-muted-foreground">
                <a href={zh ? "/zh/cards" : "/cards"} className="inline-flex items-center gap-1 font-medium text-foreground underline decoration-foreground/25 underline-offset-[3px] transition-colors hover:decoration-foreground">
                  {zh ? "先看看哪张信用卡最适合你的消费 →" : "Or start with a free answer: which credit card fits your spending →"}
                </a>
              </p>
              <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
                <span>{c.hero.more}</span>
                {demoIds.map((id, i) => (
                  <span key={id} className="flex items-center gap-1.5">
                    {i > 0 && <span aria-hidden="true">·</span>}
                    <button type="button" disabled={!!p.busy} onClick={() => demo(id)} title={p.personas.find((x) => x.id === id)?.tagline}
                      className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground disabled:opacity-60">
                      {c.hero.names[id] ?? p.personas.find((x) => x.id === id)?.name ?? id}
                    </button>
                    {pendingDemo === id && id !== "maya" && <Loader2 className="size-3 animate-spin" />}
                  </span>
                ))}
                <span aria-hidden="true">·</span>
                <span>{c.hero.or}</span>
                <button type="button" disabled={!!p.busy} onClick={() => fileRef.current?.click()} className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground disabled:opacity-60">{c.hero.csv}</button>
                <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
              </p>
              {p.plaid && !canLink && <p className="mt-3 text-xs text-muted-foreground">{c.hero.off}</p>}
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
            <div className="relative z-10 w-full max-w-[440px] justify-self-center lg:justify-self-end"><HeroSafeCard c={c.card} /></div>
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

        {/* 3. Ask, limited to the "can I afford it?" questions */}
        <AskSection c={c.ask} lang={lang} />

        {/* 4. The one free tool: the same formula, on your own numbers */}
        <section id="calculator" className={cn("scroll-mt-16 border-t", LINE)}>
          <div className={cn("mx-auto max-w-6xl border-x px-5 py-9 sm:px-8 lg:py-12", LINE)}>
            <SafeCalculator heading={<>
              <h2 className={cn("font-display text-[34px] leading-[1.05] sm:text-[44px]", display)}>{c.calc.h}</h2>
              <p className="mb-6 mt-2 max-w-xl text-muted-foreground">{c.calc.p}</p>
            </>} c={c.calc} onCta={canLink ? p.onLink : () => demo()} ctaLabel={canLink ? c.calc.connect : c.calc.demo} />
          </div>
        </section>

        {/* 5. Trust */}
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
                      <Button className="mt-6 h-10 rounded-full" variant={hi ? "default" : "outline"} onClick={p.onSignUp}>
                        {hi ? c.pricing.get : c.pricing.start}
                      </Button>
                    )}
                    {p.accountsOn && !p.member && hi && !plusLive && (
                      // The pricing dead end is where the highest-intent visitors stand. A button that does nothing
                      // loses them; this one starts the free account that is the launch list's front door.
                      <Button className="mt-6 h-10 rounded-full" variant="outline" data-testid="pricing-tellme" onClick={p.onSignUp}>
                        {c.pricing.tellme}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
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
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.explore}</p><button type="button" onClick={toTop} className="block hover:text-foreground">{c.footer.demo}</button><a href="#calculator" className="block hover:text-foreground">{c.nav.calc}</a><a href={lang === "zh" ? "/zh/cards" : "/cards"} className="block hover:text-foreground">{c.nav.cards}</a></div>
          <div className="space-y-2 text-muted-foreground"><p className="font-medium text-foreground">{c.footer.legal}</p><a href={zh ? "/zh/privacy" : "/privacy"} className="block hover:text-foreground">{c.footer.privacy}</a><a href={zh ? "/zh/terms" : "/terms"} className="block hover:text-foreground">{c.footer.terms}</a><a href={`mailto:${SUPPORT_EMAIL}`} className="block hover:text-foreground">{c.footer.contact}</a></div>
        </div>
      </footer>
    </div>
  );
}

/** The one bold visual: a live silk ribbon sweeping diagonally behind the hero. */
function Ribbon() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* On phones the ribbon would sit under the copy; there it stays a quiet wash at the bottom of the hero. */}
      <div className="absolute inset-0 opacity-30 [mask-image:linear-gradient(to_bottom,transparent_55%,black_90%)] lg:opacity-90 lg:[mask-image:none]"><SilkRibbon /></div>
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-background" />
    </div>
  );
}

/** Ask, on a dark stage: the copy on the left, the product answering real "can I afford it?" questions on the right. */
function AskSection({ c, lang }: { c: Copy["ask"]; lang: Lang }) {
  const zh = lang === "zh";
  return (
    <section className={cn("relative border-t bg-muted/50", LINE)}>
      <div className={cn("relative mx-auto grid max-w-6xl items-center gap-8 border-x px-5 py-10 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:gap-14 lg:py-14", LINE)}>
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-foreground"><span className="ai-orb size-4" />{c.eyebrow}</p>
          <h2 className={cn("mt-4 font-display", zh ? "text-[38px] font-medium !leading-[1.2] sm:text-[48px]" : "text-[44px] !leading-[1.04] tracking-[-0.01em] sm:text-[56px]")}>{c.h}</h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-foreground">{c.p1}</p>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-muted-foreground">{c.p2}</p>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-muted-foreground">{c.p3}</p>
        </div>
        <AskDemo key={lang} turns={zh ? ZH_TURNS : HERO_TURNS} lang={lang} count={3} />
      </div>
    </section>
  );
}
