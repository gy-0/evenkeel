/** The card terms wire shape and the bilingual labels every card surface shares. One definition —
 *  the detail page and the versus table must never drift apart on what "fair credit" is called. */

export type CardTerms = {
  id: string; country: "us" | "ca"; name: string; issuer: string; network: string;
  annual_fee_cents: number; fx_fee_pct: number; reward_kind: string; credit_tier: string;
  base_rate_pct: number; point_value_cents: number | null; min_income_cents: number | null;
  earn: { bucket: string; rate_pct: number; cap_annual_cents: number | null; note?: string; note_zh?: string }[];
  welcome: { bonus_cents: number; spend_cents: number; months: number; fee_waived_year1?: boolean; note?: string; note_zh?: string } | null;
  notes: string; exclusions: string; newcomer_notes: string;
  notes_zh?: string; exclusions_zh?: string; newcomer_notes_zh?: string;
  logo: string | null; website: string | null; confidence: string;
  /** Where the apply button sends people: the catalogue's referral link when one exists, else the issuer's site. */
  apply_url?: string | null;
  /** This card's reviewed offer pays a referral commission on approval (the amount stays server-side). */
  partner?: boolean;
};

/** Percentages print the way the issuer writes them: 3.75 keeps its decimals, 4 stays 4. */
export const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

export const BUCKET_LABEL: Record<string, { en: string; zh: string }> = {
  groceries: { en: "Groceries", zh: "食品杂货" }, dining: { en: "Dining out", zh: "外出吃饭" },
  gas: { en: "Gas & fuel", zh: "加油" }, transit: { en: "Transit", zh: "交通出行" },
  travel: { en: "Travel", zh: "旅行" }, streaming: { en: "Streaming", zh: "流媒体" },
  entertainment: { en: "Entertainment", zh: "娱乐" }, shopping: { en: "Shopping", zh: "购物" },
  drugstore: { en: "Drugstore", zh: "药妆" }, rent: { en: "Rent", zh: "房租" }, other: { en: "Everything else", zh: "其他消费" },
};

export const TIER_LABEL: Record<string, { en: string; zh: string }> = {
  excellent: { en: "excellent credit", zh: "极好信用" }, good: { en: "good credit", zh: "良好信用" },
  fair: { en: "fair credit", zh: "一般信用" }, limited: { en: "limited history", zh: "较短记录" },
  newcomer: { en: "newcomer friendly", zh: "新移民友好" }, secured: { en: "secured", zh: "押金卡" }, student: { en: "student", zh: "学生卡" },
};
