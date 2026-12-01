import type { Lang } from "@/copy";

/** A worked example with the same deductions the landing calculator exposes. */
export default function BrandHeroCard({ lang }: { lang: Lang }) {
  const zh = lang === "zh";
  const rows = [
    [zh ? "账户现金" : "Cash across accounts", "$7,400"],
    [zh ? "下次收入前的账单" : "Bills before payday", "−$3,160"],
    [zh ? "一个月的安全垫" : "One-month cushion", "−$3,000"],
  ];

  return (
    <div className="hero-card-wrap mx-auto w-full max-w-[430px]">
      <div className="hero-card">
        <div className="hero-card-head text-xs text-muted-foreground">
          <span>{zh ? "演示家庭" : "Demo household"}</span>
          <span>{zh ? "12 月 1 日至 14 日" : "Dec 1 – 14"}</span>
        </div>
        <div className="hero-card-body">
          <p className="text-sm font-semibold">{zh ? "能放心花" : "Safe to spend"}</p>
          <p className="hero-amount my-2 text-[64px] sm:text-[76px]">$1,240</p>
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            {zh ? "已留出房租、另外三笔账单和一个月的必要开支。" : "After rent, three other bills and a month of essentials."}
          </p>
          <details className="mt-4 border-t border-border pt-3 text-sm">
            <summary className="w-fit cursor-pointer font-semibold text-brand-ink">{zh ? "看看怎么算的" : "See the math"}</summary>
            <dl className="mt-3 space-y-2">
              {rows.map(([label, amount]) => (
                <div key={label} className="flex justify-between gap-4"><dt>{label}</dt><dd className="tabular-nums">{amount}</dd></div>
              ))}
            </dl>
          </details>
        </div>
      </div>
    </div>
  );
}
