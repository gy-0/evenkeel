import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Brain, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import type { MemoryFact } from "@/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Everything Plainsight remembers, in one honest list.
 * The design rule behind it: memory is only ever what the person asked to be remembered —
 * nothing inferred, nothing silent — and every fact can be seen, edited and deleted here.
 */
export default function MemoryPanel({ memory, onAdd, onRemove, onEdit, open, onClose, zh }: {
  memory: MemoryFact[]; open: boolean; onClose: () => void; zh: boolean;
  onAdd: (text: string) => void; onRemove: (id: string) => void; onEdit: (id: string, text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [open, onClose]);

  const add = () => {
    const t = draft.trim().replace(/\s+/g, " ").replace(/[。.]+$/, "");
    if (t.length < 4 || t.length > 140) return;
    onAdd(t);
    setDraft("");
  };
  const saveEdit = () => {
    const t = editText.trim().replace(/\s+/g, " ").replace(/[。.]+$/, "");
    if (editing && t.length >= 4 && t.length <= 140) onEdit(editing, t);
    setEditing(null);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div ref={ref} initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          role="dialog" aria-label={zh ? "Plainsight 记得的事" : "Things Plainsight remembers"}
          className="fixed inset-x-3 top-20 z-30 mx-auto max-w-[420px] rounded-2xl border bg-card shadow-xl sm:absolute sm:inset-x-auto sm:right-6 sm:top-16 sm:mx-0 sm:w-[380px] sm:max-w-none">
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <Brain className="size-4 text-brand" />
            <h3 className="text-sm font-semibold">{zh ? "记得的事" : "Things I remember"}</h3>
            <button onClick={onClose} aria-label={zh ? "关闭" : "Close"} className="ml-auto rounded-lg p-1 text-muted-foreground hover:bg-accent"><X className="size-4" /></button>
          </div>
          <div className="max-h-[50vh] overflow-y-auto px-4 py-3">
            {memory.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                {zh
                  ? "还没有。在对话里说「记住……」，或者在下面加一条——比如你搬家、生娃、涨薪的计划。我只记你让我记的事，绝不自己推测。"
                  : "Nothing yet. Say “remember that…” in a conversation, or add one below — a move, a baby on the way, a new job. I only ever remember what you ask me to, never anything I infer."}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {memory.map((m) => (
                  <li key={m.id} className="group flex items-start gap-2 rounded-xl px-2 py-1.5 hover:bg-accent/60">
                    {editing === m.id ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <input autoFocus value={editText} maxLength={140} onChange={(e) => setEditText(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") saveEdit(); if (e.key === "Escape") setEditing(null); }}
                          className="min-w-0 flex-1 rounded-lg border bg-background px-2 py-1 text-sm outline-none focus:border-brand" />
                        <button onClick={saveEdit} aria-label={zh ? "保存" : "Save"} className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-400/10"><Check className="size-4" /></button>
                        <button onClick={() => setEditing(null)} aria-label={zh ? "取消" : "Cancel"} className="rounded-lg p-1 text-muted-foreground hover:bg-accent"><X className="size-4" /></button>
                      </div>
                    ) : (
                      <>
                        <p className="min-w-0 flex-1 pt-0.5 text-sm leading-snug">{m.text}</p>
                        <span className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                          <button onClick={() => { setEditing(m.id); setEditText(m.text); }} aria-label={zh ? "修改" : "Edit"}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-background hover:text-foreground"><Pencil className="size-3.5" /></button>
                          <button onClick={() => onRemove(m.id)} aria-label={zh ? "删除" : "Delete"}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-background hover:text-destructive"><Trash2 className="size-3.5" /></button>
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="border-t px-4 py-3">
            <div className="flex items-center gap-2">
              <input value={draft} maxLength={140} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }}
                placeholder={zh ? "比如：三月份要搬去奥斯汀" : "e.g. Moving to Austin in June"}
                aria-label={zh ? "新增一条要记住的事" : "Add something to remember"}
                className="min-w-0 flex-1 rounded-xl border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-brand" />
              <Button size="icon" variant="outline" className="size-9 shrink-0 rounded-xl" onClick={add} disabled={draft.trim().length < 4} aria-label={zh ? "添加" : "Add"}><Plus className="size-4" /></Button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
              {zh
                ? "它只作为回答时的参考，不参与任何金额计算；金额永远来自你的账户数据。"
                : "Memories guide the judgement, never the math — every number still comes from your accounts."}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The confirmation chip under an answer when Plainsight offers to remember something. */
export function MemoryChip({ fact, zh, onSave }: { fact: string; zh: boolean; onSave: (text: string) => void }) {
  const [done, setDone] = useState(false);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
      className={cn("mt-4 overflow-hidden rounded-2xl border transition-colors",
        done ? "border-emerald-500/40 bg-emerald-50/60 dark:bg-emerald-400/10" : "border-brand/30 bg-gradient-to-br from-brand/[0.06] to-emerald-500/[0.08]")}>
      <div className="flex items-center gap-4 px-4 py-3 sm:px-5">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl",
          done ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-brand/10 text-brand")}>
          {done ? <Check className="size-4" /> : <Brain className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">{done ? (zh ? "已记住" : "Remembered") : (zh ? "要我记住吗？" : "Remember this?")}</p>
          <p className="mt-0.5 truncate text-sm font-medium">{fact}</p>
        </div>
        {!done && (
          <Button size="sm" className="shrink-0 rounded-full px-4" onClick={() => { onSave(fact); setDone(true); }}>
            {zh ? "记住" : "Remember"}
          </Button>
        )}
      </div>
      {done && (
        <p className="border-t border-emerald-500/20 px-4 py-2 text-xs text-emerald-800 dark:text-emerald-200 sm:px-5">
          {zh ? "之后的回答会考虑进去。点右上角的大脑图标可以随时改或删。" : "Later answers will take it into account. Edit or delete it anytime from the brain icon above."}
        </p>
      )}
    </motion.div>
  );
}
