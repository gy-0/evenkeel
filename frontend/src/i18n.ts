import { useEffect, useState } from "react";
import type { Lang } from "./copy";

const KEY = "plainsight.lang";
const listeners = new Set<(l: Lang) => void>();

export function getAppLang(): Lang {
  if (typeof window === "undefined") return "en";
  if (window.location.pathname === "/zh" || window.location.pathname.startsWith("/zh/")) return "zh";
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "zh" || saved === "en") return saved;
  } catch { /* ignore */ }
  return "en";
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

export const APP_NAV_ZH: Record<string, { label: string; mobile?: string }> = {
  home: { label: "总览", mobile: "总览" },
  review: { label: "月度简报", mobile: "简报" },
  planner: { label: "决策沙盘", mobile: "沙盘" },
  accounts: { label: "账户", mobile: "账户" },
  activity: { label: "交易明细", mobile: "明细" },
  recurring: { label: "账单与订阅", mobile: "账单" },
  smoothing: { label: "发薪平滑", mobile: "发薪" },
  privacy: { label: "隐私与数据", mobile: "隐私" },
  settings: { label: "设置", mobile: "设置" },
};

export const ASK_EXAMPLES_ZH = [
  "这周花 $200 吃顿晚饭，你建议吗？",
  "我看上了 $1,199 的 iPhone，现在适合买吗？",
  "我现在的财务状况怎么样？",
  "我每个月订阅花了多少钱？",
  "我每月怎么才能多存点钱？",
  "未来两周有哪些账单要付？",
];
