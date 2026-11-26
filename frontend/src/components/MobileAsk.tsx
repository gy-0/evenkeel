import { useState } from "react";
import type { GoalSpec } from "@/api";
import Ask from "@/Ask";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { X } from "lucide-react";

/** On phones, Ask lives one tap away on every screen: a glowing orb above the tab bar opens it full height. */
export default function MobileAsk({ body, endpoint, hidden, onGoal }: { body: Record<string, unknown>; endpoint: string; hidden: string[]; onGoal: (g: GoalSpec) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Ask Plainsight"
        className="fixed bottom-[calc(env(safe-area-inset-bottom)+2px)] left-1/2 z-40 flex h-[52px] w-14 -translate-x-1/2 flex-col items-center justify-center gap-1 transition-transform active:scale-95 lg:hidden">
        <span className="ai-orb size-6" />
        <span className="text-[11px] font-medium text-muted-foreground">Ask</span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="h-[92dvh] gap-0 overflow-hidden rounded-t-3xl p-0 lg:hidden" showCloseButton={false}>
          <SheetTitle className="sr-only">Ask Plainsight</SheetTitle>
          <SheetDescription className="sr-only">Ask anything about your money.</SheetDescription>
          <div className="relative flex shrink-0 items-center justify-center py-2">
            <div className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
            <SheetClose asChild>
              <button aria-label="Close" className="absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                <X className="size-4" />
              </button>
            </SheetClose>
          </div>
          <Ask body={body} endpoint={endpoint} hidden={hidden} onGoal={onGoal} fill className="min-h-0 flex-1 border-0 shadow-none" />
        </SheetContent>
      </Sheet>
    </>
  );
}
