import { useState } from "react";
import { Ban, Database, Eye, KeyRound, Link2Off, Sparkles } from "lucide-react";
import type { Overview } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const POINTS = [
  { icon: Eye, title: "Read-only through Plaid", body: "Plainsight asks Plaid for balances and transactions only. It never sees your bank password and can't move money." },
  { icon: Database, title: "No account or card numbers", body: "Only account names, the last four digits Plaid shows, balances and transactions are read." },
  { icon: KeyRound, title: "Your connection stays sealed", body: "The bank connection is an encrypted token. In this preview it lives in your browser and the server keeps nothing after each refresh." },
  { icon: Sparkles, title: "What Ask's AI sees", body: "With Private Ask (on by default), the AI that writes replies (DeepSeek) gets your question and the computed figures it needs, with every merchant, account and bank name replaced by an alias like “Merchant C”; Plainsight swaps the real names back on its own server. Never account numbers or bank logins, and the arithmetic is never done by the AI. Turn Private Ask off in Settings if you prefer sharper wording with real names." },
  { icon: Ban, title: "Never sold, never used for ads", body: "Your data isn't sold, shared for marketing or used to train models." },
  { icon: Link2Off, title: "Logos without tracking", body: "Logos come from Plaid or are fetched by Plainsight's server by website name and cached. Your browser never calls an icon service." },
];

export default function Privacy({ d, onDisconnect, onDisconnectOne, onForget, onSettings }: {
  d: Overview; onDisconnect: () => void; onDisconnectOne: (index: number, name: string) => void; onForget: () => void; onSettings?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [confirmOne, setConfirmOne] = useState<number | null>(null);
  const isAccount = d.source.kind === "account";
  const linked = d.source.kind === "plaid" || isAccount;
  const points = POINTS.map((p) => p.title === "Your connection stays sealed" && isAccount
    ? { ...p, body: "Your bank connections are encrypted with authenticated encryption and stored server-side behind your passkey so they sync automatically." }
    : p);
  return (
    <div>
      <PageHeader title="Privacy & data" description="What Plainsight reads, what it keeps, and how to leave." />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader><CardTitle className="text-base font-semibold">How your data is handled</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid gap-5 sm:grid-cols-2">
              {points.map((p) => (
                <li key={p.title} className="flex gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"><p.icon className="size-4" /></span>
                  <div className="text-sm"><p className="font-medium">{p.title}</p><p className="mt-0.5 text-muted-foreground">{p.body}</p></div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base font-semibold">{linked ? "Linked banks" : "This session"}</CardTitle>
            <CardDescription>{linked ? "Disconnecting removes Plaid's access too, not just the link here." : `You're looking at ${d.source.kind === "demo" ? "a demo household" : "an imported file"}. Nothing is stored.`}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {linked && (
              <ul className="divide-y rounded-xl border">
                {d.institutions.map((inst, i) => {
                  const idx = inst.connection_index ?? i;
                  return (
                    <li key={inst.id} className="flex items-center gap-3 p-3">
                      <MerchantLogo name={inst.name} logo={inst.logo} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{inst.name}</p>
                        <p className={inst.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                          {inst.duplicate ? "Duplicate link, not counted" : inst.error ? "Needs attention: couldn't refresh" : `${inst.accounts} ${inst.accounts === 1 ? "account" : "accounts"}`}{inst.synthetic ? " · demo data" : ""}
                        </p>
                      </div>
                      {confirmOne === idx ? (
                        <div className="flex gap-1">
                          <Button size="sm" variant="destructive" onClick={() => { setConfirmOne(null); onDisconnectOne(idx, inst.name); }}>Disconnect</Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmOne(null)}>Cancel</Button>
                        </div>
                      ) : <Button size="sm" variant="outline" disabled={idx < 0} onClick={() => setConfirmOne(idx)}>Disconnect</Button>}
                    </li>
                  );
                })}
              </ul>
            )}
            {isAccount ? (
              onSettings && <Button variant="outline" className="w-full" onClick={onSettings}>Account & deletion settings</Button>
            ) : linked ? (confirm ? (
              <div className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <p>Disconnect {d.institutions.length === 1 ? d.institutions[0].name : `all ${d.institutions.length} banks`} and delete everything from this browser?</p>
                <div className="flex gap-2"><Button size="sm" variant="destructive" onClick={onDisconnect}>Disconnect and delete</Button><Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button></div>
              </div>
            ) : <Button variant="outline" className="w-full text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>Disconnect all banks and delete my data</Button>
            ) : <Button variant="outline" className="w-full" onClick={onForget}>Close this {d.source.kind === "demo" ? "demo" : "file"} and start over</Button>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
