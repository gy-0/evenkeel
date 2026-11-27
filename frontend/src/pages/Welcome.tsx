import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, EyeOff, Loader2, Lock, ShieldCheck, Trash2, X } from "lucide-react";
import type { ApiError, Member, Persona, PlaidStatus } from "@/api";
import { Brand } from "@/components/Brand";
import ErrorBanner, { Notice } from "@/components/ErrorBanner";
import { Button } from "@/components/ui/button";
import SilkRibbon from "@/components/SilkRibbon";
import { HoverArrow } from "@/components/motion";
import AskDemo, { HERO_TURNS, ZH_TURNS } from "@/components/AskDemo";
import HeroSafeCard from "@/components/HeroAccounts";
import SafeCalculator from "@/components/FreeTools";
import { COPY, initialLang, type Copy, type Lang } from "@/copy";
import { setAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const DEMO_IDS = ["maya", "diego", "priya"];
const LINE = "border-[#e3e8ee]/70";

/**
 * The public landing page: one story, top to bottom.
 * Know what's safe to spend → how it works → ask before you buy → try the formula → privacy → pricing → FAQ.
 * Nothing here waits for a scroll to become visible, so screenshots, crawlers and link previews see the whole page.
 */
export default function Welcome(p: {
  linked: number; onResume: () => void; personas: Persona[]; plaid: PlaidStatus | null; busy: string | null; error: ApiError | null;
  onDismiss: () => void; onDemo: (id: string) => void; onLink: () => void; onSandbox: (id: string, name: string) => void; onCsv: (t: string) => void;
  member: Member | null; accountsOn: boolean; onSignIn: () => void; onSignUp: () => void; onSignOut: () => void;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const c = COPY[lang];
  const zh = lang === "zh";
  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    try { localStorage.setItem("plainsight.lang", lang); } catch { /* ignore */ }
  }, [lang, zh]);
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

  return (
    <div className={cn("min-h-dvh overflow-x-hidden bg-white text-[#0a2540]", zh && "lang-zh")}>
      <header className="sticky top-0 z-40 border-b border-[#e3e8ee]/50 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <a href={zh ? "/zh" : "/"} aria-label="Plainsight"><Brand /></a>
          <nav className="hidden items-center gap-7 text-sm font-medium text-[#425466] md:flex">
            <a href="#product" className="hover:text-[#0a2540]">{c.nav.how}</a>
            <a href="#calculator" className="hover:text-[#0a2540]">{c.nav.calc}</a>
            <a href="#security" className="hover:text-[#0a2540]">{c.nav.security}</a>
            <a href="#pricing" className="hover:text-[#0a2540]">{c.nav.pricing}</a>
            <a href="#faq" className="hover:text-[#0a2540]">{c.nav.faq}</a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="sm" className="text-[#425466]" onClick={switchLang} aria-label={zh ? "Switch to English" : "切换到中文"}>{c.nav.other}</Button>
            {p.accountsOn && (p.member
              ? <Button variant="ghost" size="sm" className="text-[#425466]" onClick={p.onSignOut}>{c.nav.signOut}</Button>
              : <Button variant="ghost" size="sm" className="text-[#425466]" onClick={p.onSignIn}>{c.nav.signIn}</Button>)}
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
              <p className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-[#425466] sm:text-[19px]">{c.hero.sub1}</p>
              <p className="mt-2 max-w-[34rem] text-[17px] leading-relaxed text-[#0a2540] sm:text-[19px]">{c.hero.sub2}</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                {canLink && <Button size="lg" className="h-11 rounded-full px-6 text-[15px]" disabled={!!p.busy} onClick={p.onLink}>{p.busy ? <><Loader2 className="size-4 animate-spin" />{p.busy}</> : <>{c.hero.connect} <HoverArrow /></>}</Button>}
                <Button size="lg" variant={canLink ? "outline" : "default"} className={cn("h-11 rounded-full px-6 text-[15px]", canLink && "bg-white/70 backdrop-blur")} disabled={!!p.busy} onClick={() => demo()}>
                  {pendingDemo === "maya" ? <>{c.hero.opening} <Loader2 className="size-4 animate-spin" /></> : <>{c.hero.demo} <HoverArrow /></>}
                </Button>
                {!canLink && <Button size="lg" variant="outline" className="h-11 rounded-full bg-white/70 px-6 text-[15px] backdrop-blur" disabled onClick={p.onLink}>{c.hero.connect}</Button>}
              </div>
              <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#5b6b82]">
                {c.hero.meta.map((m, i) => <span key={m} className="flex items-center gap-2">{i > 0 && <span className="size-1 rounded-full bg-[#c9d2dd]" aria-hidden="true" />}{m}</span>)}
              </p>
              <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[13px] text-[#5b6b82]">
                <span>{c.hero.more}</span>
                {demoIds.map((id, i) => (
                  <span key={id} className="flex items-center gap-1.5">
                    {i > 0 && <span aria-hidden="true">·</span>}
                    <button type="button" disabled={!!p.busy} onClick={() => demo(id)} title={p.personas.find((x) => x.id === id)?.tagline}
                      className="font-medium text-[#0a2540] underline decoration-[#c9d2dd] underline-offset-4 hover:decoration-emerald-500 disabled:opacity-60">
                      {c.hero.names[id] ?? p.personas.find((x) => x.id === id)?.name ?? id}
                    </button>
                    {pendingDemo === id && id !== "maya" && <Loader2 className="size-3 animate-spin" />}
                  </span>
                ))}
                <span aria-hidden="true">·</span>
                <span>{c.hero.or}</span>
                <button type="button" disabled={!!p.busy} onClick={() => fileRef.current?.click()} className="font-medium text-[#0a2540] underline decoration-[#c9d2dd] underline-offset-4 hover:decoration-emerald-500 disabled:opacity-60">{c.hero.csv}</button>
                <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
              </p>
              {p.plaid && !canLink && <p className="mt-3 text-xs text-[#5b6b82]">{c.hero.off}</p>}
              <div className="mt-5 max-w-lg space-y-3 empty:hidden">
                {p.member && <Notice>{c.hero.signedIn(p.member.name)}</Notice>}
                {p.busy && <p className="flex items-center gap-2 text-sm text-[#425466]" role="status"><Loader2 className="size-4 animate-spin" />{p.busy}</p>}
                {p.error && <ErrorBanner error={p.error} onDismiss={p.onDismiss} />}
                {fileError && <p className="text-sm text-destructive" role="alert">{fileError}</p>}
                {p.linked > 0 && (
                  <Notice action={<Button size="sm" variant="outline" disabled={!!p.busy} onClick={p.onResume}>{c.hero.open}</Button>}>{c.hero.linked(p.linked)}</Notice>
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
                  <span className="row-span-2 flex size-7 items-center justify-center rounded-full bg-emerald-50 text-[13px] font-semibold text-emerald-700 ring-1 ring-emerald-200">{i + 1}</span>
                  <p className="text-[17px] font-medium sm:mt-3">{t}</p>
                  <p className="mt-1 text-[15px] leading-relaxed text-[#5b6b82]">{b}</p>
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
              <p className="mb-6 mt-2 max-w-xl text-[#5b6b82]">{c.calc.p}</p>
            </>} c={c.calc} onCta={canLink ? p.onLink : () => demo()} ctaLabel={canLink ? c.calc.connect : c.calc.demo} />
          </div>
        </section>

        {/* 5. Trust */}
        <section id="security" className={cn("scroll-mt-16 border-t bg-[#f6f9fc]", LINE)}>
          <div className={cn("mx-auto grid max-w-6xl gap-8 border-x px-5 py-9 sm:px-8 lg:grid-cols-[1fr_1.35fr] lg:gap-14 lg:py-12", LINE)}>
            <div>
              <h2 className={cn("font-display text-[34px] leading-[1.05] sm:text-[44px]", display)}>{c.trust.h}</h2>
              <div className="mt-6 grid grid-cols-2 gap-6 text-sm">
                <div>
                  <p className="font-medium">{c.trust.canH}</p>
                  <ul className="mt-2.5 space-y-2 text-[#425466]">{c.trust.can.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{x}</li>)}</ul>
                </div>
                <div>
                  <p className="font-medium">{c.trust.cantH}</p>
                  <ul className="mt-2.5 space-y-2 text-[#425466]">{c.trust.cant.map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-[#8792a2]" />{x}</li>)}</ul>
                </div>
              </div>
              <figure className="mt-7 border-l-2 border-emerald-400 pl-4">
                <blockquote className="font-display text-[22px] leading-snug">{c.trust.founder}</blockquote>
                <figcaption className="mt-1.5 text-sm text-[#5b6b82]">{c.trust.founderBy}</figcaption>
              </figure>
            </div>
            <ul className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {c.trust.items.map(([t, b], i) => {
                const Icon = [Lock, EyeOff, ShieldCheck, Trash2][i];
                return (
                  <li key={t} className="rounded-2xl border border-[#e3e8ee] bg-white p-3.5 sm:p-5">
                    <Icon className="size-5 text-emerald-600" />
                    <p className="mt-2 font-medium sm:mt-3">{t}</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-[#5b6b82] sm:text-sm">{b}</p>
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
              <p className="mt-3 max-w-xl text-[#5b6b82]">{c.pricing.p}</p>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#425466]">{c.pricing.trial}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {[c.pricing.free, c.pricing.plus].map((plan, k) => {
                const hi = k === 1;
                return (
                  <div key={plan.name} className={cn("flex flex-col rounded-2xl border p-5 sm:p-6", hi ? "border-[#0a2540] bg-[#0a2540] text-white" : "border-[#e3e8ee] bg-white")}>
                    <p className="text-sm font-medium">{plan.name}</p>
                    <p className="mt-2"><span className="figure text-4xl sm:text-5xl">{plan.price}</span> <span className={cn("text-sm", hi ? "text-white/70" : "text-[#5b6b82]")}>{plan.note}</span></p>
                    <ul className="mt-4 flex-1 space-y-1.5 text-sm sm:space-y-2 sm:text-[15px]">
                      {plan.items.map((it) => <li key={it} className="flex gap-2.5"><Check className={cn("mt-0.5 size-4 shrink-0", hi ? "text-emerald-300" : "text-emerald-600")} />{it}</li>)}
                    </ul>
                    {p.accountsOn && !p.member && (
                      <Button className={cn("mt-5 h-10 rounded-full", hi && "bg-white text-[#0a2540] hover:bg-white/90")} variant={hi ? "default" : "outline"} onClick={p.onSignUp}>
                        {hi ? c.pricing.get : c.pricing.start}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. FAQ */}
        <section id="faq" className={cn("scroll-mt-16 border-t bg-[#f6f9fc]", LINE)}>
          <div className={cn("mx-auto grid max-w-6xl gap-6 border-x px-5 py-9 sm:px-8 lg:grid-cols-[1fr_1.6fr] lg:py-12", LINE)}>
            <h2 className={cn("font-display text-[34px] leading-[1.02] sm:text-[44px]", display)}>{c.faq.h}</h2>
            <div className="divide-y rounded-2xl border border-[#e3e8ee] bg-white">
              {c.faq.items.map(([q, a], i) => (
                <details key={q} className="group px-5 py-3.5" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium marker:hidden">{q}<ChevronDown className="size-4 shrink-0 text-[#5b6b82] transition-transform group-open:rotate-180" /></summary>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#425466]">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className={cn("border-t", LINE)}>
        <div className={cn("mx-auto grid max-w-6xl grid-cols-2 gap-8 border-x px-5 py-9 text-sm sm:px-8 md:grid-cols-4", LINE)}>
          <div className="col-span-2">
            <Brand />
            <p className="mt-3 max-w-xs text-[#5b6b82]">{c.footer.blurb}</p>
          </div>
          <div className="space-y-2 text-[#5b6b82]"><p className="font-medium text-[#0a2540]">{c.footer.product}</p><a href="#product" className="block hover:text-[#0a2540]">{c.nav.how}</a><a href="#pricing" className="block hover:text-[#0a2540]">{c.nav.pricing}</a><a href="#faq" className="block hover:text-[#0a2540]">{c.nav.faq}</a></div>
          <div className="space-y-2 text-[#5b6b82]"><p className="font-medium text-[#0a2540]">{c.footer.explore}</p><button type="button" onClick={toTop} className="block hover:text-[#0a2540]">{c.footer.demo}</button><a href="#calculator" className="block hover:text-[#0a2540]">{c.nav.calc}</a><a href="/api/docs" className="block hover:text-[#0a2540]">{c.footer.api}</a></div>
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
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-white" />
    </div>
  );
}

/** Ask, on a dark stage: the copy on the left, the product answering real "can I afford it?" questions on the right. */
function AskSection({ c, lang }: { c: Copy["ask"]; lang: Lang }) {
  const zh = lang === "zh";
  return (
    <section className="relative overflow-hidden bg-[#0a2540] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 size-[560px] rounded-full opacity-30 blur-[100px]" style={{ background: "conic-gradient(from 90deg, #0f766e, #34d399, #8df0d2, #10b981, #0f766e)" }} />
      <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:gap-14 lg:py-12">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-emerald-300"><span className="ai-orb size-4" />{c.eyebrow}</p>
          <h2 className={cn("mt-4 font-display", zh ? "text-[38px] font-medium !leading-[1.2] sm:text-[48px]" : "text-[44px] !leading-[1.04] tracking-[-0.01em] sm:text-[56px]")}>{c.h}</h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-white/80">{c.p1}</p>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-white/60">{c.p2}</p>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-emerald-200/80">{c.p3}</p>
        </div>
        <AskDemo key={lang} turns={zh ? ZH_TURNS : HERO_TURNS} lang={lang} count={3} />
      </div>
    </section>
  );
}
