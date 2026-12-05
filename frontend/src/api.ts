export type Persona = { id: string; name: string; tagline: string; name_zh?: string; tagline_zh?: string; country: string; currency: string; tax_rate_pct: number };

export type ApiError = { code: string; message: string; details: string[]; message_zh?: string; details_zh?: string[] };

/** The visitor's own calendar date. The server runs on UTC, where a North American evening is already tomorrow;
 *  every request carries this so "today", "due tomorrow" and "this month" mean what they mean to the person. */
export function clientDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Save a private, server-generated ZIP without caching it or putting it in browser storage. */
export async function downloadApiFile(url: string, filename: string, body?: unknown, expectedMime = "application/zip"): Promise<void> {
  const target = new URL(url, location.origin);
  if (target.origin !== location.origin || !target.pathname.startsWith("/api/")) throw new Error("Unexpected download URL");
  const res = await fetch(target, { method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "X-Client-Date": clientDate(), ...(body === undefined ? {} : {"Content-Type":"application/json"}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw (await res.json().catch(() => null))?.error ?? { code: "http_" + res.status };
  if (!res.headers.get("content-type")?.includes(expectedMime)) throw new Error("Unexpected export format");
  const objectUrl = URL.createObjectURL(await res.blob());
  const a = document.createElement("a"); a.href = objectUrl; a.download = filename;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export async function getJson<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { headers: { "X-Client-Date": clientDate() } });
  } catch {
    throw { code: "network", message: `Could not reach ${BRAND}. Check your connection and try again.`, details: [] } as ApiError;
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw (body?.error ?? { code: "http_" + res.status, message: "Something went wrong. Try again.", details: [] }) as ApiError;
  }
  return body as T;
}

export type SmoothingRow = { id: string; date: string; description: string; amount_cents: number; balance_cents: number; category: string };

export type Account = {
  id: string; name: string; mask: string | null; type: string; subtype: string | null; group: "cash" | "credit" | "investments" | "loans" | "other";
  balance_cents: number | null; available_cents: number | null; limit_cents: number | null; currency: string | null; comparison_unavailable?: boolean; reserved?: boolean;
  /** A chequing or savings account's overdraft line (Plaid's `limit` on a depository account): borrowing, never cash. */
  overdraft_cents?: number | null;
  institution_id?: string; apr?: number; apy?: number;
};
export type Txn = {
  id: string; account_id: string; account_name: string; date: string; name: string; merchant: string | null; display_name?: string | null; amount_cents: number;
  category: string; category_name: string; subcategory: string | null; pending: boolean; logo?: string | null; currency?: string | null;
  review_key?: string; reviewed?: boolean; // Member-only, scoped to the bank connection and transaction version.
  income?: boolean;           // money in: whether it counts as income earned (bank filing plus any correction)
  income_override?: boolean;  // the member's own answer, when they confirmed or corrected it
};
export type WechatSummaryBucket = { count: number; cents: number };
export type WechatEntry = {
  id: string; at: string; date: string; amount_cents: number; signed_cents: number; currency: string;
  direction: "in" | "out" | "internal"; flow: "income" | "expense" | "refund" | "neutral";
  neutral_kind: "transfer" | "investment" | "card_payment" | null;
  counterparty: string; item: string; method: string; status: string; note: string;
  category: string | null; category_source: string | null; book_direction: "in" | "out" | "internal"; own_account: boolean;
};
export type WechatImportResult = {
  format: "wechat_pay" | "alipay_csv"; currency: string; period: { start: string | null; end: string | null };
  summary: {
    rows: number; income: WechatSummaryBucket; expense: WechatSummaryBucket; refund_in: WechatSummaryBucket; refund_out: WechatSummaryBucket;
    neutral: { count: number; cents: number; kinds: Partial<Record<"transfer" | "investment" | "card_payment", WechatSummaryBucket>>;
      internal: WechatSummaryBucket; own_account: WechatSummaryBucket; reversals: WechatSummaryBucket };
    net_spending_cents: number; net_income_cents: number;
  };
  declared: Record<string, unknown>;
  checks: {
    count?: { declared: number; parsed: number; matches: boolean };
    income?: { declared_cents: number; computed_cents: number; matches: boolean; declared_count?: number; computed_count?: number; count_matches?: boolean };
    expense?: { declared_cents: number; computed_cents: number; matches: boolean; declared_count?: number; computed_count?: number; count_matches?: boolean };
    neutral?: { declared_cents: number; computed_cents: number; matches: boolean; declared_count?: number; computed_count?: number; count_matches?: boolean };
  };
  raw_rows: number; skipped: number; duplicates: number; existing_skipped: number;
  notes: string[]; notes_zh: string[]; entries: WechatEntry[];
};
export type Recurring = {
  merchant: string; display_name?: string | null; category: string; category_name: string; cadence: string; amount_cents: number; monthly_cents: number; variable: boolean;
  last_date: string; next_date: string; count: number; account_id: string; kind: "bill" | "subscription" | "tax"; logo?: string | null;
  assumed?: boolean;                 // projected from a single sighting in a thin history: an estimate, not a confirmed rhythm
  price_change: { from_cents: number; to_cents: number; date: string } | null;
  merchant_info?: { website: string | null; manage_url: string | null; manage_label: string | null; phone: string | null; tip: string | null; search_url: string };
};
export type Insight = { tone: "bad" | "warn" | "info"; title: string; body: string; action?: string };
export type Overview = {
  balance_coverage?: { total: number; counted: number; status: "complete" | "partial" | "unavailable" };
  corrections?: boolean;  // members may confirm and correct income
  as_of: string; currency: string;
  institutions: { id: string; name: string; color: string | null; logo?: string | null; website?: string | null; accounts: number; synthetic?: boolean; connection_index?: number; repair_id?: string; duplicate?: boolean; possible_overlap?: boolean; error?: { code: string; message: string };
    /** When this bank last answered (seconds), and set when it has stopped: its figures are from then. */
    synced_at?: number | null; stale?: { code: string } }[];
  accounts: Account[];
  net_worth: { assets_cents: number | null; liabilities_cents: number | null; net_cents: number | null; change_cents: number; history: { month: string; net_cents: number }[]; daily: { date: string; net_cents: number }[] };
  balances: { days: string[]; series: Record<string, number[]>; review_from?: Record<string, string> };
  // free_cents, cushion_cents and cushion_months mirror cash.safe (kept for older screens).
  cash: { planning_available?: boolean; balance_status?: "complete" | "partial" | "unavailable"; balance_cents: number | null; available_cents: number | null; reserved_cents: number | null; due_30_cents: number; cushion_cents?: number; cushion_months?: number; free_cents?: number | null; safe?: SafeToSpend | null };
  cash_flow: { month: string; income_cents: number; spending_cents: number; net_cents: number; partial: boolean }[];
  spending: { month: string; total_cents: number; prior_months: string[]; usual_to_date_cents?: number; categories: { id: string; name: string; cents: number; prior_avg_cents: number; prior_to_date_cents?: number | null }[] };
  recurring: Recurring[];
  upcoming: Recurring[];
  assumed_bills?: Recurring[];        // fixed essentials seen once in a thin history, projected monthly (estimates)
  income: { monthly_avg_cents: number; variability: number; irregular: boolean };
  insights: Insight[];
  transactions: Txn[];
  counts: { transactions: number; accounts: number };
  smoothing_rows: SmoothingRow[] | null;
  other_currencies?: string[];
  smoothing_currency?: string;
  source: { kind: "demo" | "csv" | "account"; persona?: Persona; env?: string; syncing?: boolean; balance_known?: boolean; notes?: string[]; missing?: string[] };
  forecast?: Forecast;
  goals?: Goal[];
  attention?: Attention[];
  review?: ReviewData;
  credit?: CreditHealth;
  /** Card recommendations valued on this household's real spending (backend cards.py); every figure computed by code. */
  card_picks?: CardPicks | null;
  /** Help-shaped card moments: at most two, server-computed, each justified by cents. */
  card_moments?: CardMoment[];
  /** Everyday merchant gift-card & cashback perks matched deterministically to trailing 12m spend. */
  perks?: PerksSummary | null;
  /** High-yield cash & cross-border FX offers valued on real idle balances. */
  yield_offers?: YieldOffersSummary | null;

  /** Each merchant's website and manage link, keyed by merchant name, so a transaction opens with them at once. */
  merchant_sites?: Record<string, { domain: string; website: string; name?: string; manage_url?: string; manage_label?: string; phone?: string; tip?: string }>;
  member?: Member & { limits: { banks: number; days: number; asks: number } | null; asks_used: number; banks: number; synced_at: number | null };
  prefs?: { hidden: string[]; edits: Record<string, { category?: string; merchant?: string; note?: string }>; rules: Rule[]; goals: GoalSpec[];
    tax?: TaxSetting | null; cushion_months?: number | null; memory?: MemoryFact[]; plus_interest?: boolean;
    savings_log?: SavingsEntry[];
    /** The member's own answers about their credit standing (credit tier, newcomer), for card recommendations. */
    card_profile?: { credit_tier?: "excellent" | "good" | "fair" | "limited"; newcomer?: boolean } | null };
};

export type SavingsEntry = { id: string; title: string; yearly_cents: number; kind?: string; at?: number };

/** One fact the user asked Plainsight to remember. Visible and editable; never inferred, never input to a calculation. */
export type MemoryFact = { id: string; text: string };
export type ReviewMover = { id: string; name: string; name_zh?: string; cents: number; usual_cents: number; delta_cents: number };
export type ReviewCharge = { id: string; date: string; merchant: string; raw_name: string; amount_cents: number; category_name: string; category_name_zh?: string; account_name: string; logo?: string | null };
export type MonthlyBrief = {
  month: string; partial: boolean; income_cents: number; spending_cents: number; net_cents: number; savings_rate: number | null;
  essentials_cents: number; flexible_cents: number; tax_fees_cents: number;
  prior_spending_avg_cents: number | null; spending_delta_cents: number | null;
  net_worth_end_cents: number | null; net_worth_delta_cents: number | null;
  top_charges: ReviewCharge[]; movers_up: ReviewMover[]; movers_down: ReviewMover[]; summary: string; summary_zh?: string;
};
export type SilentLeak = {
  id: string; kind: "interest" | "price_up" | "fees"; title: string; detail: string; title_zh?: string; detail_zh?: string; merchant?: string; yearly_cents: number;
  action: "account" | "recurring" | "category"; target: string; manage_url?: string | null; logo?: string | null;
};
export type IdleCash = {
  checking_cents: number; recommended_buffer_cents: number; excess_cents: number; target_apy: number; uses_own_apy: boolean; missed_yearly_cents: number;
  accounts: { id: string; name: string; balance_cents: number; apy: number }[];
};
export type DebtItem = {
  id: string; name: string; group: "credit" | "loans"; balance_cents: number; apr: number; apr_estimated: boolean; min_payment_cents: number;
};
export type MoneyAction = {
  id: string; kind: "idle_cash" | "debt" | "subscription_price" | "bank_fees" | "card_switch";
  title: string; title_zh: string; detail: string; detail_zh: string; yearly_cents: number;
  confidence: "high" | "medium" | "low"; surface: "planner" | "recurring" | "activity" | "review"; target: string; ask: string; ask_zh?: string;
};
export type ReviewHighlights = {
  archetype: string; archetype_zh: string;
  top_spots: { merchant: string; count: number; total_cents: number; logo?: string | null }[];
  subscriptions_count: number; leaks_yearly_cents: number;
};
export type ReviewData = {
  profile: {
    months: number; income_cents: number; spending_cents: number; essentials_cents: number; essentials_ex_tax_cents?: number | null; tax_paid_cents?: number; flexible_cents: number;
    surplus_cents: number; savings_rate: number | null; cushion_months: number | null; cash_cents: number; irregular: boolean;
  };
  months: MonthlyBrief[];
  leaks: { total_yearly_cents: number; yield_yearly_cents: number; items: SilentLeak[] };
  optimize?: { idle_cash: IdleCash; debts: DebtItem[] };
  actions?: { total_yearly_cents: number; items: MoneyAction[] };
  highlights?: ReviewHighlights;
  fx_per_usd?: Record<string, number>;
};
export type Member = { can_manage_billing?: boolean; billing_subscription_open?: boolean; id: string; name: string; plan: "free" | "plus"; plan_until: number | null; created_at: number };
export type Rule = { match: string; category?: string; merchant?: string };
export type GoalSpec = { id?: string; kind: "cap"; category: string | null; subcategory: string | null; cents: number; label: string };
export type Goal = GoalSpec & { spent_cents: number; pace_cents: number; left_cents: number; status: "on_track" | "at_risk" | "over"; month_progress?: number };
export type Forecast = { days: { date: string; cents: number; events: { label: string; cents: number; kind: "bill" | "income" | "card_payment"; logo?: string | null; assumed?: boolean }[] }[]; low: { date: string; cents: number } | null; income_counted: string[]; start_cents: number | null;
  safe_cents?: number | null; safe_until?: string | null };
/** The member's tax setting. self_employed null = detect from estimated-tax payments. */
export type TaxSetting = { self_employed: boolean | null; rate_pct: number };
/** The one "safe to spend until money comes in next" number (backend safe.safe_to_spend). cents = cash_cents − bills_cents − tax_cents − cushion_cents. */
export type SafeToSpend = {
  cents: number;                      // may be negative
  until: string;                      // YYYY-MM-DD: next expected income, else today + 30
  until_kind: "income" | "30d";
  next_income: { merchant: string; cents: number; date: string } | null;
  days: number;                       // today → until, at least 1
  per_day_cents: number;              // max(0, cents) / days
  cash_cents: number;                 // spendable cash (available_cents)
  bills_cents: number;                // bills due by `until`, plus bills_after_income_cents
  bills_after_income_cents: number;   // later bills (within 30 days) the coming paychecks won't cover; already in bills_cents
  bills: { merchant: string; cents: number; date: string; account_id: string; logo?: string | null; kind: string; assumed?: boolean }[];  // due by `until`
  assumed_cents?: number;             // of bills_cents, the part projected from charges seen once (thin history estimate)
  tax_cents: number;                  // set aside for tax (estimate); 0 unless self_employed
  tax_estimate_cents: number;         // before subtracting tax_held_cents
  tax_held_cents: number;             // already in a tax savings account
  tax_rate_pct: number;
  self_employed: boolean;
  self_employed_source: "user" | "detected" | "default";
  /** What the cushion actually holds back: the target, or less when cash after bills and tax can't fill it. */
  cushion_cents: number; cushion_months: number; cushion_source: "user" | "auto";
  /** The cushion the user is aiming for (months × essentials); safe is 0 until it is full. */
  cushion_target_cents?: number;
  /** True when bills and tax before the next income are more than the cash: the only way safe goes negative. */
  shortfall?: boolean;
  essentials_cents: number;           // one month of essentials, tax left out
  irregular: boolean;
  history_days: number;
  provisional: boolean; provisional_reason: string | null; provisional_reason_zh: string | null;
  settings: { tax: TaxSetting; cushion_months: number | null; hidden: string[] };
};
export type Attention = { kind: string; title: string; body: string; dedupe: string; title_zh?: string; body_zh?: string; cta?: string;
  /** for the card: who it is about, their logo, and the figures behind it */
  merchant?: string; logo?: string | null; cents?: number; unit?: "year"; from_cents?: number; to_cents?: number; category?: string; usual_cents?: number };
export type Notification = { id: string; kind: string; title: string; body: string; created_at: number; read: boolean };
export type PlaidStatus = { enabled: boolean; env: string; sandbox_banks: { id: string; name: string }[] };

export async function postJson<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "Content-Type": "application/json", "X-Client-Date": clientDate() }, body: method === "GET" ? undefined : JSON.stringify(body) });
  } catch {
    throw { code: "network", message: `Could not reach ${BRAND}. Check your connection and try again.`, details: [] } as ApiError;
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw (data?.error ?? { code: "http_" + res.status, message: "Something went wrong. Try again.", details: [] }) as ApiError;
  return data as T;
}

