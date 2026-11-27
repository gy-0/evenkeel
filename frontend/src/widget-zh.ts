/** Chinese rendering for the fixed widget templates Ask answers with. The server builds the numbers in
 *  English templates; here each known string — titles, row labels, notes, meter legends — gets its Chinese
 *  counterpart. Anything unknown (a merchant's name, a dynamic category) passes through untouched. */

const EXACT: Record<string, string> = {
  // titles
  "How the safe-to-spend number is made": "能放心花的数是这么算出来的",
  "Bills coming up": "接下来要付的账单",
  "Months of essentials your cash covers": "现金能覆盖几个月的必需开支",
  "Where a typical month's income goes": "一个月的收入通常去哪",
  "Income by month": "每月收入",
  "Kept each month (in minus out)": "每月攒下的（进减出）",
  "Money coming in": "将要到账的钱",
  "The same spending, month by month": "同样的花法，逐月对比",
  "A year of interest, account by account": "一年的利息，逐账户",
  "Each subscription, per month": "每个订阅，每月",
  "What you own and owe": "你的资产与负债",
  "Net worth by month": "净资产逐月",
  "Your cash": "你的现金",
  "Against what you keep each month": "和你每月能攒下的比",
  // row labels
  Cash: "现金",
  "Bills before then": "那之前的账单",
  "Tax set aside": "留给税",
  "Safety cushion": "安全垫",
  "Safe to spend": "能放心花",
  "This purchase": "这笔消费",
  "Your biggest in a year": "一年里最大的一笔",
  "So far": "到目前为止",
  "With this purchase": "算上这笔",
  "A usual month": "平常的一个月",
  "Usually left over": "通常能剩下",
  Essentials: "必需开支",
  "Everything else": "其他花销",
  Kept: "攒下的",
  Assets: "资产",
  Owed: "负债",
  "Net worth": "净资产",
  Available: "可用",
  "Set aside": "已留出来",
  "Bills, next 30 days": "未来 30 天的账单",
  // notes
  "Cash minus bills, tax set aside and your cushion": "现金减去账单、留出的税和你的安全垫",
  "You spent more than you earned on average": "平均下来，你花的比挣的多",
  "Cost in colour, savings yield muted — a simple estimate from today's balance and rate": "彩色是利息成本，灰色是存款收益——按当前余额和利率的粗略估算",
  "total income": "总收入",
  // meter legends
  months: "个月",
};

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Against your usual (.+)$/, (m) => `和你平常的${m[1]}比`],
  [/^(.+) this month$/, (m) => `本月的${m[1]}`],
  [/^Your typical (.+)$/, (m) => `你平常的${m[1]}`],
];

export function zhWidget(s: string): string {
  if (EXACT[s]) return EXACT[s];
  for (const [re, fn] of PATTERNS) {
    const m = s.match(re);
    if (m) return fn(m);
  }
  return s;
}

export function zhMeterMark(m: number, first: boolean): string {
  return first ? `${m} 至少` : `${m} 稳`;
}
