/**
 * Small confirmations after an action ("Cap set", "Goal removed · Undo"), shown with Sonner (MIT, by Emil Kowalski).
 * Only for actions that have no confirmation of their own where they happen (never twice for one action).
 */
import { toast } from "sonner";

const on = () => typeof document !== "undefined" && document.documentElement.classList.contains("design-next");

export function notify(message: string, opts?: { description?: string; undo?: { label: string; run: () => void } }): boolean {
  if (!on()) return false;
  toast(message, {
    description: opts?.description,
    action: opts?.undo ? { label: opts.undo.label, onClick: opts.undo.run } : undefined,
  });
  return true;
}
