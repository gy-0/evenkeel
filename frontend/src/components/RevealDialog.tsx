import { motion } from "motion/react";
import { ArrowRight, CalendarClock, Landmark, ReceiptText, Repeat2, Wallet } from "lucide-react";
import type { Overview } from "@/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import MerchantLogo from "./MerchantLogo";
import { Odometer } from "./motion";
import { day, money, month, pretty } from "@/format";
import { cn } from "@/lib/utils";

/** Right after a bank or demo opens: what Plainsight found, one line at a time, before the dashboard. */
export default function RevealDialog({ d, bank, open, onClose }: { d: Overview; bank: string; open: boolean; onClose: () => void }) {
  const demo = d.source.kind === "demo";
  const inst = demo ? null : d.institutions.find((i) => i.name === bank);
  const accts = inst ? d.accounts.filter((a) => a.institution_id === inst.id) : d.accounts;
  const institutions = inst ? [inst] : d.institutions.filter((i) => !i.duplicate);
  const bills = d.recurring.filter((r) => r.kind !== "subscription");
  const subs = d.recurring.filter((r) => r.kind === "subscription");
  const monthly = d.recurring.reduce((s, r) => s + r.monthly_cents, 0);
  const due30 = d.upcoming.reduce((s, r) => s + r.amount_cents, 0);
  const next = d.upcoming[0];
  const oldest = d.transactions.reduce((min, t) => (t.date < min ? t.date : min), d.as_of);
  const safe = d.cash.available_cents - due30 - (d.cash.cushion_cents ?? 0);
  const persona = d.source.persona?.name ?? bank;
  const rows = [
    { icon: Landmark, label: `${accts.length} ${accts.length === 1 ? "account" : "accounts"}`, detail: institutions.map((i) => i.name).slice(0, 3).join(" · ") + (institutions.length > 3 ? ` · +${institutions.length - 3}` : "") },
    { icon: ReceiptText, label: `${d.counts.transactions.toLocaleString()} transactions`, detail: `categorized since ${month(oldest.slice(0, 7), false)}` },
    { icon: Repeat2, label: `${money(monthly, d.currency)} a month`, detail: `${bills.length} ${bills.length === 1 ? "bill" : "bills"} · ${subs.length} ${subs.length === 1 ? "subscription" : "subscriptions"}` },
    { icon: CalendarClock, label: `${money(due30, d.currency)} due in 30 days`, detail: next ? `next: ${pretty(next.merchant)} on ${day(next.next_date, false)}` : "nothing expected" },
    { icon: Wallet, label: `${money(Math.max(0, safe), d.currency)} free to spend`, detail: d.cash.cushion_cents ? "after every expected bill and a three-month cushion" : "after every expected bill, before income" },
  ];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="overflow-hidden p-0 max-sm:bottom-3 max-sm:top-auto max-sm:w-[calc(100%-1.5rem)] max-sm:translate-y-0 max-sm:rounded-3xl sm:max-w-xl">
        <div className="bg-[#0a2540] px-6 pb-6 pt-6 text-white sm:px-8 sm:pt-7">
          <DialogHeader className="gap-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex -space-x-2.5">
                {institutions.slice(0, 5).map((i) => <MerchantLogo key={i.id} name={i.name} logo={i.logo} className="size-10 ring-2 ring-[#0a2540]" />)}
              </div>
              {demo && <span className="rounded-full border border-white/15 px-2.5 py-1 text-xs font-medium text-white/60">Demo</span>}
            </div>
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
              <div>
                <DialogTitle className="font-display text-[34px] font-normal leading-none tracking-[-0.015em] text-white sm:text-[42px]">
                  {demo ? `${persona.split(",")[0]}'s money, in plain sight` : `${bank} is in`}
                </DialogTitle>
                <DialogDescription className="mt-2 text-white/62">Here's what Plainsight found.</DialogDescription>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs font-medium text-white/45">Net worth</p>
                <p className="mt-1 font-display text-[38px] leading-none text-white sm:text-[48px]"><Odometer value={money(d.net_worth.net_cents, d.currency)} /></p>
              </div>
            </div>
          </DialogHeader>
        </div>
        <ul className="divide-y px-2 py-2">
          {rows.map((row, i) => (
            <motion.li key={row.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 + i * 0.16, duration: 0.32, ease: [0.25, 1, 0.5, 1] }}
              className="flex items-center gap-3.5 px-4 py-3.5">
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", i === rows.length - 1 ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300" : "bg-muted text-muted-foreground")}><row.icon className="size-4.5" strokeWidth={1.8} /></span>
              <div className="min-w-0 flex-1">
                <p className="tnum text-[15px] font-semibold leading-snug">{row.label}</p>
                <p className="truncate text-[13px] text-muted-foreground">{row.detail}</p>
              </div>
            </motion.li>
          ))}
        </ul>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.28 + rows.length * 0.16 }} className="border-t px-6 py-5 sm:px-8">
          <Button className="group h-11 w-full rounded-full text-[15px]" onClick={onClose}>
            {demo ? "Explore the Overview" : "See my money"}<ArrowRight className="transition-transform group-hover:translate-x-0.5" />
          </Button>
          <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">
            {demo ? "Synthetic data for a fictional household. Calculations are real; the person is not." : "Read-only access. Plainsight never moves money."}
          </p>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}
