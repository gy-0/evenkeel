/** Simplified Chinese for labels that come from data rather than from a component: cadences, account types,
 *  merchant-directory links and the few merchant names Plainsight writes itself. Merchant, account and bank names stay as-is. */
import { pretty } from "@/format";

const CADENCE_ZH: Record<string, string> = {
  weekly: "每周", "every 2 weeks": "每两周", "twice a month": "每月两次", monthly: "每月", quarterly: "每季度",
  yearly: "每年", "estimated tax": "季度预缴税", irregular: "不定期",
};
/** "monthly" → "每月" in Chinese; English passes through. */
export const cadenceName = (c: string | null | undefined, zh: boolean) => (!c ? "" : zh ? CADENCE_ZH[c] ?? c : c);

const SUBTYPE_ZH: Record<string, string> = {
  checking: "支票账户", savings: "储蓄账户", "credit card": "信用卡", brokerage: "证券账户", ira: "IRA 退休账户", tfsa: "TFSA 免税账户",
  rrsp: "RRSP 退休账户", student: "学生贷款", auto: "车贷", mortgage: "房贷", "money market": "货币市场账户", cd: "定期存款",
  "401k": "401(k) 退休账户", depository: "存款账户", credit: "信用卡", loan: "贷款", investment: "投资账户",
};
export const subtypeZh = (subtype: string | null | undefined, type: string) => SUBTYPE_ZH[subtype ?? ""] ?? SUBTYPE_ZH[type] ?? subtype ?? type;

/** A merchant's display name; the handful Plainsight names itself (tax payments, card payments) are translated. */
export function merchantName(raw: string, zh: boolean): string {
  const p = pretty(raw);
  if (!zh) return p;
  if (p === "IRS estimated tax") return "IRS 预缴税";
  if (p === "Card payment") return "信用卡还款";
  if (p === "(no description)") return "（无描述）";
  return p;
}

/** Display-only label for a transaction: prefers enriched `display_name` while leaving `merchant` keys untouched. */
export function txnName(t: { display_name?: string | null; merchant?: string | null; name: string }, zh: boolean): string {
  return t.display_name || merchantName(t.merchant || t.name, zh);
}

/** Display-only label for a recurring bill/subscription: prefers enriched `display_name` while keeping `merchant` keys untouched. */
export function recurringName(r: { display_name?: string | null; merchant: string }, zh: boolean): string {
  return r.display_name || merchantName(r.merchant, zh);
}

const MANAGE_ZH: Record<string, string> = {
  "Cancel or change plan": "取消或更改套餐", "Manage plan": "管理套餐", "Manage memberships": "管理会员", "Manage membership": "管理会员",
  "Manage subscription": "管理订阅", "Manage account": "管理账户", "Manage policy": "管理保单", "Manage billing": "管理账单",
  "Manage services": "管理服务", "Customer care": "客户服务", "Member portal": "会员中心", "Manage Prime and memberships": "管理 Prime 和会员",
  "Manage Apple subscriptions": "管理 Apple 订阅",
};
/** A merchant-directory link label ("Manage policy") in the app's language. */
export function manageLabel(label: string | null | undefined, zh: boolean, fallback: { en: string; zh: string }): string {
  if (!label) return zh ? fallback.zh : fallback.en;
  if (!zh) return label;
  if (MANAGE_ZH[label]) return MANAGE_ZH[label];
  const m = /^Manage (.+?)( plan)?$/.exec(label);
  if (m) return `管理 ${m[1]}${m[2] ? " 套餐" : ""}`;
  const s = /^Sign in to (.+)$/.exec(label);
  if (s) return `登录 ${s[1]}`;
  return label;
}

const TIP_ZH: Record<string, string> = {
  "Cancelling keeps Netflix until the end of the billing period.": "取消后，Netflix 会用到这个计费周期结束。",
  "If you pay through Apple, cancel in your Apple subscriptions instead.": "如果是通过 Apple 付费，请在 Apple 订阅里取消。",
  "Covers iCloud+, Apple Music, Apple TV+ and App Store subscriptions.": "包括 iCloud+、Apple Music、Apple TV+ 和 App Store 里的订阅。",
  "Other Google subscriptions are at play.google.com/store/account/subscriptions.": "其他 Google 订阅在 play.google.com/store/account/subscriptions 管理。",
  "Annual plans paid monthly can carry an early-cancellation fee.": "按月付费的年度套餐，提前取消可能要付违约金。",
  "Some clubs still ask you to cancel in person or by letter; check your home club.": "有些门店仍要求到店或寄信取消，请问一下你办卡的门店。",
  "The myProvidence portal handles premiums, benefits, claims and member services.": "保费、福利、理赔和会员服务都在 myProvidence 会员中心办理。",
  "If you subscribed through Apple or Google, manage it in that app store instead.": "如果是通过 Apple 或 Google 订阅的，请在对应的应用商店里管理。",
  "If you subscribed through Apple, Google, Amazon or Roku, manage it there instead.": "如果是通过 Apple、Google、Amazon 或 Roku 订阅的，请在那边管理。",
};
/** A merchant tip in the app's language; an untranslated tip is left out in Chinese rather than shown in English. */
export const tipText = (tip: string | null | undefined, zh: boolean) => (!tip ? null : zh ? TIP_ZH[tip] ?? null : tip);
