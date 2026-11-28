/** Landing-page copy in English and Simplified Chinese. Chinese is chosen by /zh, ?lang=zh, or a Chinese browser
 *  on first visit. Rules (AGENTS.md): sentence case, one idea per line, no competitor or AI-vendor names. */
export type Lang = "en" | "zh";

export function initialLang(): Lang {
  const q = new URLSearchParams(window.location.search).get("lang");
  if (q === "zh" || q === "en") return q;
  if (window.location.pathname.startsWith("/zh")) return "zh";
  try { const saved = localStorage.getItem("plainsight.lang"); if (saved === "zh" || saved === "en") return saved; } catch { /* ignore */ }
  return navigator.language?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

const en = {
  nav: { how: "How it works", calc: "Calculator", security: "Privacy", pricing: "Pricing", faq: "FAQ", signIn: "Sign in", signOut: "Sign out", connect: "Connect a bank", other: "中文" },
  hero: {
    h: "Know what's safe to spend.",
    sub1: "Every bank in one place, and one honest number: what you can spend before money comes in next.",
    sub2: "Bills, taxes and a cushion are already set aside.",
    connect: "Connect your bank", demo: "See a demo", opening: "Opening…",
    meta: ["Free for 2 banks", "Read-only", "US and Canada", "English and 中文"],
    more: "More demos:", csv: "import a CSV", or: "or",
    off: "Bank linking isn't switched on for this deployment yet. The demo uses the same screens.",
    signedIn: (n: string) => `Signed in as ${n}. Connect your first bank and it will stay linked and sync on its own.`,
    linked: (k: number) => `${k} ${k === 1 ? "bank is" : "banks are"} linked in this browser from before accounts were needed. Create an account to keep ${k === 1 ? "it" : "them"}; the link then leaves this browser.`, open: "Create account", forget: "Remove",
    names: { maya: "Maya", diego: "Diego", priya: "Priya and Sam" } as Record<string, string>,
  },
  card: {
    today: "Today", example: "Example",
    label: "Safe to spend before money comes in next",
    perDay: (amount: string, days: number) => `About ${amount} a day for the next ${days} days`,
    cash: (n: number) => `Cash in ${n} accounts`, bills: "Bills before then", tax: "Tax set aside", cushion: "Cushion, 2 months of essentials", total: "Safe to spend",
    foot: "Every line is worked out by code from your transactions.",
  },
  how: {
    h: "How it works",
    steps: [
      ["Connect every account", "Checking, savings and cards at any bank in the US or Canada. Read-only, through Plaid."],
      ["We set aside what's spoken for", "Bills, income and the tax you'll owe are found in your transactions. No setup."],
      ["Check one number", "What's safe to spend, every day, with a heads-up before a bill your cash can't cover."],
    ] as [string, string][],
  },
  ask: {
    eyebrow: `Ask ${BRAND}`, h: "Ask before you buy.",
    p1: "Can I afford it? Is it enough? Ask in your own words, in English or Chinese.",
    p2: `${BRAND} runs the numbers on your real transactions. The AI only explains them, and a reply with a number the calculations didn't produce never reaches you.`,
    p3: "Tell it what no transaction shows, like a baby on the way, a move or a new job. It remembers only what you ask it to, and you can see and edit all of it.",
  },
  calc: {
    h: "How much is safe to spend?", p: "Try the same formula on your own numbers. Nothing leaves this page.",
    cash: "Cash in checking and savings", bills: "Bills due before your next income", essentials: "Essentials a month",
    cushion: "Cushion, in months", days: "Next income in", daysUnit: "days",
    ownTax: "I pay my own taxes", ownTaxHint: "freelance or 1099",
    rate: "Tax rate", income: "Income since your last tax payment",
    result: "Safe to spend",
    perDay: (amount: string, days: number) => `About ${amount} a day for ${days} ${days === 1 ? "day" : "days"}.`,
    short: (amount: string) => `${amount} short. Your cushion is covering the gap.`,
    lCash: "Cash", lBills: "Bills before next income", lTax: "Tax set aside", lCushion: (m: number) => `Cushion, ${m === 1 ? "1 month" : `${m} months`} of essentials`, lSafe: "Safe to spend",
    private: "Worked out in your browser. Nothing is saved or sent.",
    connect: "Get this every day", demo: "See it in a demo",
  },
  trust: {
    h: "Built to be trusted.",
    items: [
      ["Read-only", "We connect through Plaid with transactions access only. Nothing can move money."],
      ["Specific answers", "Ask sees your real accounts and transactions, so it names the merchant and the charge. Never your account numbers or bank logins."],
      ["Never sold", "No ads and no selling your data. Plus subscriptions are the whole business."],
      ["Delete anytime", "One tap disconnects every bank at Plaid and erases every record."],
    ] as [string, string][],
    canH: "What we can see", can: ["Balances and transactions", "Account names and the last four digits"],
    cantH: "What we can't", cant: ["Your bank password", "Move, send or borrow money"], contact: "Questions about your data?",
  },
  pricing: {
    h: "Simple pricing", p: `Start free. Upgrade when you want ${BRAND} to speak first.`,
    free: { name: "Free", price: "$0", note: "forever", items: ["2 banks and 90 days of history", "Safe to spend, with taxes set aside", "Two-week calendar of what's coming", "Bills and subscriptions", "10 Ask answers a month"] },
    plus: {
      name: "Plus", price: "$7.99", note: "a month, or $79.99 a year",
      items: ["Alerts when money lands, and before a bill your cash can't cover", "Price rises and quarterly tax reminders", "What-if scenarios over 24 months", "Unlimited banks and full history", "Unlimited Ask"],
    },
    cancel: "Cancel in the app, in one tap. Your data export is always free.",
    soon: "Coming soon", soonNote: "Plus isn't on sale yet. Everything in Free works today.",
    start: "Start free", get: "Get Plus",
  },
  faq: {
    h: "Questions, answered",
    items: [
      ["Is it safe to connect my bank?", `${BRAND} connects through Plaid, a bank-connection network used by finance apps across the US and Canada. Your bank login goes to Plaid, never to us, and the access is read-only: nothing can move money. Disconnect a bank or delete your account and the access ends.`],
      ["How is “safe to spend” worked out?", "Cash in checking and savings, minus bills due before your next income, minus tax set aside if you pay your own, minus a cushion for essentials. The cushion grows when your income is uneven. Tap the number in the app to see every line."],
      ["What does the AI see?", `A third-party AI model writes Ask's replies. It sees your question and the accounts, merchants and transactions it needs to answer well, so it can tell you exactly where the money went. It never sees account numbers or bank logins, and ${BRAND} does the arithmetic and checks every figure in the reply.`],
      ["Which banks work?", "Thousands of banks, card issuers, brokerages and lenders in the US and Canada, from Chase and Bank of America to TD, Wealthsimple and local credit unions."],
      ["How do I cancel?", "In the app, under Settings. No phone call, no email. Deleting your account erases everything."],
    ] as [string, string][],
  },
  demos: { empty: "That file is empty.", big: "That file is over 2 MB. Export at most two years of transactions and try again." },
  footer: { blurb: "Know what's safe to spend. Read-only, never moves money. Not financial or tax advice.", product: "Product", explore: "Explore", demo: "Demo",
    legal: "Legal", privacy: "Privacy policy", terms: "Terms of use", contact: "Contact" },
};

const zh: typeof en = {
  nav: { how: "怎么用", calc: "计算器", security: "隐私", pricing: "价格", faq: "常见问题", signIn: "登录", signOut: "退出", connect: "连接银行", other: "EN" },
  hero: {
    h: "能花多少，一眼就知道。",
    sub1: "所有银行放在一处，只给你一个诚实的数字：下一笔钱进来之前，你能放心花多少。",
    sub2: "账单、税和应急的钱，都已经替你留好。",
    connect: "连接我的银行", demo: "看看演示", opening: "正在打开…",
    meta: ["两家银行免费", "只读", "美国和加拿大", "中英双语"],
    more: "更多演示：", csv: "导入 CSV", or: "或",
    off: "这个部署还没有开启银行连接，演示用的是同样的界面。",
    signedIn: (n: string) => `已登录：${n}。连接你的第一家银行，之后会自动同步。`,
    linked: (k: number) => `这个浏览器里还留着 ${k} 家银行的连接，是在需要账户之前连的。创建账户就能保留，之后连接不再留在这个浏览器里。`, open: "创建账户", forget: "移除",
    names: { maya: "Maya", diego: "Diego", priya: "Priya 和 Sam" },
  },
  card: {
    today: "今天", example: "示例",
    label: "下一笔钱进来之前，能放心花",
    perDay: (amount: string, days: number) => `接下来 ${days} 天，每天约 ${amount}`,
    cash: (n: number) => `${n} 个账户里的现金`, bills: "这期间要付的账单", tax: "留给税的钱", cushion: "安全垫：2 个月必要开支", total: "能放心花",
    foot: "每一行都由程序根据你的交易算出。",
  },
  how: {
    h: "怎么用",
    steps: [
      ["连上所有账户", "美国和加拿大任何银行的支票、储蓄和信用卡，通过 Plaid 只读连接。"],
      ["该留的钱，替你留好", "账单、收入和要交的税，都从交易记录里自动找出来，不用你设置。"],
      ["每天看一个数字", "每天告诉你能放心花多少；现金不够付账单之前，会提前提醒你。"],
    ],
  },
  ask: {
    eyebrow: `Ask ${BRAND}`, h: "买之前，先问一句。",
    p1: "买得起吗？钱够不够用？用你自己的话问，中文英文都行。",
    p2: `数字都由 ${BRAND} 用你的真实交易算出，AI 只负责讲清楚。回答里出现没算过的数字，根本不会给你看到。`,
    p3: "交易看不出来的事，比如要生娃、要搬家、换了工作，你可以告诉它。它只记你让它记的，而且随时可见、可改、可删。",
  },
  calc: {
    h: "我能放心花多少？", p: "用你自己的数字试试同一套算法。所有内容只留在这个页面。",
    cash: "支票和储蓄账户里的现金", bills: "下次进账前要付的账单", essentials: "每月必要开支",
    cushion: "安全垫（几个月）", days: "距离下次进账", daysUnit: "天",
    ownTax: "我自己交税", ownTaxHint: "自由职业或 1099",
    rate: "税率", income: "上次缴税以来的收入",
    result: "能放心花",
    perDay: (amount: string, days: number) => `接下来 ${days} 天，每天约 ${amount}。`,
    short: (amount: string) => `还差 ${amount}，这部分要动用安全垫。`,
    lCash: "现金", lBills: "下次进账前的账单", lTax: "留给税的钱", lCushion: (m: number) => `安全垫：${m} 个月必要开支`, lSafe: "能放心花",
    private: "在你的浏览器里计算，不保存，也不上传。",
    connect: "每天帮我算", demo: "在演示里看看",
  },
  trust: {
    h: "值得托付，是设计出来的。",
    items: [
      ["只读", "通过 Plaid 连接，只开通交易数据权限。任何人都动不了你的钱。"],
      ["回答具体", "Ask 看得到你真实的账户和交易，所以能说出是哪家商家、哪一笔。账号和银行登录信息从不发出。"],
      ["从不出售", "没有广告，也不卖你的数据。我们只靠 Plus 订阅赚钱。"],
      ["随时删除", "一键断开所有银行连接，所有记录全部清除。"],
    ],
    canH: "我们能看到", can: ["余额和交易记录", "账户名称和尾号后四位"],
    cantH: "我们做不到", cant: ["看到你的银行密码", "转账、付款或借钱"], contact: "对你的数据有疑问？",
  },
  pricing: {
    h: "简单的价格", p: `免费开始。想让 ${BRAND} 主动提醒你时，再升级。`,
    free: { name: "免费版", price: "$0", note: "永久", items: ["2 家银行，90 天历史", "能放心花（已扣税）", "未来两周日历", "账单和订阅", "每月 10 次提问"] },
    plus: {
      name: "Plus", price: "$7.99", note: "每月，或每年 $79.99",
      items: ["钱到账、账单现金不够时主动提醒", "订阅涨价和季度税提醒", "「假如…」24 个月情景模拟", "银行数量和历史不限", "提问不限次数"],
    },
    cancel: "在 App 里一键取消。数据导出永远免费。",
    soon: "即将开放", soonNote: "Plus 还没有开始销售。免费版的功能现在都能用。",
    start: "免费开始", get: "开通 Plus",
  },
  faq: {
    h: "常见问题",
    items: [
      ["连接银行安全吗？", `${BRAND} 通过 Plaid 连接，这是美国和加拿大许多理财 App 使用的银行连接网络。你的银行登录信息只交给 Plaid，不经过我们；权限是只读的，任何人都无法动你的钱。断开银行或删除账户，权限立即终止。`],
      ["“能放心花”是怎么算的？", "支票和储蓄账户里的现金，减去下次进账前要付的账单，减去要留的税（如果你自己交税），再减去必要开支的安全垫。收入越不稳定，安全垫留得越厚。在 App 里点一下这个数字，就能看到每一行。"],
      ["AI 能看到什么？", `Ask 的回答由第三方 AI 模型撰写。它能看到你的问题，以及回答所需的账户、商家和交易明细，所以能告诉你钱具体花在了哪里。账号和银行登录信息从不发出；所有计算由 ${BRAND} 完成，回答里的每个数字都会核对`],
      ["支持哪些银行？", "美国和加拿大的数千家银行、信用卡、券商和贷款机构，从 Chase、美国银行到 TD、Wealthsimple，以及本地信用社。"],
      ["怎么取消？", "在 App 的设置里就能取消，不用打电话，也不用发邮件。删除账户会清除所有数据。"],
    ],
  },
  demos: { empty: "这个文件是空的。", big: "文件超过 2 MB，请最多导出两年的交易再试。" },
  footer: { blurb: "能花多少，一眼就知道。只读，从不动你的钱。不提供理财或税务建议。", product: "产品", explore: "探索", demo: "演示",
    legal: "条款", privacy: "隐私政策", terms: "使用条款", contact: "联系我们" },
};

export const COPY = { en, zh };
export type Copy = typeof en;import { BRAND } from "@/brand";

