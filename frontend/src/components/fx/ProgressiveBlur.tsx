/**
 * Content softens into a blur as it slides under a bar, in steps, the way iOS does it. From Magic UI's ProgressiveBlur
 * (MIT): stacked backdrop-filter layers, each masked to its own band. "right"/"left" fade an edge of horizontal content.
 */
import { cn } from "@/lib/utils";

const LEVELS = [0.5, 1, 2, 4, 8, 16];

export function ProgressiveBlur({ position = "bottom", className }: { position?: "top" | "bottom" | "right" | "left"; className?: string }) {
  const dir = { bottom: "to bottom", top: "to top", right: "to left", left: "to right" }[position];
  const step = 100 / (LEVELS.length + 1);
  return (
    <div aria-hidden="true" className={cn("pointer-events-none", className)}>
      {LEVELS.map((b, i) => {
        const a = i * step, m = (i + 1) * step, e = (i + 2) * step;
        const mask = `linear-gradient(${dir}, transparent ${a}%, #000 ${m}%, #000 ${e}%, transparent ${Math.min(100, e + step)}%)`;
        return <div key={b} className="absolute inset-0" style={{ backdropFilter: `blur(${b}px)`, WebkitBackdropFilter: `blur(${b}px)`, maskImage: mask, WebkitMaskImage: mask }} />;
      })}
    </div>
  );
}
