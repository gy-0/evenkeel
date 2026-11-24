import { useState } from "react";
import { Search, Sparkles } from "lucide-react";
import type { Overview } from "@/api";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "@/components/ui/command";
import MerchantLogo from "./MerchantLogo";
import { NAV, type Tab } from "./AppShell";
import { money } from "@/format";

/** ⌘K: jump anywhere, find an account, search transactions or hand a question to Ask. */
export default function CommandPalette({ open, onOpenChange, d, onTab, onAsk, onSearchTransactions, onAccount }: {
  open: boolean; onOpenChange: (o: boolean) => void; d: Overview; onTab: (t: Tab) => void;
  onAsk: (q: string) => void; onSearchTransactions: (q: string) => void; onAccount: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const inst = Object.fromEntries(d.institutions.map((i) => [i.id, i]));
  const run = (fn: () => void) => { onOpenChange(false); setQ(""); fn(); };
  const text = q.trim();
  return (
    <CommandDialog className="sm:max-w-xl" open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQ(""); }} title="Search Plainsight" description="Jump to a page or account, search transactions, or ask a question.">
      <Command className="**:data-[slot=command-input-wrapper]:h-12">
      <CommandInput placeholder="Ask a question, find an account, search transactions…" value={q} onValueChange={setQ} />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        {text && (
          <CommandGroup heading="Actions">
            <CommandItem value={`ask ${text}`} onSelect={() => run(() => onAsk(text))}>
              <Sparkles className="text-emerald-500" />Ask Plainsight: <span className="truncate font-medium">“{text}”</span>
            </CommandItem>
            <CommandItem value={`search transactions ${text}`} onSelect={() => run(() => onSearchTransactions(text))}>
              <Search />Search transactions for <span className="truncate font-medium">“{text}”</span>
            </CommandItem>
          </CommandGroup>
        )}
        <CommandGroup heading="Go to">
          {NAV.map((n) => (
            <CommandItem key={n.id} value={`go ${n.label}`} onSelect={() => run(() => onTab(n.id))}>
              <n.icon />{n.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Accounts">
          {d.accounts.map((a) => {
            const i = a.institution_id ? inst[a.institution_id] : undefined;
            return (
              <CommandItem key={a.id} value={`account ${a.name} ${i?.name ?? ""} ${a.mask ?? ""}`} onSelect={() => run(() => onAccount(a.id))}>
                <MerchantLogo name={i?.name ?? a.name} logo={i?.logo} size="sm" className="size-6" />
                <span className="truncate">{a.name}</span>
                <span className="truncate text-xs text-muted-foreground">{i?.name}</span>
                <CommandShortcut className="tnum">{money(a.balance_cents, a.currency)}</CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandGroup>
        {!text && (
          <CommandGroup heading="Try asking">
            {["Can I afford $400 this week?", "What am I paying for subscriptions?", "Where does most of my money go?"].map((s) => (
              <CommandItem key={s} value={`try ${s}`} onSelect={() => run(() => onAsk(s))}><Sparkles className="text-emerald-500" />{s}</CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
      </Command>
    </CommandDialog>
  );
}
