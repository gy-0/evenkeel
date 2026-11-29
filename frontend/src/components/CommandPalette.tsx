import { hasBalance, missingBalance, transactionOnly } from "@/lib/balanceCoverage";
import { BRAND } from "@/brand";
import { useState } from "react";
import { Search, Sparkles } from "lucide-react";
import type { Overview } from "@/api";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "@/components/ui/command";
import MerchantLogo from "./MerchantLogo";
import { NAV, type Tab } from "./AppShell";
import { money } from "@/format";
import { APP_NAV_ZH, ASK_EXAMPLES_ZH, useLang } from "@/i18n";

const TRY_EN = ["Can I afford $400 this week?", "What am I paying for subscriptions?", "Where does most of my money go?"];

/** ⌘K: jump anywhere, find an account, search transactions or hand a question to Ask. */
export default function CommandPalette({ open, onOpenChange, d, onTab, onAsk, onSearchTransactions, onAccount }: {
  open: boolean; onOpenChange: (o: boolean) => void; d: Overview; onTab: (t: Tab) => void;
  onAsk: (q: string) => void; onSearchTransactions: (q: string) => void; onAccount: (id: string) => void;
}) {
  const { zh, L } = useLang();
  // the full teaching placeholder fits desktop widths; on a phone it clips mid-word,
  // so narrow screens get the compact version that still names both modes
  const [narrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  const [q, setQ] = useState("");
  const inst = Object.fromEntries(d.institutions.map((i) => [i.id, i]));
  const run = (fn: () => void) => { onOpenChange(false); setQ(""); fn(); };
  const text = q.trim();
  return (
    <CommandDialog className="sm:max-w-xl" open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQ(""); }} title={L(`Search ${BRAND}`, `搜索 ${BRAND}`)} description={L("Jump to a page or account, search transactions, or ask a question.", "跳到某个页面或账户，搜索交易，或者直接提问。")}>
      <Command className="**:data-[slot=command-input-wrapper]:h-12">
      <CommandInput placeholder={narrow ? L("Ask or search…", "提问或搜索…") : L("Ask a question, find an account, search transactions…", "提个问题、找账户或搜索交易…")} value={q} onValueChange={setQ} />
      <CommandList>
        <CommandEmpty>{L("Nothing found.", "没有找到。")}</CommandEmpty>
        {text && (
          <CommandGroup heading={L("Actions", "操作")} forceMount>
            <CommandItem value={`ask ${text}`} forceMount onSelect={() => run(() => onAsk(text))}>
              <Sparkles className="text-muted-foreground" />{L(`Ask ${BRAND}:`, `Ask ${BRAND}：`)} <span className="truncate font-medium">“{text}”</span>
            </CommandItem>
            <CommandItem value={`search transactions ${text}`} forceMount onSelect={() => run(() => onSearchTransactions(text))}>
              <Search />{L("Search transactions for", "搜索交易：")} <span className="truncate font-medium">“{text}”</span>
            </CommandItem>
          </CommandGroup>
        )}
        <CommandGroup heading={L("Go to", "前往")}>
          {NAV.map((n) => (
            <CommandItem key={n.id} value={`go ${n.label}`} onSelect={() => run(() => onTab(n.id))}>
              <n.icon />{zh ? APP_NAV_ZH[n.id]?.label ?? n.label : n.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading={L("Accounts", "账户")}>
          {d.accounts.map((a) => {
            const i = a.institution_id ? inst[a.institution_id] : undefined;
            const debt = a.group === "credit" || a.group === "loans";
            return (
              <CommandItem key={a.id} value={`account ${a.name} ${i?.name ?? ""} ${a.mask ?? ""}`} onSelect={() => run(() => onAccount(a.id))}>
                <MerchantLogo name={i?.name ?? a.name} logo={i?.logo} size="sm" className="size-6" />
                <span className="truncate">{a.name}</span>
                <span className="truncate text-xs text-muted-foreground">{i?.name}</span>
                <CommandShortcut className="tnum">{!transactionOnly(d) && hasBalance(a) ? money(debt ? -a.balance_cents : a.balance_cents, a.currency) : missingBalance(a,zh)}</CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandGroup>
        {!text && (
          <CommandGroup heading={L("Try asking", "试着问问")}>
            {(zh ? ASK_EXAMPLES_ZH.slice(0, 3) : TRY_EN).map((s) => (
              <CommandItem key={s} value={`try ${s}`} onSelect={() => run(() => onAsk(s))}><Sparkles className="text-muted-foreground" />{s}</CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
      </Command>
    </CommandDialog>
  );
}
