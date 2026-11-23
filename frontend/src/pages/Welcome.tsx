import { useRef, useState } from "react";
import { ArrowRight, Check, FileUp, Landmark, Loader2, ShieldCheck } from "lucide-react";
import type { ApiError, Persona, PlaidStatus } from "@/api";
import { Brand } from "@/components/Brand";
import ErrorBanner, { Notice } from "@/components/ErrorBanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function Welcome(p: {
  linked: number; onResume: () => void; personas: Persona[]; plaid: PlaidStatus | null; busy: string | null; error: ApiError | null;
  onDismiss: () => void; onDemo: (id: string) => void; onLink: () => void; onSandbox: (id: string, name: string) => void; onCsv: (t: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const readFile = (f: File | undefined) => {
    setFileError(null);
    if (!f) return;
    if (f.size === 0) return setFileError("That file is empty.");
    if (f.size > 2_000_000) return setFileError("That file is over 2 MB. Export at most two years of transactions and try again.");
    f.text().then(p.onCsv);
  };
  const sandbox = p.plaid?.env === "sandbox";
  return (
    <div className="min-h-dvh bg-background">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Brand />
        <Badge variant="outline" className="gap-1.5 font-normal text-muted-foreground"><ShieldCheck className="size-3.5 text-primary" />Read-only · never moves money</Badge>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <section className="grid items-center gap-10 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-16">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">All your money, in plain sight.</h1>
            <p className="mt-4 max-w-xl text-lg text-muted-foreground text-pretty">
              Every account, card, loan and investment in one calm view. See what you're worth, what's safe to spend, and what's coming up, and ask questions in plain English. Every number shows its working.
            </p>
            <ul className="mt-6 space-y-2 text-sm">
              {["Net worth, cash, bills and subscriptions, always up to date", "Ask “Can I afford this?” and see exactly how it's worked out", "Read-only bank access through Plaid. Disconnect in one tap"].map((t) => (
                <li key={t} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{t}</li>
              ))}
            </ul>
          </div>

          <Card className="shadow-lg shadow-emerald-900/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg font-semibold"><Landmark className="size-5 text-primary" />Connect your accounts</CardTitle>
              <CardDescription>{p.plaid?.enabled ? (sandbox ? "This is a Plaid Sandbox preview: every bank is a test bank and no real credentials are accepted." : "Read-only access through Plaid. Plainsight never sees your bank password.") : "Bank linking isn't switched on for this deployment yet. Try a demo household below."}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {p.busy && <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />{p.busy}</p>}
              {p.error && <ErrorBanner error={p.error} onDismiss={p.onDismiss} />}
              {p.linked > 0 && (
                <Notice action={<Button size="sm" variant="outline" disabled={!!p.busy} onClick={p.onResume}>Back to my accounts</Button>}>
                  You have {p.linked} linked {p.linked === 1 ? "bank" : "banks"}. A bank you connect here is added to {p.linked === 1 ? "it" : "them"}.
                </Notice>
              )}
              {p.plaid === null && <Skeleton className="h-10 w-full" />}
              {p.plaid?.enabled && (
                <>
                  <Button size="lg" className="h-11 w-full text-[15px]" disabled={!!p.busy} onClick={p.onLink}>Connect with Plaid <ArrowRight /></Button>
                  {sandbox && <p className="text-xs text-muted-foreground">In Plaid, pick any bank and sign in with <code className="rounded bg-muted px-1">user_good</code> / <code className="rounded bg-muted px-1">pass_good</code>.</p>}
                  {sandbox && p.plaid.sandbox_banks.length > 0 && (
                    <div className="space-y-2 border-t pt-4">
                      <p className="text-xs text-muted-foreground">Or link a test bank filled with demo data in one tap:</p>
                      <div className="flex flex-wrap gap-2">
                        {p.plaid.sandbox_banks.map((b) => <Button key={b.id} size="sm" variant="outline" disabled={!!p.busy} onClick={() => p.onSandbox(b.id, b.name)}>{b.name}</Button>)}
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </section>

        <section>
          <div className="mb-4 flex items-end justify-between">
            <div>
              <h2 className="text-lg font-semibold">Or explore a demo household</h2>
              <p className="text-sm text-muted-foreground">Synthetic people, real calculations. No sign-up.</p>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {p.personas.length === 0 && [0, 1, 2].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
            {p.personas.map((x) => (
              <button key={x.id} disabled={!!p.busy} onClick={() => p.onDemo(x.id)}
                className="group rounded-xl border bg-card p-5 text-left transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md disabled:opacity-60">
                <p className="font-medium">{x.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">{x.tagline}</p>
                <div className="mt-4 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{x.country === "CA" ? "Canada · CAD" : "United States · USD"}</span>
                  <span className="flex items-center gap-1 font-medium text-primary">Open <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
                </div>
              </button>
            ))}
          </div>
        </section>

        <Card className="mt-8">
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted"><FileUp className="size-5 text-muted-foreground" /></span>
            <div className="flex-1">
              <p className="font-medium">Prefer not to link a bank? Import a CSV.</p>
              <p className="text-sm text-muted-foreground">One account's export with date, description and amount columns. Read in memory and never saved.</p>
              {fileError && <p className="mt-1 text-sm text-destructive" role="alert">{fileError}</p>}
            </div>
            <div className="flex items-center gap-3">
              <Button variant="outline" disabled={!!p.busy} onClick={() => fileRef.current?.click()}>Choose CSV</Button>
              <a className="text-sm font-medium text-primary hover:underline" href="/api/sample.csv" download>Sample file</a>
            </div>
            <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
