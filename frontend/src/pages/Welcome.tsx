import { useRef, useState } from "react";
import { FileUp, Loader2, Lock, ShieldCheck, Sparkles } from "lucide-react";
import type { ApiError, Persona, PlaidStatus } from "@/api";
import { Brand } from "@/components/Brand";
import ErrorBanner, { Notice } from "@/components/ErrorBanner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import SilkRibbon from "@/components/SilkRibbon";
import MerchantLogo from "@/components/MerchantLogo";
import { HoverArrow, Reveal } from "@/components/motion";

// The institutions each demo household banks with, so the cards show the point: many banks, one view.
const BANKS: Record<string, [string, string][]> = {
  maya: [["Chase", "chase.com"], ["Ally", "ally.com"], ["American Express", "americanexpress.com"], ["Fidelity", "fidelity.com"], ["Nelnet", "nelnet.com"]],
  diego: [["Capital One", "capitalone.com"], ["Chime", "chime.com"], ["Robinhood", "robinhood.com"]],
  priya: [["TD", "td.com"], ["Wealthsimple", "wealthsimple.com"], ["EQ Bank", "eqbank.ca"]],
};

export default function Welcome(p: {
  linked: number; onResume: () => void; personas: Persona[]; plaid: PlaidStatus | null; busy: string | null; error: ApiError | null;
  onDismiss: () => void; onDemo: (id: string) => void; onLink: () => void; onSandbox: (id: string, name: string) => void; onCsv: (t: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const demos = useRef<HTMLElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const readFile = (f: File | undefined) => {
    setFileError(null);
    if (!f) return;
    if (f.size === 0) return setFileError("That file is empty.");
    if (f.size > 2_000_000) return setFileError("That file is over 2 MB. Export at most two years of transactions and try again.");
    f.text().then(p.onCsv);
  };
  const sandbox = p.plaid?.env === "sandbox";
  const canLink = !!p.plaid?.enabled;
  const toDemos = () => demos.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="min-h-dvh overflow-x-hidden bg-white">
      <header className="sticky top-0 z-40 border-b border-transparent bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Brand />
          <nav className="hidden items-center gap-7 text-sm font-medium text-[#425466] md:flex">
            <button onClick={toDemos} className="hover:text-foreground">Product</button>
            <a href="#security" className="hover:text-foreground">Security</a>
            <a href="#pricing" className="hover:text-foreground">Pricing</a>
          </nav>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="hidden text-[#425466] sm:inline-flex" onClick={toDemos}>Try a demo</Button>
            <Button size="sm" className="h-8 rounded-full px-4" disabled={!!p.busy || !canLink} onClick={p.onLink}>Connect a bank <HoverArrow /></Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative">
          <Ribbon />
          <div className="relative mx-auto grid max-w-6xl gap-14 border-x border-[#e3e8ee]/70 px-5 pb-20 pt-16 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-24">
            <div className="relative z-10">
              <p className="inline-flex items-center gap-2 rounded-full border bg-white/80 px-3 py-1 text-xs font-medium text-[#425466] backdrop-blur">
                <ShieldCheck className="size-3.5 text-brand" />Read-only. Never moves money.
              </p>
              <h1 className="mt-6 text-[44px] font-light leading-[1.08] tracking-[-0.03em] text-foreground sm:text-[60px]">
                All your money,<br />in plain sight.
                <span className="block text-[#5b6b82]">Every account, one calm view, answers you can check.</span>
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-[#425466]">
                Plainsight brings your checking, cards, loans and investments together, shows what's safe to spend, and answers questions like “Can I afford this?” with the math on show.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button size="lg" className="h-11 rounded-full px-6 text-[15px]" disabled={!!p.busy || !canLink} onClick={p.onLink}>Connect your bank <HoverArrow /></Button>
                <Button size="lg" variant="outline" className="h-11 rounded-full bg-white/70 px-6 text-[15px] backdrop-blur" onClick={toDemos}>Explore a demo</Button>
              </div>
              {sandbox && canLink && <p className="mt-4 text-xs text-[#5b6b82]">Preview build on Plaid Sandbox: pick any bank and sign in with <code className="rounded bg-muted px-1">user_good</code> / <code className="rounded bg-muted px-1">pass_good</code>.</p>}
              {p.plaid && !canLink && <p className="mt-4 text-xs text-[#5b6b82]">Bank linking isn't switched on for this deployment yet. The demos use the same screens.</p>}
              <div className="mt-6 max-w-lg space-y-3 empty:hidden">
                {p.busy && <p className="flex items-center gap-2 text-sm text-[#425466]" role="status"><Loader2 className="size-4 animate-spin" />{p.busy}</p>}
                {p.error && <ErrorBanner error={p.error} onDismiss={p.onDismiss} />}
                {p.linked > 0 && (
                  <Notice action={<Button size="sm" variant="outline" disabled={!!p.busy} onClick={p.onResume}>Open my accounts</Button>}>
                    You have {p.linked} linked {p.linked === 1 ? "bank" : "banks"} in this browser.
                  </Notice>
                )}
              </div>
            </div>
            <ProductPreview />
          </div>
        </section>

        {/* Demos */}
        <section ref={demos} className="scroll-mt-16 border-t border-[#e3e8ee]/70 bg-[#f6f9fc]">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-16 sm:px-8">
            <p className="text-sm font-medium text-brand">Try it without a bank</p>
            <h2 className="mt-2 text-3xl font-light tracking-tight">Step into a demo household</h2>
            <p className="mt-2 max-w-xl text-[#425466]">Synthetic people with a year of realistic transactions. The numbers are calculated live, exactly as they would be for you.</p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {p.personas.length === 0 && [0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
              {p.personas.map((x, i) => (
                <Reveal key={x.id} delay={i * 90}><button disabled={!!p.busy} onClick={() => p.onDemo(x.id)}
                  className="group relative h-full w-full overflow-hidden rounded-2xl border bg-white p-6 text-left shadow-[0_1px_2px_rgba(10,37,64,0.04)] transition-[transform,box-shadow] duration-300 ease-spring hover:-translate-y-1 hover:shadow-float disabled:opacity-60">
                  <div className="mb-5 flex items-center justify-between">
                    <div className="flex -space-x-2">
                      {(BANKS[x.id] ?? []).map(([name, domain]) => <MerchantLogo key={domain} name={name} logo={`/api/logo/${domain}`} size="sm" className="ring-2 ring-white" />)}
                    </div>
                    <span className="text-xs text-[#5b6b82]">{(BANKS[x.id] ?? []).length} institutions</span>
                  </div>
                  <p className="font-medium">{x.name}</p>
                  <p className="mt-1.5 text-sm text-[#5b6b82]">{x.tagline}</p>
                  <div className="mt-6 flex items-center justify-between text-xs">
                    <span className="text-[#5b6b82]">{x.country === "CA" ? "Canada · CAD" : "United States · USD"}</span>
                    <span className="flex items-center gap-1.5 font-medium text-foreground">Open <HoverArrow /></span>
                  </div>
                </button></Reveal>
              ))}
            </div>
            {sandbox && canLink && p.plaid!.sandbox_banks.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-[#5b6b82]">
                <span>Or link a Sandbox test bank filled with demo data:</span>
                {p.plaid!.sandbox_banks.map((b) => <Button key={b.id} size="sm" variant="outline" className="rounded-full bg-white" disabled={!!p.busy} onClick={() => p.onSandbox(b.id, b.name)}>{b.name}</Button>)}
              </div>
            )}
            <div className="mt-10 flex flex-col gap-4 rounded-2xl border bg-white p-5 sm:flex-row sm:items-center">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f1f4f8]"><FileUp className="size-5 text-[#5b6b82]" /></span>
              <div className="flex-1">
                <p className="font-medium">Prefer not to link a bank? Import a CSV.</p>
                <p className="text-sm text-[#5b6b82]">One account's export with date, description and amount columns. Read in memory, never saved.</p>
                {fileError && <p className="mt-1 text-sm text-destructive" role="alert">{fileError}</p>}
              </div>
              <div className="flex items-center gap-3">
                <Button variant="outline" className="rounded-full" disabled={!!p.busy} onClick={() => fileRef.current?.click()}>Choose CSV</Button>
                <a className="text-sm font-medium text-accent-foreground hover:underline" href="/api/sample.csv" download>Sample file</a>
              </div>
              <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
          </div>
        </section>

        {/* Trust */}
        <section id="security" className="border-t border-[#e3e8ee]/70">
          <div className="mx-auto grid max-w-6xl gap-10 border-x border-[#e3e8ee]/70 px-5 py-16 sm:px-8 md:grid-cols-3">
            {[
              { icon: Lock, t: "Read-only by design", b: "Bank access through Plaid with the transactions product only. No transfers, no advances, nothing can leave your account." },
              { icon: Sparkles, t: "AI that shows its work", b: "Ask understands your question; the numbers come from plain arithmetic you can expand and check." },
              { icon: ShieldCheck, t: "Leave in one tap", b: "Disconnect a bank and Plaid's access ends too. Your data is never sold or used for ads." },
            ].map((x, i) => (
              <Reveal key={x.t} delay={i * 90}>
                <x.icon className="size-5 text-brand" />
                <p className="mt-3 font-medium">{x.t}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#5b6b82]">{x.b}</p>
              </Reveal>
            ))}
          </div>
        </section>
        <section id="pricing" className="border-t border-[#e3e8ee]/70 bg-[#f6f9fc]">
          <div className="mx-auto max-w-6xl border-x border-[#e3e8ee]/70 px-5 py-14 text-sm text-[#5b6b82] sm:px-8">
            Free while in preview. Plainsight Plus, with unlimited banks and the Paycheck planner, comes later, with simple pricing and one-tap cancellation.
          </div>
        </section>
      </main>
    </div>
  );
}

/** The one bold visual: a live silk ribbon sweeping diagonally behind the hero. */
function Ribbon() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <SilkRibbon />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-white" />
    </div>
  );
}

/** A still of the real product, built from the same parts as the app. */
function ProductPreview() {
  const pts = [40, 46, 43, 47, 44, 42, 50, 58, 57, 66, 61, 60, 68];
  const w = 360, h = 110, max = 72, min = 36;
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * w, h - ((v - min) / (max - min)) * h]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <div className="relative z-10 mx-auto mb-12 w-full max-w-md self-start lg:mt-10" aria-label="Product preview">
      <div className="rounded-2xl border border-white/70 bg-white/90 p-5 shadow-float backdrop-blur">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-[#5b6b82]">Net worth</p>
            <p className="tnum text-3xl font-semibold tracking-tight">$58,231</p>
            <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-700">↗ $6,428 vs. last month</p>
          </div>
          <span className="rounded-md bg-[#f1f4f8] px-2 py-1 text-[10px] font-medium text-[#5b6b82]">Preview</span>
        </div>
        <svg viewBox={`0 0 ${w} ${h + 4}`} className="mt-4 w-full" aria-hidden="true">
          <defs><linearGradient id="pv" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#10b981" stopOpacity=".25" /><stop offset="1" stopColor="#10b981" stopOpacity="0" /></linearGradient></defs>
          <path d={`${line} L${w},${h + 4} L0,${h + 4} Z`} fill="url(#pv)" />
          <path d={line} fill="none" stroke="#10b981" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
        <div className="mt-4 grid grid-cols-3 gap-3 border-t pt-4 text-xs">
          <div><p className="text-[#5b6b82]">Safe to spend</p><p className="tnum mt-0.5 text-sm font-semibold">$19,684</p></div>
          <div><p className="text-[#5b6b82]">Bills, 30 days</p><p className="tnum mt-0.5 text-sm font-semibold">$2,687</p></div>
          <div><p className="text-[#5b6b82]">Subscriptions</p><p className="tnum mt-0.5 text-sm font-semibold">$128/mo</p></div>
        </div>
      </div>
      <div className="absolute -bottom-10 -left-6 w-[78%] rounded-2xl border border-white/70 bg-white/95 p-4 shadow-[0_24px_48px_-16px_rgba(10,37,64,0.35)] backdrop-blur sm:-left-12">
        <div className="flex justify-end"><span className="rounded-2xl rounded-br-md bg-[#0a2540] px-3 py-1.5 text-xs text-white">Can I afford $400 this week?</span></div>
        <p className="mt-3 text-xl font-semibold text-emerald-700">Yes</p>
        <p className="text-xs leading-relaxed text-[#425466]">After the bills due by Nov 29 you have $19,373 free, so $400 leaves $18,973.</p>
        <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-accent-foreground"><Sparkles className="size-3" />How this was worked out</p>
      </div>
    </div>
  );
}