/** What the person told Plainsight about taxes and the cushion; sent as optional overview and Ask request fields. */
export type SafeSettings = { tax?: { self_employed: boolean; rate_pct: number }; cushion_months?: number };

/** One card's value on the household's real spending: rewards minus fees, in integer cents. */
export type CardMoment = {
  kind: "expiring_bonus" | "foregone" | "interest_first";
  card_id: string; card_name: string; value_cents: number; days_left?: number;
  title_en: string; title_zh: string; detail_en: string; detail_zh: string;
};

export type CardPick = {
  id: string; name: string; issuer: string; network: string;
  annual_fee_cents: number; fx_fee_pct: number; reward_kind: "cash" | "points" | "hybrid"; credit_tier: string;
  min_income_cents: number | null;
  rewards_annual_cents: number; fee_cents: number; value_annual_cents: number;
  welcome_bonus_cents: number; value_year1_cents: number; fee_waived_year1: boolean;
  /** Points counted at their cash floor because the household never spends on travel. */
  points_at_cash_floor?: boolean;
  /** True when the household's monthly pace reaches the welcome bonus's spend requirement in time. */
  welcome_reachable?: boolean;
  welcome: { bonus_cents: number; spend_cents: number; months: number; fee_waived_year1?: boolean; note?: string; note_zh?: string } | null;
  buckets: Record<string, { spend_annual_cents: number; rate_pct: number; reward_annual_cents: number }>;
  reason_en: string; reason_zh: string;
  notes: string; notes_zh?: string; newcomer_notes: string; newcomer_notes_zh?: string; exclusions: string; exclusions_zh?: string;
  /** Why this card is unlikely for this household: "income" below the card's requirement, "credit" file too thin. */
  ineligible?: string[];
  /** The card's reviewed offer pays a referral commission on approval. The server lists these first; the amount never reaches the browser. */
  partner?: boolean;
  logo?: string | null; website?: string | null; apply_url?: string | null;
};
export type CardPicks = {
  country: "us" | "ca"; months_observed: number; thin_history: boolean; profiled?: boolean; show_newcomer?: boolean;
  /** What staying on a plain 1% card costs this household over a normal year, in cents. */
  foregone_annual_cents?: number;
  monthly_buckets: Record<string, number>;
  cards: CardPick[];
  best_year1: string | null; best_ongoing: string | null; best_no_fee: string | null;
  newcomer_picks: CardPick[];
  /** The balance-transfer answer for a household paying interest: the single best card for stopping it,
   *  with server-computed net savings in cents. Null when no interest is being paid. */
  bt_pick?: { id: string; name: string; issuer: string; intro_months: number; fee_pct: number; fee_cents: number;
    savings_cents: number; note: string; note_zh?: string; logo: string | null; apply_url: string | null } | null;
};

