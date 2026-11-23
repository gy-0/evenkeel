import { motion } from "motion/react";
import type { Overview } from "@/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import MerchantLogo from "./MerchantLogo";
import { money } from "@/format";

/** Right after a bank is linked: what Plainsight found, one line at a time, before the dashboard. */
export default function RevealDialog({ d, bank, open, onClose }: { d: Overview; bank: string; open: boolean; onClose: () => void }) {
  const inst = d.institutions.find((i) => i.name === bank);
  const accts = inst ? d.accounts.filter((a) => a.institution_id === inst.id) : d.accounts;
  const bills = d.recurring.filter((r) => r.kind !== "subscription");
  const subs = d.recurring.filter((r) => r.kind === "subscription");
  const lines = [
    [`${accts.length} ${accts.length === 1 ? "account" : "accounts"}`, accts.map((a) => a.name).slice(0, 3).join(", ")],
    [`${d.counts.transactions.toLocaleString()} transactions`, "sorted into categories"],
    [`${bills.length} recurring ${bills.length === 1 ? "bill" : "bills"}`, bills.length ? `${money(bills.reduce((s, r) => s + r.monthly_cents, 0), d.currency)} a month` : "none yet"],
    [`${subs.length} ${subs.length === 1 ? "subscription" : "subscriptions"}`, subs.length ? `${money(subs.reduce((s, r) => s + r.monthly_cents, 0), d.currency)} a month` : "none found"],
  ];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="items-center text-center">
          <MerchantLogo name={bank} logo={inst?.logo} className="size-14" />
          <DialogTitle className="mt-2 font-display text-3xl font-normal">{bank} is in</DialogTitle>
          <DialogDescription>Here's what Plainsight found.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {lines.map(([a, b], i) => (
            <motion.li key={a} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.35, duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
              className="flex items-baseline justify-between gap-4 rounded-xl bg-muted/60 px-4 py-3">
              <span className="font-medium">{a}</span><span className="truncate text-sm text-muted-foreground">{b}</span>
            </motion.li>
          ))}
        </ul>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 + lines.length * 0.35 }}>
          <p className="mb-3 text-center text-sm text-muted-foreground">Net worth across everything: <b className="tnum text-foreground">{money(d.net_worth.net_cents, d.currency)}</b></p>
          <Button className="h-11 w-full rounded-full" onClick={onClose}>See my money</Button>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}
