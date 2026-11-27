import { previewing, setDesign, useNext } from "@/design";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

/** The before/after switch for the redesign preview. Only shown to someone who opened a ?design= link. */
export default function DesignToggle() {
  const next = useNext();
  const zh = useAppLang()[0] === "zh";
  if (!previewing()) return null;
  const opt = (on: boolean) => cn("h-7 rounded-full px-3 text-xs font-medium transition-colors", on ? "bg-white text-[#0a2540]" : "text-white/70 hover:text-white");
  return (
    <div className="fixed top-[62px] left-1/2 z-50 lg:top-auto flex -translate-x-1/2 items-center gap-1 rounded-full bg-[#0a2540]/95 p-1 shadow-lg ring-1 ring-white/10 lg:bottom-5"
      role="group" aria-label={zh ? "设计预览" : "Design preview"}>
      <span className="px-2 text-[11px] text-white/60">{zh ? "设计预览" : "Preview"}</span>
      <button type="button" className={opt(!next)} aria-pressed={!next} onClick={() => setDesign("classic")}>{zh ? "现在" : "Current"}</button>
      <button type="button" className={opt(next)} aria-pressed={next} onClick={() => setDesign("next")}>{zh ? "新设计" : "New"}</button>
    </div>
  );
}