/** A credit check-up from linked accounts (backend credit.py): no score, nothing guessed. */
export type CreditFactor = { id: string; status: "good" | "watch" | "act"; title: string; title_zh: string; detail: string; detail_zh: string };
export type CreditHealth = {
  cards: { id: string; name: string; mask?: string | null; balance_cents: number; limit_cents: number | null; utilization: number | null;
    pay_to_fair_cents: number | null; pay_to_good_cents: number | null; status: "good" | "fair" | "high" | null }[];
  total_balance_cents: number | null; total_limit_cents: number | null; utilization: number | null;
  interest_ytd_cents: number; late_fees_12m: number; nsf_fees_12m: number;
  factors: CreditFactor[]; actions: { card: string; cents: number; text: string; text_zh: string }[];
  note: string; note_zh: string;
};

export type PerkItem = {
  id: string; merchant: string; merchant_zh: string; domain: string; logo?: string | null;
  discount_pct: number; spend_12m_cents: number; yearly_savings_cents: number; txn_count: number;
  txn_ids: string[]; last_date: string; kind: string; partner: boolean; how_en: string; how_zh: string;
};
export type PerksSummary = {
  country: "us" | "ca"; currency: string; total_yearly_savings_cents: number; matched_spend_12m_cents: number;
  items: PerkItem[];
};

