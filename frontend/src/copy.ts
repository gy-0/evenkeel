import { BRAND } from "@/brand";

/** Landing-page copy in English and Simplified Chinese. Which one shows is i18n.getAppLang's rule. Rules (AGENTS.md): sentence case, one idea per line, no competitor or AI-vendor names. */
export type Lang = "en" | "zh";

const en = {
  closeSample: {
    "label": "Synthetic household · Maya",
    "heading": "What counted in July?",
    "payment": "Credit card payment",
    "paymentNote": "The purchases already count when they post. Paying the card settles the balance without adding to spending.",
    "refund": "Amazon refund",
    "refundNote": "Amazon returned money from a purchase. The deposit is a refund, not earned income.",
    "income": "Earned income",
    "spend": "Spending",
    "outcome": "Download the sample ZIP for a printable worksheet, account totals and the underlying transactions as CSV.",
    "open": "Open Maya’s latest sample month"
  },
  preview: {
    label: "Example statement", date: "November 18",
    accounts: "Account balances", ledger: "Transaction ledger", all: "All banks", filter: "Filter transactions by bank",
    checking: "Checking", savings: "Savings", card: "Credit card · owed",
    pay: "Payroll deposit", market: "Maple Market", coffee: "Corner Coffee", interest: "Savings interest",
    foot: "Illustrative accounts and transactions. Amounts stay in their original currency.",
  },
  nav: { how: "How it works", calc: "Calculator", security: "Privacy", pricing: "Pricing", faq: "FAQ", signIn: "Sign in", signOut: "Sign out", connect: "Connect a bank", other: "中文", cards: "Card matcher" },
  hero: {
    h: "All your money, in one place.",
    sub1: "Every bank, card, loan and investment in one screen — one balance, one transaction list, instead of logging into five bank apps.",
    sub2: "Explore the demo without signing in, or connect your own accounts through Plaid.",
    connect: "Connect your bank", demo: "See a demo", opening: "Opening…",
    meta: ["Free for 2 banks", "Read-only", "US and Canada", "English and 中文"],
    more: "More demos:", csv: "import a CSV", or: "or",
    off: "Bank linking is unavailable here. You can still explore the demo.",
    signedIn: (n: string) => `Signed in as ${n}. Connect your first bank and it will stay linked and sync on its own.`,
    linked: (k: number) => `${k} ${k === 1 ? "bank is" : "banks are"} linked in this browser from before accounts were needed. Create an account to keep ${k === 1 ? "it" : "them"}; the link then leaves this browser.`, open: "Create account", forget: "Remove",
    names: { maya: "Maya", diego: "Diego", priya: "Priya and Sam", sam: "Sam Torres" } as Record<string, string>,
  },
  how: {
    h: "How it works",
    steps: [
      ["Choose your banks", "Sign in, then choose the accounts to share at a supported US or Canadian institution."],
      ["Compare balances", "See where your cash sits and what you owe on your cards, account by account."],
      ["Follow a transaction", "Look up a merchant across connected accounts without opening each bank separately."],
    ] as [string, string][],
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
    h: "What you share",
    items: [
      ["Read-only", "We connect through Plaid with transactions access only. Nothing can move money."],
      ["Specific answers", "Ask sees your real accounts and transactions, so it names the merchant and the charge. Never your account numbers or bank logins."],
      ["Never sold", "We do not sell your account or transaction data."],
      ["Delete anytime", "Remove a bank or delete your account from Settings. We tell you if Plaid can’t confirm disconnection."],
    ] as [string, string][],
    canH: "What we can see", can: ["Balances and transactions", "Account names and the last four digits"],
    cantH: "What we can't", cant: ["Your bank password", "Move, send or borrow money"], contact: "Questions about your data?",
  },
  pricing: {
    h: "Simple pricing", p: "Checking balances is free. With Plus, take home a monthly reconciliation package for your connected accounts.",
    free: { name: "Free", price: "$0", note: "forever", items: ["2 banks and 90 days of history", "Account balances and transaction history", "Two-week calendar of what's coming", "Bills and subscriptions", "10 Ask answers a month"] },
    plus: {
      name: "Plus", price: "$7.99", note: "a month, or $79.99 a year",
      items: ["Monthly close package: totals by currency, transaction ledger and coverage notes", "Push alerts when money lands, and before a bill your cash can't cover", "Price rises and quarterly tax reminders", "What-if scenarios over 24 months", "Unlimited banks and full history", "Unlimited Ask"],
    },
    cancel: "Cancel in the app, in one tap. Your transaction CSV stays free.",
    soon: "Coming soon", soonNote: "Plus isn't on sale yet. Everything in Free works today.",
    tellme: "Register interest in Plus",
    start: "Start free", get: "Get Plus",
  },
  faq: {
    h: "Questions, answered",
    items: [
      ["Is it safe to connect my bank?", `${BRAND} connects through Plaid, a bank-connection network used by finance apps across the US and Canada. Your bank login goes to Plaid, never to us, and the access is read-only: nothing can move money. You can remove a bank at any time and check its access at my.plaid.com.`],
      ["How is “safe to spend” worked out?", "Cash in checking and savings, minus bills due before your next income, minus tax set aside if you pay your own, minus a cushion for essentials. The cushion grows when your income is uneven. Tap the number in the app to see every line."],
      ["What does the AI see?", `A third-party AI model writes Ask's replies. It sees your question and the accounts, merchants and transactions it needs to answer well, so it can tell you exactly where the money went. It never sees account numbers or bank logins, and ${BRAND} does the arithmetic and checks every figure in the reply.`],
      ["Which banks work?", "Search for your institution in Plaid when you connect. Availability depends on the bank and the account."],
      ["How do I cancel?", "If you have a paid subscription, open Settings → Manage subscription to cancel renewal. Deleting your account is a separate step that removes your stored bank data."],
    ] as [string, string][],
  },
  demos: { empty: "That file is empty.", big: "That file is over 2 MB. Export at most two years of transactions and try again." },
  footer: { blurb: "All your money, in one place. Read-only, never moves money. Not financial or tax advice.", product: "Product", explore: "Explore", demo: "Demo",
    legal: "Legal", privacy: "Privacy policy", terms: "Terms of use", contact: "Contact" },
};

