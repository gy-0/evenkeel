import type { GoalSpec, MemoryFact } from "@/api";
import Ask from "@/Ask";

/** Ask, full page: one conversation that fills the screen above the tab bar and keeps its place between visits. */
export default function AskPage({ body, endpoint, hidden, prefill, onPrefillConsumed, onGoal, memory, onMemory, onForgetMemory, onEditMemory }: {
  body: Record<string, unknown>; endpoint: string; hidden: string[]; prefill: { q: string; n: number } | null; onPrefillConsumed: () => void; onGoal: (g: GoalSpec) => void;
  memory?: MemoryFact[]; onMemory?: (text: string) => void; onForgetMemory?: (id: string) => void; onEditMemory?: (id: string, text: string) => void;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <Ask body={body} endpoint={endpoint} hidden={hidden} prefill={prefill} onPrefillConsumed={onPrefillConsumed} onGoal={onGoal}
        memory={memory} onMemory={onMemory} onForgetMemory={onForgetMemory} onEditMemory={onEditMemory} fill page
        className="h-[calc(100dvh-10rem)] min-h-[400px] lg:h-[calc(100dvh-9rem)]" />
    </div>
  );
}