export type YieldOffer = {
  id: string; name: string; name_zh: string; provider: string; domain: string; logo?: string | null;
  kind: "hysa" | "fx"; apy_pct: number; extra_yearly_cents: number; monthly_fee_cents: number;
  protection_en: string; protection_zh: string; pitch_en: string; pitch_zh: string; partner: boolean;
};
export type YieldOffersSummary = {
  country: "us" | "ca"; currency: string; eligible_cash_cents: number; checking_buffer_cents: number;
  current_apy_pct: number; best_extra_yearly_cents: number;
  source_accounts: { id: string; name: string; balance_cents: number; current_apy_pct: number }[];
  offers: YieldOffer[];
};

export type TaxPack = {
  year: number; as_of: string; country: "US" | "CA"; currency: string;
  form_hint_en: string; form_hint_zh: string; self_employed: boolean; estimated_rate_pct: number;
  gross_income_cents: number; total_posted_spending_cents: number; total_deductible_cents: number;
  estimated_tax_savings_cents: number; net_taxable_cents: number; estimated_tax_due_cents: number;
  tax_paid_ytd_cents: number; remaining_tax_cents: number;
  income_sources: { source: string; amount_cents: number; count: number; txn_ids: string[] }[];
  deductions: { id: string; label_en: string; label_zh: string; deduction_pct: number; gross_cents: number; deductible_cents: number; count: number; txn_ids: string[] }[];
  deductible_rows: { id: string; date: string; merchant: string; bucket_id: string; bucket_en: string; bucket_zh: string; gross_cents: number; deduction_pct: number; deductible_cents: number; account_name: string }[];
  tax_payments: { id: string; date: string; name: string; amount_cents: number }[];
  quarters: { quarter: string; due_date: string; target_cents: number; paid_cents: number; status: "paid" | "past_due" | "upcoming" }[];
  cross_border: { has_foreign_accounts: boolean; foreign_currencies: string[]; note_en: string; note_zh: string };
  disclaimer_en: string; disclaimer_zh: string;
};
import { BRAND } from "@/brand";

