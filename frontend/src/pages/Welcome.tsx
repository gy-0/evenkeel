import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, FileUp, Loader2, Lock, ShieldCheck, Sparkles } from "lucide-react";
import type { ApiError, Member, Persona, PlaidStatus } from "@/api";
import { Brand } from "@/components/Brand";
import ErrorBanner, { Notice } from "@/components/ErrorBanner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import SilkRibbon from "@/components/SilkRibbon";
import MerchantLogo from "@/components/MerchantLogo";
import { HoverArrow, Reveal } from "@/components/motion";
import AskDemo, { HERO_TURNS, ZH_TURNS } from "@/components/AskDemo";
import HeroAccounts, { useDemoSnapshot } from "@/components/HeroAccounts";
import FreeTools from "@/components/FreeTools";
import { COPY, initialLang, type Copy, type Lang } from "@/copy";
import { day, money, pretty } from "@/format";
import { setAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

// The institutions each demo household banks with, so the cards show the point: many banks, one view.
const BANKS: Record<string, [string, string][]> = {
  maya: [["Chase", "chase.com"], ["Ally", "ally.com"], ["American Express", "americanexpress.com"], ["Fidelity", "fidelity.com"], ["Nelnet", "nelnet.com"]],
  diego: [["Capital One", "capitalone.com"], ["Chime", "chime.com"], ["Robinhood", "robinhood.com"]],
  priya: [["TD", "td.com"], ["Wealthsimple", "wealthsimple.com"], ["EQ Bank", "eqbank.ca"]],
};

export default function Welcome(p: {
  linked: number; onResume: () => void; personas: Persona[]; plaid: PlaidStatus | null; busy: string | null; error: ApiError | null;
  onDismiss: () => void; onDemo: (id: string) => void; onLink: () => void; onSandbox: (id: string, name: string) => void; onCsv: (t: string) => void;
  member: Member | null; accountsOn: boolean; onSignIn: () => void; onSignUp: () => void; onSignOut: () => void;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const c = COPY[lang];
  const snapshot = useDemoSnapshot();
  const cur = snapshot?.currency ?? "USD";
  const cents = (v: number) => money(v, cur, true).replace(/^-/, "−");
  const shortDay = (iso: string) => {
    if (lang !== "zh") return day(iso, false);
    const [, m, d] = iso.split("-").map(Number);
    return `${m}月${d}日`;
  };
  const fill = (text: string, values: Record<string, string>) => Object.entries(values).reduce((out, [k, v]) => out.replace(`{${k}}`, v), text);
  const productAccounts = snapshot?.accounts.slice(0, 4) ?? [
    { bank: "Chase", domain: "chase.com", name: "Total Checking", mask: "0042", cents: 4957177 },
    { bank: "Ally Bank", domain: "ally.com", name: "High Yield Savings", mask: "4412", cents: 1840000 },
    { bank: "American Express", domain: "americanexpress.com", name: "Blue Cash Preferred", mask: "8821", cents: -65639 },
    { bank: "Fidelity", domain: "fidelity.com", name: "SEP IRA", mask: "3307", cents: 3215000 },
  ];
  const productSubs = snapshot?.subscriptions ?? [
    { merchant: "Netflix", logo: "/api/logo/netflix.com", next_date: "2026-12-06", amount_cents: 1799, price_change: { from_cents: 1549, to_cents: 1799, date: "2026-10-06" } },
    { merchant: "Spotify", logo: "/api/logo/spotify.com", next_date: "2026-12-14", amount_cents: 1199, price_change: null },
    { merchant: "iCloud+", logo: "/api/logo/apple.com", next_date: "2026-11-27", amount_cents: 299, price_change: null },
  ];
  const lowCents = snapshot?.forecast_low_cents ?? 6525952;
  const lowDate = snapshot?.forecast_low_date ?? "2026-12-21";
  const paycheckCents = snapshot?.paycheck_cents ?? 183000;
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    try { localStorage.setItem("plainsight.lang", lang); } catch { /* ignore */ }
  }, [lang]);
  const fileRef = useRef<HTMLInputElement>(null);
  const demos = useRef<HTMLElement>(null);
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
  const toDemos = () => demos.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const switchLang = () => {
    const next = lang === "en" ? "zh" : "en";
    setLang(next);
    setAppLang(next);
    window.history.replaceState(null, "", next === "zh" ? "/zh" : "/");
  };
  return (
    <div className={cn("min-h-dvh overflow-x-hidden bg-white", lang === "zh" && "lang-zh")}>
      <header className="sticky top-0 z-40 border-b border-transparent bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Brand />
          <nav className="hidden items-center gap-7 text-sm font-medium text-[#425466] md:flex">
            <a href="#product" className="hover:text-foreground">{c.nav.product}</a>
            <a href="#security" className="hover:text-foreground">{c.nav.security}</a>
            <a href="#pricing" className="hover:text-foreground">{c.nav.pricing}</a>
            <a href="#faq" className="hover:text-foreground">{c.nav.faq}</a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="sm" className="text-[#425466]" onClick={switchLang} aria-label={lang === "en" ? "切换到中文" : "Switch to English"}>{c.nav.other}</Button>
            <Button variant="ghost" size="sm" className="hidden text-[#425466] lg:inline-flex" onClick={toDemos}>{c.nav.demo}</Button>
            {p.accountsOn && (p.member
              ? <Button variant="ghost" size="sm" className="text-[#425466]" onClick={p.onSignOut}>{c.nav.signOut}</Button>
              : <Button variant="ghost" size="sm" className="text-[#425466]" onClick={p.onSignIn}>{c.nav.signIn}</Button>)}
            <Button size="sm" className="hidden h-8 rounded-full px-4 sm:inline-flex" disabled={!!p.busy || !canLink} onClick={p.onLink}>{c.nav.connect} <HoverArrow /></Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero: the one-app promise */}
        <section className="relative">
          <Ribbon />
          <div className="relative mx-auto grid max-w-6xl gap-14 border-x border-[#e3e8ee]/70 px-5 pb-20 pt-16 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-24">
            <div className="relative z-10">
              <h1 className={cn("text-balance font-display tracking-[-0.015em] text-foreground", lang === "zh" ? "text-[38px] font-semibold sm:text-[56px] !leading-[1.2]" : "text-[44px] sm:text-[76px] !leading-[1.02]")}>
                {c.hero.l1}<br />{c.hero.l2}
                <span className="block text-[#5b6b82]">{c.hero.l3}</span>
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-[#425466]">{c.hero.body}</p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                {canLink ? (
                  <>
                    <Button size="lg" className="h-11 rounded-full px-6 text-[15px]" disabled={!!p.busy} onClick={p.onLink}>{c.hero.connect} <HoverArrow /></Button>
                    <Button size="lg" variant="outline" className="h-11 rounded-full bg-white/70 px-6 text-[15px] backdrop-blur" onClick={toDemos}>{c.hero.demo}</Button>
                  </>
                ) : (
                  <>
                    <Button size="lg" className="h-11 rounded-full px-6 text-[15px]" onClick={toDemos}>{c.hero.demo} <HoverArrow /></Button>
                    <Button size="lg" variant="outline" className="h-11 rounded-full bg-white/70 px-6 text-[15px] backdrop-blur" disabled onClick={p.onLink}>{c.hero.connect}</Button>
                  </>
                )}
              </div>
              {p.plaid && !canLink && <p className="mt-4 text-xs text-[#5b6b82]">{c.hero.off}</p>}
              <div className="mt-6 max-w-lg space-y-3 empty:hidden">
                {p.member && <Notice>{c.hero.signedIn(p.member.name)}</Notice>}
                {p.busy && <p className="flex items-center gap-2 text-sm text-[#425466]" role="status"><Loader2 className="size-4 animate-spin" />{p.busy}</p>}
                {p.error && <ErrorBanner error={p.error} onDismiss={p.onDismiss} />}
                {p.linked > 0 && (
                  <Notice action={<Button size="sm" variant="outline" disabled={!!p.busy} onClick={p.onResume}>{c.hero.open}</Button>}>{c.hero.linked(p.linked)}</Notice>
                )}
              </div>
            </div>
            <div className="relative z-10 w-full max-w-md justify-self-center lg:mt-4"><HeroAccounts lang={lang} /></div>
          </div>
        </section>

        <AskSection c={c.ask} lang={lang} />

        {/* Demos */}
        <section ref={demos} className="scroll-mt-16 border-t border-[#e3e8ee]/70 bg-[#f6f9fc]">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-16 sm:px-8">
            <p className="text-sm font-medium text-brand">{c.demos.eyebrow}</p>
            <h2 className="mt-2 text-3xl font-light tracking-tight">{c.demos.h}</h2>
            <p className="mt-2 max-w-xl text-[#425466]">{c.demos.p}</p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {p.personas.length === 0 && [0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
              {p.personas.map((x, i) => (
                <Reveal key={x.id} delay={i * 90}><button disabled={!!p.busy} onClick={() => { setPendingDemo(x.id); p.onDemo(x.id); }}
                  className="group relative h-full w-full overflow-hidden rounded-2xl border bg-white p-6 text-left shadow-[0_1px_2px_rgba(10,37,64,0.04)] transition-[transform,box-shadow] duration-300 ease-spring hover:-translate-y-1 hover:shadow-float disabled:opacity-60">
                  <div className="mb-5 flex items-center justify-between">
                    <div className="flex -space-x-2">
                      {(BANKS[x.id] ?? []).map(([name, domain]) => <MerchantLogo key={domain} name={name} logo={`/api/logo/${domain}`} size="sm" className="ring-2 ring-white" />)}
                    </div>
                    <span className="text-xs text-[#5b6b82]">{(BANKS[x.id] ?? []).length} {c.demos.inst}</span>
                  </div>
                  <p className="font-medium">{c.demos.names[x.id] ?? x.name}</p>
                  <p className="mt-1.5 text-sm text-[#5b6b82]">{c.demos.taglines[x.id] ?? x.tagline}</p>
                  <div className="mt-6 flex items-center justify-between text-xs">
                    <span className="text-[#5b6b82]">{x.country === "CA" ? c.demos.ca : c.demos.us}</span>
                    <span className="flex items-center gap-1.5 font-medium text-foreground">{pendingDemo === x.id ? <>{c.demos.opening} <Loader2 className="size-3.5 animate-spin" /></> : <>{c.demos.open} <HoverArrow /></>}</span>
                  </div>
                </button></Reveal>
              ))}
            </div>
            <div className="mt-10 flex flex-col gap-4 rounded-2xl border bg-white p-5 sm:flex-row sm:items-center">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f1f4f8]"><FileUp className="size-5 text-[#5b6b82]" /></span>
              <div className="flex-1">
                <p className="font-medium">{c.demos.csvT}</p>
                <p className="text-sm text-[#5b6b82]">{c.demos.csvB}</p>
                {fileError && <p className="mt-1 text-sm text-destructive" role="alert">{fileError}</p>}
              </div>
              <div className="flex items-center gap-3">
                <Button variant="outline" className="rounded-full" disabled={!!p.busy} onClick={() => fileRef.current?.click()}>{c.demos.choose}</Button>
                <a className="text-sm font-medium text-accent-foreground hover:underline" href="/api/sample.csv" download>{c.demos.sample}</a>
              </div>
              <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
          </div>
        </section>

        {/* Product, as it really looks */}
        <section id="product" className="border-t border-[#e3e8ee]/70">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-20 sm:px-8">
            <Reveal>
              <h2 className="max-w-2xl font-display text-[44px] leading-[1.05] tracking-[-0.01em] sm:text-[56px]">{c.product.h1} <span className="text-[#5b6b82]">{c.product.h2}</span></h2>
            </Reveal>
            <div className="mt-12 grid gap-4 lg:grid-cols-6">
              <Reveal className="lg:col-span-4"><Tile title={c.product.t1} body={c.product.b1}>
                <ul className="divide-y rounded-xl border bg-white">
                  {productAccounts.map((a) => (
                    <li key={a.mask} className="flex items-center gap-3 px-4 py-3">
                      <MerchantLogo name={a.bank} logo={a.domain ? `/api/logo/${a.domain}` : undefined} size="sm" />
                      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.name}</p><p className="text-xs text-[#5b6b82]">{a.bank} •• {a.mask}</p></div>
                      <span className={cn("tnum text-sm font-semibold", a.cents < 0 && "text-[#5b6b82]")}>{cents(a.cents)}</span>
                    </li>
                  ))}
                </ul>
              </Tile></Reveal>
              <Reveal delay={90} className="lg:col-span-2"><Tile title={c.product.t2} body={c.product.b2}>
                <div className="rounded-xl border bg-white p-4">
                  <svg viewBox="0 0 200 70" className="w-full" aria-hidden="true">
                    <defs><linearGradient id="fcp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#10b981" stopOpacity=".22" /><stop offset="1" stopColor="#10b981" stopOpacity="0" /></linearGradient></defs>
                    <path d="M0 40 H25 V28 H45 V14 H52 V52 H90 V44 H104 V50 H124 V30 H160 V32 H176 V18 H200 V70 H0Z" fill="url(#fcp)" />
                    <path d="M0 40 H25 V28 H45 V14 H52 V52 H90 V44 H104 V50 H124 V30 H160 V32 H176 V18 H200" fill="none" stroke="#10b981" strokeWidth="2" />
                    <circle cx="70" cy="52" r="3.5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
                  </svg>
                  <p className="mt-2 text-xs text-[#5b6b82]">{fill(c.product.low, { amount: cents(lowCents), date: shortDay(lowDate) })}</p>
                </div>
              </Tile></Reveal>
              <Reveal className="lg:col-span-2"><Tile title={c.product.t3} body={c.product.b3}>
                <ul className="divide-y rounded-xl border bg-white">
                  {productSubs.map((sub) => (
                    <li key={sub.merchant} className="flex items-center gap-3 px-4 py-2.5">
                      <MerchantLogo name={pretty(sub.merchant)} logo={sub.logo} size="sm" />
                      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{pretty(sub.merchant)}</p><p className="truncate text-xs text-[#5b6b82]">{shortDay(sub.next_date)}{sub.price_change ? fill(c.product.upFrom, { amount: cents(sub.price_change.from_cents) }) : ""}</p></div>
                      <span className="tnum text-sm font-semibold">{cents(sub.amount_cents)}</span>
                    </li>
                  ))}
                </ul>
              </Tile></Reveal>
              <Reveal delay={90} className="lg:col-span-4"><Tile title={c.product.t4} body={c.product.b4}>
                <div className="rounded-xl border bg-white p-4">
                  <div className="flex items-end gap-1.5">
                    {[38, 12, 64, 20, 8, 72, 30, 16, 55, 24, 10, 46].map((h, i) => <div key={i} className="flex-1 rounded-t-sm bg-[#e3e8ee]" style={{ height: h * 1.4 }} />)}
                  </div>
                  <div className="relative -mt-[42px] mb-[34px] border-t-2 border-dashed border-emerald-500"><span className="absolute -top-6 right-0 rounded bg-emerald-50 px-1.5 text-[11px] font-medium text-emerald-700">{fill(c.product.payLabel, { amount: cents(paycheckCents) })}</span></div>
                </div>
              </Tile></Reveal>
              <Reveal className="lg:col-span-3"><Tile title={c.product.t5} body={c.product.b5}>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-[#0a2540] p-4 text-white">
                    <p className="text-xs font-semibold text-emerald-300">{c.product.idleTag}</p>
                    <p className="figure mt-2 text-[30px] text-emerald-300">+$1,615<span className="ml-0.5 font-sans text-xs text-white/60">/yr</span></p>
                    <p className="mt-1 text-[11px] text-white/65">{lang === "zh" ? "活期闲置现金 · 3.8% APY" : "Idle checking · 3.8% APY"}</p>
                  </div>
                  <div className="rounded-xl border bg-white p-4">
                    <p className="text-xs font-semibold text-amber-700">{c.product.leakTag}</p>
                    <p className="figure mt-2 text-[30px] text-amber-700">−$191<span className="ml-0.5 font-sans text-xs text-[#5b6b82]">/yr</span></p>
                    <p className="mt-1 text-[11px] text-[#5b6b82]">{lang === "zh" ? "24.49% 卡息 + 订阅涨价" : "24.49% APR + price hike"}</p>
                  </div>
                </div>
              </Tile></Reveal>
              <Reveal delay={90} className="lg:col-span-3"><Tile title={c.product.t6} body={c.product.b6}>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border bg-white p-4">
                    <p className="text-xs font-semibold text-[#5b6b82]">{c.product.scenarioTag}</p>
                    <svg viewBox="0 0 160 56" className="mt-2 w-full" aria-hidden="true">
                      <path d="M0 44 Q50 38 95 28 T160 12" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 3" />
                      <path d="M0 44 Q50 32 95 19 T160 4" fill="none" stroke="#10b981" strokeWidth="2.2" />
                    </svg>
                    <p className="mt-1 text-[11px] font-medium text-emerald-700">{lang === "zh" ? "还债提速 · 省息 & 24月推演" : "Debt payoff · 24-mo what-ifs"}</p>
                  </div>
                  <div className="rounded-xl bg-gradient-to-br from-[#07182b] to-[#0f3448] p-4 text-white">
                    <p className="text-xs font-semibold text-emerald-300">{c.product.shareTag}</p>
                    <p className="figure mt-2 text-[30px] text-white">42%<span className="ml-1 font-sans text-xs text-white/60">{lang === "zh" ? "储蓄率" : "saved"}</span></p>
                    <p className="mt-1 text-[11px] text-white/70">{lang === "zh" ? "14.5 个月缓冲 · 稳健自由职业" : "14.5 mo cushion · Calm Freelancer"}</p>
                  </div>
                </div>
              </Tile></Reveal>
            </div>
          </div>
        </section>

        {/* Trust */}
        <section id="security" className="border-t border-[#e3e8ee]/70 bg-[#f6f9fc]">
          <div className="mx-auto grid max-w-6xl gap-10 border-x border-[#e3e8ee]/70 px-5 py-16 sm:px-8 md:grid-cols-3">
            {c.trust.map(([t, b], i) => {
              const Icon = [Lock, Sparkles, ShieldCheck][i];
              return (
                <Reveal key={t} delay={i * 90}>
                  <Icon className="size-5 text-brand" />
                  <p className="mt-3 font-medium">{t}</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#5b6b82]">{b}</p>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* Free tools */}
        <section id="tools" className="border-t border-[#e3e8ee]/70">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-20 sm:px-8">
            <p className="text-sm font-medium text-brand">{c.tools.eyebrow}</p>
            <h2 className="mb-8 mt-2 font-display text-[40px] leading-[1.05] tracking-[-0.01em]">{c.tools.h}</h2>
            <FreeTools c={c.tools} lang={lang} />
          </div>
        </section>

        {/* Why Plainsight */}
        <section className="border-t border-[#e3e8ee]/70">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-20 sm:px-8">
            <Reveal>
              <h2 className="max-w-3xl font-display text-[40px] leading-[1.05] tracking-[-0.01em] sm:text-[52px]">{c.vsAI.h}</h2>
              <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#425466]">{c.vsAI.sub}</p>
            </Reveal>
            <ol className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {c.vsAI.items.map(([t, b], i) => (
                <Reveal key={t} delay={(i % 3) * 80} as="li">
                  <p className="figure text-[34px] text-emerald-600/80">{String(i + 1).padStart(2, "0")}</p>
                  <p className="mt-3 text-[17px] font-medium">{t}</p>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-[#5b6b82]">{b}</p>
                </Reveal>
              ))}
            </ol>
            {c.vsAI.note && <p className="mt-10 text-xs text-[#8792a2]">{c.vsAI.note}</p>}
          </div>
        </section>

        {/* Compare */}
        <section className="border-t border-[#e3e8ee]/70 bg-[#f6f9fc]">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-20 sm:px-8">
            <h2 className="font-display text-[40px] leading-none tracking-[-0.01em]">{c.compare.h}</h2>
            <div className="mt-8 overflow-x-auto rounded-2xl border bg-white">
              <table className="w-full min-w-[680px] text-sm">
                <thead><tr className="border-b">{c.compare.cols.map((h, i) => <th key={i} className={cn("px-4 py-3 text-left font-medium", i === 1 && "bg-emerald-50/70 text-emerald-800")}>{h}</th>)}</tr></thead>
                <tbody>
                  {c.compare.rows.map((r) => (
                    <tr key={r[0]} className="border-b last:border-b-0">
                      {r.map((v, i) => <td key={i} className={cn("px-4 py-3", i === 0 ? "text-[#5b6b82]" : "tnum", i === 1 && "bg-emerald-50/70 font-semibold text-emerald-900")}>{v}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 max-w-2xl font-medium">{c.compare.ours}</p>
            <p className="mt-2 text-xs text-[#5b6b82]">{c.compare.note}</p>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-t border-[#e3e8ee]/70">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-20 sm:px-8">
            <h2 className="font-display text-[44px] leading-none tracking-[-0.01em]">{c.pricing.h}</h2>
            <p className="mt-3 max-w-xl text-[#5b6b82]">{c.pricing.p}</p>
            <div className="mt-10 grid gap-4 md:grid-cols-2">
              {[c.pricing.free, c.pricing.plus].map(([name, price, note, items], k) => {
                const hi = k === 1;
                return (
                  <div key={String(name)} className={hi ? "flex flex-col rounded-2xl border border-[#0a2540] bg-[#0a2540] p-7 text-white" : "flex flex-col rounded-2xl border bg-white p-7"}>
                    <p className="text-sm font-medium">{name as string}</p>
                    <p className="mt-3"><span className="font-display text-5xl">{price as string}</span> <span className={hi ? "text-sm text-white/70 max-sm:mt-1 max-sm:block" : "text-sm text-[#5b6b82] max-sm:mt-1 max-sm:block"}>{note as string}</span></p>
                    {hi ? (
                      <div className="mt-6 flex-1">
                        <p className="text-sm text-white/70">{c.pricing.plusIntro}</p>
                        <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
                          <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 border-b border-white/10 px-4 py-2 text-[11px] font-medium tracking-wide text-white/45">
                            <span /><span>{c.pricing.free[0]}</span><span className="text-emerald-200">{c.pricing.plus[0]}</span>
                          </div>
                          {c.pricing.compare.map(([label, free, plus]) => (
                            <div key={label} className="grid grid-cols-[1fr_auto_auto] gap-x-4 border-b border-white/10 px-4 py-3 text-sm last:border-b-0">
                              <span className="text-white/80">{label}</span><span className="tnum text-right text-white/45">{free}</span><span className="tnum text-right font-medium text-emerald-200">{plus}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                        {(items as string[]).map((it) => <li key={it} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-brand" />{it}</li>)}
                      </ul>
                    )}
                    {p.accountsOn && !p.member && (
                      <Button className={cn("mt-7 h-11 rounded-full", hi && "bg-white text-[#0a2540] hover:bg-white/90")} variant={hi ? "default" : "outline"} onClick={p.onSignUp}>
                        {hi ? c.pricing.get : c.pricing.start}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-[#e3e8ee]/70 bg-[#f6f9fc]">
          <div className="mx-auto grid max-w-6xl gap-10 border-x border-[#e3e8ee]/70 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.6fr]">
            <h2 className="font-display text-[44px] leading-[1.02] tracking-[-0.01em]">{c.faq.h}</h2>
            <div className="divide-y rounded-2xl border bg-white">
              {c.faq.items.map(([q, a], i) => (
                <details key={q} className="group px-5 py-4" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium marker:hidden">{q}<ChevronDown className="size-4 shrink-0 text-[#5b6b82] transition-transform group-open:rotate-180" /></summary>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#425466]">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-[#e3e8ee]/70">
        <div className="mx-auto grid max-w-6xl gap-8 border-x border-[#e3e8ee]/70 px-5 py-12 text-sm sm:px-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <Brand />
            <p className="mt-3 max-w-xs text-[#5b6b82]">{c.footer.blurb}</p>
          </div>
          <div className="space-y-2 text-[#5b6b82]"><p className="font-medium text-foreground">{c.footer.product}</p><a href="#product" className="block hover:text-foreground">{c.footer.features}</a><a href="#pricing" className="block hover:text-foreground">{c.nav.pricing}</a><a href="#faq" className="block hover:text-foreground">{c.nav.faq}</a></div>
          <div className="space-y-2 text-[#5b6b82]"><p className="font-medium text-foreground">{c.footer.explore}</p><button type="button" onClick={toDemos} className="block hover:text-foreground">{c.footer.demo}</button><a href="/api/docs" className="block hover:text-foreground">{c.footer.api}</a></div>
        </div>
      </footer>
    </div>
  );
}

function Tile({ title, body, badge, children }: { title: string; body: string; badge?: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col gap-6 rounded-2xl border bg-[#f6f9fc] p-6 transition-shadow duration-300 hover:shadow-raise">
      <div>
        <p className="flex items-center gap-2 font-medium">{title}{badge && <span className="rounded-full bg-[#0a2540] px-2 py-0.5 text-xs font-semibold text-white">{badge}</span>}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-[#5b6b82]">{body}</p>
      </div>
      <div className="mt-auto">{children}</div>
    </div>
  );
}

/** The one bold visual: a live silk ribbon sweeping diagonally behind the hero. */
function Ribbon() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* On phones the ribbon would sit under the copy; there it stays a quiet wash at the bottom of the hero. */}
      <div className="absolute inset-0 opacity-35 [mask-image:linear-gradient(to_bottom,transparent_45%,black_85%)] lg:opacity-100 lg:[mask-image:none]"><SilkRibbon /></div>
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-white" />
    </div>
  );
}

/** Ask, on a dark stage: the copy on the left, the product answering real questions on the right. */
function AskSection({ c, lang }: { c: Copy["ask"]; lang: Lang }) {
  return (
    <section className="relative overflow-hidden bg-[#0a2540] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 size-[560px] rounded-full opacity-30 blur-[100px]" style={{ background: "conic-gradient(from 90deg, #0f766e, #34d399, #8df0d2, #10b981, #0f766e)" }} />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:py-28">
        <Reveal>
          <p className="flex items-center gap-2 text-sm font-medium text-emerald-300"><span className="ai-orb size-4" />{c.eyebrow}</p>
          <h2 className={cn("mt-4 font-display tracking-[-0.01em]", lang === "zh" ? "text-[38px] font-medium sm:text-[48px] !leading-[1.2]" : "text-[42px] sm:text-[56px] !leading-[1.04]")}>
            {lang === "zh" ? <><span className="block">{c.h1}</span><span className="block text-white/55">{c.h2}</span></> : <>{c.h1} <span className="text-white/55">{c.h2}</span></>}
          </h2>
          <p className="mt-6 max-w-md text-[17px] leading-relaxed text-white/70">{c.p1}</p>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-white/70">{c.p2}</p>
        </Reveal>
        <AskDemo key={lang} turns={lang === "zh" ? ZH_TURNS : HERO_TURNS} lang={lang} />
      </div>
    </section>
  );
}