const zh: typeof en = {
  closeSample: {
    "label": "合成家庭样本 · Maya",
    "heading": "七月的收支怎么算？",
    "payment": "信用卡还款",
    "paymentNote": "刷卡消费在入账时已经计入支出。还款是偿还欠款，不再算一笔消费。",
    "refund": "亚马逊退款",
    "refundNote": "这笔入账是商家退回的购物款。月结把它列为「其他入账」，不计入劳动收入。",
    "income": "劳动收入",
    "spend": "支出",
    "outcome": "示例 ZIP 包含可打印的月结核对表，以及各账户汇总和逐笔交易的 CSV 文件。",
    "open": "打开 Maya 最近一期的示例月结单"
  },
  preview: {
    label: "示例对账单", date: "11 月 18 日",
    accounts: "账户余额", ledger: "交易明细", all: "所有银行", filter: "按银行筛选交易",
    checking: "支票账户", savings: "储蓄账户", card: "信用卡 · 待还",
    pay: "工资入账", market: "枫叶超市", coffee: "街角咖啡", interest: "储蓄利息",
    foot: "示例账户与交易，金额均按原币种列示。",
  },
  nav: { how: "怎么用", calc: "计算器", security: "隐私", pricing: "价格", faq: "常见问题", signIn: "登录", signOut: "退出", connect: "连接银行", other: "EN", cards: "信用卡匹配" },
  hero: {
    h: "所有的钱，都在一处。",
    sub1: "每一家银行、信用卡、贷款和投资，一个余额、一份流水，不用再挨家登录银行的 App。",
    sub2: "不用登录就能体验演示，也可以通过 Plaid 连接自己的账户。",
    connect: "连接我的银行", demo: "看看演示", opening: "正在打开…",
    meta: ["两家银行免费", "只读", "美国和加拿大", "中英双语"],
    more: "更多演示：", csv: "导入 CSV", or: "或",
    off: "暂时无法连接银行，你仍然可以体验演示。",
    signedIn: (n: string) => `已登录：${n}。连接你的第一家银行，之后会自动同步。`,
    linked: (k: number) => `这个浏览器里还留着 ${k} 家银行的连接，是在需要账户之前连的。创建账户就能保留，之后连接不再留在这个浏览器里。`, open: "创建账户", forget: "移除",
    names: { maya: "Maya", diego: "Diego", priya: "Priya 和 Sam", sam: "Sam Torres" },
  },
  how: {
    h: "怎么用",
    steps: [
      ["选择银行和账户", "登录后，在 Plaid 支持的美国或加拿大金融机构中选择想连接的账户。"],
      ["查看各账户余额", "逐个查看账户里的存款和信用卡待还金额。"],
      ["查找一笔交易", "在已连接账户的明细中查找同一家商户，不必分别打开银行应用。"],
    ],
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
    h: "连接后，会共享什么？",
    items: [
      ["只读", "通过 Plaid 连接，只开通交易数据权限。任何人都动不了你的钱。"],
      ["回答具体", "Ask 看得到你真实的账户和交易，所以能说出是哪家商家、哪一笔。账号和银行登录信息从不发出。"],
      ["从不出售", "我们不会出售你的账户信息或交易数据。"],
      ["随时删除", "可以移除单家银行，也可在设置中删除账户。若 Plaid 未确认断开，会明确提示。"],
    ],
    canH: "我们能看到", can: ["余额和交易记录", "账户名称和尾号后四位"],
    cantH: "我们做不到", cant: ["看到你的银行密码", "转账、付款或借钱"], contact: "对你的数据有疑问？",
  },
  pricing: {
    h: "简单的价格", p: "看余额、查流水免费。Plus 帮你整理每月的跨行收支，带走一份可以留档、核对的月结材料。",
    free: { name: "免费版", price: "$0", note: "永久", items: ["2 家银行，90 天历史", "账户余额与交易明细", "未来两周日历", "账单和订阅", "每月 10 次提问"] },
    plus: {
      name: "Plus", price: "$7.99", note: "每月，或每年 $79.99",
      items: ["跨行月结包：分币种汇总、逐笔明细和数据范围说明", "钱到账、账单现金不够时推送提醒", "订阅涨价和季度税提醒", "「假如…」24 个月情景模拟", "银行数量和历史不限", "提问不限次数"],
    },
    cancel: "在 App 里一键取消。流水 CSV 仍然免费。",
    soon: "即将开放", soonNote: "Plus 还没有开始销售。免费版的功能现在都能用。",
    tellme: "登记 Plus 意向",
    start: "免费开始", get: "开通 Plus",
  },
  faq: {
    h: "常见问题",
    items: [
      ["连接银行安全吗？", `${BRAND} 通过 Plaid 连接，这是美国和加拿大许多理财 App 使用的银行连接网络。你的银行登录信息只交给 Plaid，不经过我们；权限是只读的，任何人都无法动你的钱。可随时移除银行，并在 my.plaid.com 核查访问权限。`],
      ["“能放心花”是怎么算的？", "支票和储蓄账户里的现金，减去下次进账前要付的账单，减去要留的税（如果你自己交税），再减去必要开支的安全垫。收入越不稳定，安全垫留得越厚。在 App 里点一下这个数字，就能看到每一行。"],
      ["AI 能看到什么？", `Ask 的回答由第三方 AI 模型撰写。它能看到你的问题，以及回答所需的账户、商家和交易明细，所以能告诉你钱具体花在了哪里。账号和银行登录信息从不发出；所有计算由 ${BRAND} 完成，回答里的每个数字都会核对`],
      ["支持哪些银行？", "连接时可以在 Plaid 中搜索你的金融机构。是否支持取决于银行和账户类型。"],
      ["怎么取消？", "如果已经订阅，可在「设置 → 管理订阅」中取消续费。删除账户是另一项操作，会清除我们保存的银行数据。"],
    ],
  },
  demos: { empty: "这个文件是空的。", big: "文件超过 2 MB，请最多导出两年的交易再试。" },
  footer: { blurb: "所有的钱，都在一处。只读，从不动你的钱。不提供理财或税务建议。", product: "产品", explore: "探索", demo: "演示",
    legal: "条款", privacy: "隐私政策", terms: "使用条款", contact: "联系我们" },
};

export const COPY = { en, zh };
export type Copy = typeof en;
