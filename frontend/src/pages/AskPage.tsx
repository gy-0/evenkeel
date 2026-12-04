import type { GoalSpec, MemoryFact } from "@/api";
import Ask from "@/Ask";

/** Ask, full page: one conversation that fills the screen above the tab bar and keeps its place between visits. */
export default function AskPage({ body, endpoint, hidden, prefill, onPrefillConsumed, onGoal, memory, onMemory, onForgetMemory, onEditMemory }: {
  body: Record<string, unknown>; endpoint: string; hidden: string[]; prefill: { q: string; n: number } | null; onPrefillConsumed: () => void; onGoal: (g: GoalSpec) => void;
  memory?: MemoryFact[]; onMemory?: (text: string) => void; onForgetMemory?: (id: string) => void; onEditMemory?: (id: string, text: string) => void;
}) {
  // On a phone the conversation is pinned between the top bar (56px) and the tab bar, so the page itself never scrolls:
  // a swipe moves the conversation only, and never drags the whole screen when it reaches an end.
  return (
    <div className="mx-auto max-w-4xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-[calc(65px+env(safe-area-inset-bottom))] max-sm:top-14 max-sm:z-20 max-sm:bg-background max-sm:px-4 max-sm:pt-3 sm:bento-stage sm:p-6">
      <Ask body={body} endpoint={endpoint} hidden={hidden} prefill={prefill} onPrefillConsumed={onPrefillConsumed} onGoal={onGoal}
        memory={memory} onMemory={onMemory} onForgetMemory={onForgetMemory} onEditMemory={onEditMemory} fill page
        className="max-sm:h-full sm:h-[calc(100dvh-13rem)] sm:min-h-[420px] lg:h-[calc(100dvh-12rem)]" />
    </div>
  );
}
