import { useEffect, useState } from "react";
import type { Lang } from "./copy";

const KEY = "plainsight.lang";
const listeners = new Set<(l: Lang) => void>();

/** The one rule for which language to show (owner, 2026-11-28), on the landing page and in the app alike: a ?lang= in
 *  the link, then the /zh path, then the choice this browser saved, then the browser's own language. */
export function getAppLang(): Lang {
  if (typeof window === "undefined") return "en";
  const q = new URLSearchParams(window.location.search).get("lang");
  if (q === "zh" || q === "en") return q;
  if (window.location.pathname === "/zh" || window.location.pathname.startsWith("/zh/")) return "zh";
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "zh" || saved === "en") return saved;
  } catch { /* ignore */ }
  return navigator.language?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

/** A ?lang= in the link is the visitor's choice: keep it, so it still holds once the app tidies the address bar. */
export function rememberLinkLang(): void {
  const q = new URLSearchParams(window.location.search).get("lang");
  if (q === "zh" || q === "en") { try { localStorage.setItem(KEY, q); } catch { /* ignore */ } }
}

export function setAppLang(next: Lang) {
  try { localStorage.setItem(KEY, next); } catch { /* ignore */ }
  if (typeof document !== "undefined") {
    document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
    document.documentElement.classList.toggle("lang-zh", next === "zh");
  }
  listeners.forEach((fn) => fn(next));
}

export function useAppLang(): [Lang, (next: Lang) => void] {
  const [lang, setLang] = useState<Lang>(getAppLang);
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.documentElement.classList.toggle("lang-zh", lang === "zh");
    const fn = (l: Lang) => setLang(l);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, [lang]);
  return [lang, setAppLang];
}

/** Chinese names for the four destinations and the "me" menu (the shell's own labels live in AppShell). */
export const APP_NAV_ZH: Record<string, { label: string; mobile?: string }> = {
  home: { label: "今天" },
  money: { label: "钱" },
  plan: { label: "规划" },
  ask: { label: "Ask" },
  me: { label: "我" },
  privacy: { label: "隐私与数据" },
  settings: { label: "设置" },
};

export const ASK_EXAMPLES_ZH = [
  "这周花 $200 吃顿晚饭，你建议吗？",
  "我看上了 $1,199 的 iPhone，现在适合买吗？",
  "我现在的财务状况怎么样？",
  "我每个月订阅花了多少钱？",
  "我每月怎么才能多存点钱？",
  "假如我失业了会怎么样？",
  "未来两周有哪些账单要付？",
  "按我的消费，办哪张信用卡最划算？",
];

/** The app's language as a component uses it: whether it is Chinese, and L(en, zh) to pick the string to show. */
export function useLang(): { zh: boolean; L: (en: string, zh: string) => string } {
  const zh = useAppLang()[0] === "zh";
  return { zh, L: (en, cn) => (zh ? cn : en) };
}
