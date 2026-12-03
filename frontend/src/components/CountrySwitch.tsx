import { cn } from "@/lib/utils";

/** The US/Canada market switch every card surface shares: ink for the market you're looking at,
 *  muted for the one you're not. One implementation so the tap target and the wording never drift. */
export default function CountrySwitch({ country, onChange, zh }: { country: "us" | "ca"; onChange: (c: "us" | "ca") => void; zh: boolean }) {
  return (
    <div className="flex gap-2" role="group" aria-label={zh ? "市场" : "Market"}>
      {(["us", "ca"] as const).map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)}
          className={cn("h-9 rounded-full px-4 text-sm font-medium transition-colors",
            country === c ? "bg-[var(--tab-active)] text-[var(--acc)]" : "bg-muted text-muted-foreground hover:text-foreground")}>
          {c === "us" ? (zh ? "美国" : "United States") : (zh ? "加拿大" : "Canada")}
        </button>
      ))}
    </div>
  );
}
