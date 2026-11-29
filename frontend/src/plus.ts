import { getJson, postJson, type ApiError, type Member } from "@/api";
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
    // Re-check on intent, not just on render: another tab or a webhook can change billing state.
    const { user } = await getJson<{ user: Member | null }>("/api/me");
    if (user?.billing_subscription_open || user?.plan === "plus") {
      window.location.assign("/?tab=settings");
      return;
    }
    const r = await postJson<{ url: string }>("/api/billing/checkout", { interval });
    window.location.href = r.url;
  } catch (e) {
    const err = e as ApiError;
    if (err.code === "subscription_open") { window.location.assign("/?tab=settings"); return; }
    if (err.code === "signed_out" && onSignUp) { onSignUp(); return; }
    if (err.code === "billing_unavailable") {
      // A member who just tried to pay is the single highest-intent signal this product can collect.
      // The dead end becomes the launch list: one tap, and their account is flagged to hear the moment Plus opens.
      notify(zh ? "Plus 还没有开始销售。" : "Plus isn't on sale yet.", {
        description: zh ? "免费版的功能现在都能用。" : "Everything in Free works today.",
        undo: { label: zh ? "登记 Plus 意向" : "Register interest", run: capturePlusInterest },
      });
      return;
    }
    notify(err.code === "signed_out" ? (zh ? "请先创建账户，再开通 Plus。" : "Create an account first, then get Plus.")
      : (zh ? err.message_zh ?? "暂时打不开付款页面，请稍后再试。" : err.message || "The checkout page didn't open. Try again in a moment."));
  }
}

/** One tap on the paywall dead end flags the member's account: they want to hear the moment Plus opens. */
export async function capturePlusInterest(): Promise<void> {
  const zh = getAppLang() === "zh";
  try {
    await postJson("/api/me/prefs", { plus_interest: true });
    notify(zh ? "记下了。" : "Noted.", { description: zh ? "你的 Plus 意向已保存到账户。" : "Your interest in Plus is saved on your account." });
  } catch {
    // not signed in, or the write failed: nothing is promised that can't be kept
    notify(zh ? "创建账户后才能记住你。" : "Create an account so we can remember you.");
  }
}
