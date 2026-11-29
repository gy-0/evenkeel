import { ArrowRight } from "lucide-react";
import { COPY, type Lang } from "@/copy";
import { money } from "@/format";
import excerpt from "./month-close-excerpt.json";

/** A frozen excerpt, checked against the public demo projector. The linked studio uses a rolling demo. */
export default function MonthCloseExcerpt({ lang }: { lang: Lang }) {
  const c = COPY[lang].closeSample;
  const fmt = (cents: number) => money(cents, excerpt.currency, true);
  return <article aria-labelledby="sample-heading" className="border-y border-foreground/40 py-6 lg:col-span-2 lg:grid lg:grid-cols-[0.62fr_2fr] lg:gap-10">
    <header>
      <p className="text-sm text-muted-foreground">{c.label}</p>
      <h3 id="sample-heading" className="mt-2 font-display text-3xl text-balance">{c.heading}</h3>
      <p className="mt-3 font-mono text-xs text-muted-foreground">{excerpt.month} · {excerpt.currency}</p>
    </header>
    <div className="mt-5 lg:mt-0">
      <dl className="grid gap-5 sm:grid-cols-2 sm:gap-8">
        {excerpt.rows.map(row => {
          const payment = row.bucket === "card_payment_in";
          return <div key={row.bucket}>
            <dt className="flex flex-wrap items-baseline justify-between gap-x-2 border-b pb-2 font-medium">
              {payment ? c.payment : c.refund}<span className="tabular-nums">{fmt(row.amount_cents)}</span>
            </dt>
            <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{payment ? c.paymentNote : c.refundNote}</dd>
          </div>;
        })}
      </dl>
      <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-2 border-t border-dashed pt-4 text-sm">
        {[[c.income, fmt(excerpt.income_cents)], [c.spend, fmt(excerpt.spend_cents)]].map(([label, amount]) =>
          <div className="flex items-baseline gap-2" key={label}><dt>{label}</dt><dd className="font-semibold tabular-nums">{amount}</dd></div>)}
      </dl>
      <p className="mt-4 max-w-prose text-sm text-muted-foreground">{c.outcome}</p>
      <a href={`${lang === "zh" ? "/zh" : "/"}?demo=maya&tab=money/months#close`} className="mt-2 inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4" data-testid="pricing-sample-close">{c.open}<ArrowRight aria-hidden="true" className="size-4" /></a>
    </div>
  </article>;
}
