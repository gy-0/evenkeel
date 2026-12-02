/**
 * Six months of daily balances for the landing story's demo accounts, worked backwards from today's balances so
 * the last day is exactly the ledger the story shows. Integer cents throughout. Each account moves the way that
 * kind of account moves: pay lands on the 1st and 15th, rent leaves on the 1st, the card fills up and is paid on
 * the 20th, the loan shrinks by its payment, investments follow one seeded market. About three months ago a trip, a car repair
 * and a soft market make the month that went sideways.
 */
export type Kind = "checking" | "savings" | "retirement" | "brokerage" | "card" | "loan";

export const STORY_DAYS = 183;

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** balances[account][day], day 0 is 182 days ago and the last day is `today`. */
export function storyHistory(today: Date, accounts: { kind: Kind; cents: number }[]): { dates: Date[]; balances: number[][] } {
  const N = STORY_DAYS;
  const dates = Array.from({ length: N }, (_, d) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - (N - 1 - d)));
  const rand = seeded(20261202);
  const cardSpend: number[] = [], cashSpend: number[] = [], market: number[] = [];
  for (let d = 0; d < N; d++) {
    const weekend = dates[d].getDay() % 6 === 0;
    const rough = d >= N - 102 && d <= N - 76;
    cardSpend.push(Math.round(1200 + rand() * 7800) + (d === N - 96 ? 580000 : 0) + (d === N - 88 ? 240000 : 0));
    cashSpend.push(rand() < 0.4 ? Math.round(500 + rand() * 3500) : 0);
    market.push(weekend ? 0 : (rand() - 0.5) * 0.02 + 0.0007 - (rough ? 0.0075 : 0));
  }
  // What each day adds to an account, given the day before; a market account also grows by that day's return.
  const step = (kind: Kind, d: number) => {
    const dom = dates[d].getDate();
    // The card is paid in full on the 20th: the statement, the last 31 days of spending (an average day before the window starts).
    const cardPay = dom === 20 ? cardSpend.slice(Math.max(0, d - 31), d).reduce((s, x) => s + x, 0) + Math.max(0, 31 - d) * 5100 : 0;
    switch (kind) {
      case "checking": return (dom === 1 || dom === 15 ? 485000 : 0) - (dom === 1 ? 310000 : 0) - (dom === 5 ? 100000 : 0)
        - (dom === 10 ? 42000 : 0) - (dom === 16 ? 50000 : 0) - cardPay - cashSpend[d];
      case "savings": return (dom === 5 ? 100000 : 0) + (dom === 28 ? 6100 : 0);
      case "brokerage": return dom === 16 ? 50000 : 0;
      case "card": return cardPay - cardSpend[d];
      case "loan": return (dom === 10 ? 42000 : 0) - (dom === 1 ? 6500 : 0);
      default: return 0;
    }
  };
  const gain = (kind: Kind, d: number) => (kind === "retirement" ? market[d] : kind === "brokerage" ? market[d] * 1.3 : 0);
  const balances = accounts.map((a) => {
    const out = new Array<number>(N);
    out[N - 1] = a.cents;
    for (let d = N - 1; d > 0; d--) out[d - 1] = Math.round((out[d] - step(a.kind, d)) / (1 + gain(a.kind, d)));
    return out;
  });
  return { dates, balances };
}
