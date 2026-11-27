import { postJson, type ApiError } from "@/api";
import { getAppLang } from "@/i18n";
import { notify } from "@/notify";
import { track } from "@/analytics";

/**
 * Every "Get Plus" button goes through here: it asks the server for a checkout page and goes there. When Plus
 * isn't on sale yet, or the visitor has no account, it says so in a sentence instead of dumping them on a page
 * that does nothing.
 */
export async function goPlus(interval: "year" | "month" = "year", onSignUp?: () => void): Promise<void> {
  const zh = getAppLang() === "zh";
  track("plus_intent", { interval });
  try {
    const r = await postJson<{ url: string }>("/api/billing/checkout", { interval });
    window.location.href = r.url;
  } catch (e) {
    const err = e as ApiError;
    if (err.code === "signed_out" && onSignUp) { onSignUp(); return; }
    notify(err.code === "billing_unavailable"
      ? (zh ? "Plus 还没有开始销售。" : "Plus isn't on sale yet.")
      : err.code === "signed_out" ? (zh ? "请先创建账户，再开通 Plus。" : "Create an account first, then get Plus.")
      : (zh ? err.message_zh ?? "暂时打不开付款页面，请稍后再试。" : err.message || "The checkout page didn't open. Try again in a moment."),
    { description: err.code === "billing_unavailable" ? (zh ? "免费版的功能现在都能用；开放后我们会在这里告诉你。" : "Everything in Free works today. We'll say so here when it opens.") : undefined });
  }
}
