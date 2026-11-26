/** Landing-page copy in English and Simplified Chinese. The app itself is English; Ask answers in whatever language
 *  you ask in. Chinese is chosen by /zh, ?lang=zh, or a Chinese browser on first visit. */
export type Lang = "en" | "zh";

export function initialLang(): Lang {
  const q = new URLSearchParams(window.location.search).get("lang");
  if (q === "zh" || q === "en") return q;
  if (window.location.pathname.startsWith("/zh")) return "zh";
  try { const saved = localStorage.getItem("plainsight.lang"); if (saved === "zh" || saved === "en") return saved; } catch { /* ignore */ }
  return navigator.language?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

const en = {
  nav: { product: "Product", security: "Security", pricing: "Pricing", faq: "FAQ", demo: "Try a demo", signIn: "Sign in", signOut: "Sign out", connect: "Connect a bank", other: "中文" },
  hero: {
    l1: "All your money,", l2: "in plain sight.", l3: "Every bank. One app.",
    body: "Stop logging in to five banking apps. Plainsight brings every checking account, card, loan and investment into one place, so balances, bills and spending finally add up — with a planner on hand when you need a second opinion.",
    connect: "Connect your bank", demo: "Explore a demo", off: "Bank linking isn't switched on for this deployment yet. The demos use the same screens.",
    signedIn: (n: string) => `Signed in as ${n}. Connect your first bank and it will stay linked and sync on its own.`,
    linked: (k: number) => `You have ${k} linked ${k === 1 ? "bank" : "banks"} in this browser.`, open: "Open my accounts",
  },
  ask: {
    eyebrow: "Ask Plainsight", h1: "Ask like a friend.", h2: "Hear back like a planner.",
    p1: "Ask in your own words, in any language. Plainsight weighs it against what you earn, how you usually spend, what's due and what your debt costs, then gives you a straight call, the charts behind it and one thing to do next.",
    p2: "The AI never does the arithmetic. It picks the calculations, Plainsight runs them on your transactions, and any reply with a number that didn't come out of them is thrown away.",
  },
  demos: {
    eyebrow: "Try it without a bank", h: "Step into a demo household",
    p: "Synthetic people with a year of realistic transactions. The numbers are calculated live, exactly as they would be for you.",
    inst: "institutions", us: "United States · USD", ca: "Canada · CAD", open: "Open", opening: "Opening…",
    csvT: "Prefer not to link a bank? Import a CSV.", csvB: "One account's export with date, description and amount columns. Read in memory, never saved.",
    choose: "Choose CSV", sample: "Sample file", empty: "That file is empty.", big: "That file is over 2 MB. Export at most two years of transactions and try again.",
    taglines: {} as Record<string, string>, names: {} as Record<string, string>,
  },
  product: {
    h1: "Every account you have.", h2: "One calm place to see them.",
    t1: "Every bank, one balance sheet", b1: "Checking at one bank, savings at another, a card, a 401(k), a loan. Plainsight lines them up and adds them up.",
    t2: "See what's coming", b2: "A 30-day forecast of your cash: every bill Plainsight expects and every steady paycheck, with the lowest point marked.",
    t3: "Bills before they land", b3: "Recurring charges found automatically, with the next date and a flag when a price goes up.",
    t4: "Uneven income, steady paycheck", b4: "Freelance or commission? Plainsight works out the largest fixed paycheck your history could always have paid, with tax held back.",
    t5: "Spot idle cash & silent leaks", b5: "See how much checking cash is earning nothing, what high-APR cards cost a year, and which subscriptions quietly crept up.",
    t6: "Stress-test life moves & share safely", b6: "Simulate a rent jump, sabbatical or faster debt payoff over 24 months — or export a privacy-safe monthly brief with dollar balances hidden.",
    payLabel: "Your paycheck: {amount} twice a month", upFrom: " · up from {amount}", low: "Lowest: {amount} on {date}",
    idleTag: "Idle checking radar", leakTag: "Silent leaks", scenarioTag: "24-month sandbox", shareTag: "Balances hidden",
  },
  trust: [
    ["Read-only by design", "Bank access through Plaid with the transactions product only. No transfers, no advances, nothing can leave your account."],
    ["AI that can't make up numbers", "The model chooses which calculations to run and writes the reply; every figure in it is checked against those calculations first."],
    ["Leave in one tap", "Delete your account and every bank is disconnected at Plaid and every record erased. Your data is never sold or used for ads."],
  ],
  tools: {
    eyebrow: "Free tools", h: "Two quick checks, no bank needed",
    afford: "Can I afford it?", subs: "Subscription check-up",
    income: "Take-home pay a month", essentials: "Rent, bills and other essentials a month", savings: "Savings you could spend",
    price: "What you want to buy", verdictTitle: "Plainsight's take",
    subsP: "Tick what you pay for. Most people underestimate this by about half.", perYear: "a year", perMonth: "a month",
  },
  vsAI: {
    h: "Why not just ask ChatGPT?",
    sub: "ChatGPT, Grok and Perplexity can read a bank account now too. Here is what a chat window still can't give you.",
    items: [
      ["It speaks first", "A chatbot waits to be asked. Plainsight writes you a brief every morning, warns you before a bill your cash can't cover and flags a price rise the week it happens."],
      ["Numbers you can trust", "Chatbots do the arithmetic in their heads. Here code does every calculation, and a reply carrying a number the calculations didn't produce is thrown out."],
      ["Your names stay with us", "Private Ask gives the AI aliases like “Merchant C”, never your merchants, accounts or banks, and never account numbers."],
      ["A money app, not a conversation", "Fix a category, set a rule, track a goal, manage a subscription in one tap, see the next two weeks day by day. It is all still there tomorrow."],
      ["Two countries, two languages", "US and Canadian banks side by side, in English or Chinese, with each currency kept apart."],
      ["$7.99, not $200", "ChatGPT's finance features launched on its $200-a-month Pro plan. Plainsight Plus is $7.99, and the free plan stays free."],
    ],
    note: "ChatGPT details as announced by OpenAI in May 2026; plans change, so check their site.",
  },
  compare: {
    h: "How Plainsight compares", note: "Official pricing pages checked November 25, 2026. Rocket Money has no annual plan; its figure annualizes the $7–14 choose-your-price Premium tier, not Premium+. Prices can change, so check each company before deciding.",
    cols: ["", "Plainsight", "Monarch", "Copilot", "YNAB", "Rocket Money"],
    rows: [
      ["A year of the paid plan", "$79.99", "$99.99", "$95", "$109", "$84–168"],
      ["Free plan, not just a trial", "Yes", "No", "No", "No", "Yes"],
      ["Works on", "Web, iPhone, Android", "Web, iPhone, Android", "iPhone, Mac", "Web, iPhone, Android", "Web, iPhone, Android"],
    ],
    ours: "The difference we focus on: a planner that answers “should I?” from your own transactions, in your own language, with every number checked.",
  },
  pricing: {
    h: "Simple pricing", p: "No trial that charges early, no phone call to cancel.",
    free: ["Free", "$0", "forever", ["2 banks", "90 days of history", "Net worth, cash, bills and subscriptions", "30-day cash forecast and goals", "10 AI answers a month"]],
    plus: ["Plus", "$7.99", "a month, or $79.99 a year (two months free)", []],
    compare: [["Banks", "2", "Unlimited"], ["History", "90 days", "Full"], ["Ask answers", "10 a month", "Unlimited"]],
    plusIntro: "Everything in Free, with the limits lifted.",
    start: "Start free", get: "Get Plus",
  },
  faq: {
    h: "Questions, answered",
    items: [
      ["Is it safe to connect my bank?", "Plainsight connects through Plaid, a bank-connection network used by finance apps across the US and Canada. Your bank login goes to Plaid, never to us, and the access is read-only: nothing can move money. Disconnect a bank or delete your account and the access ends."],
      ["What does the AI see?", "With Private Ask, which is on by default: your question and the computed figures it needs, with every merchant, account and bank name swapped for an alias like “Merchant C”. Never account numbers or logins. Plainsight puts the names back on its own server, does all the arithmetic itself and checks every reply against it."],
      ["Which banks work?", "Thousands of banks, card issuers, brokerages and lenders in the US and Canada, from Chase and Bank of America to TD, Wealthsimple and local credit unions."],
      ["How is this different from my bank's app?", "Your bank's app shows that bank. Plainsight shows all of them together: one net worth, every bill, every subscription, and a 30-day forecast across every account."],
      ["Can I ask in Chinese?", "Yes. Chinese is a first-class path: the same checked calculations, answered in Chinese. You can also ask in Spanish, French and other languages."],
      ["How do I cancel?", "From Settings — no phone call, no email, no retention script. Deleting your account erases everything."],
    ],
  },
  footer: { blurb: "Every bank, one app. Read-only. Not financial or tax advice. Never moves money.", product: "Product", features: "Features", explore: "Explore", demo: "Demo", api: "API reference" },
};

const zh: typeof en = {
  nav: { product: "产品", security: "安全", pricing: "价格", faq: "常见问题", demo: "试用演示", signIn: "登录", signOut: "退出", connect: "连接银行", other: "EN" },
  hero: {
    l1: "你所有的钱，", l2: "一目了然。", l3: "所有银行，一处看清。",
    body: "不用再在五个银行 App 之间来回切换。Plainsight 把你所有的储蓄、信用卡、贷款和投资账户放在一起，余额、账单和消费终于能对得上；需要拿主意的时候，还有一位理财规划师随时在线。",
    connect: "连接我的银行", demo: "看看演示", off: "这个部署还没有开启银行连接，演示用的是同样的界面。",
    signedIn: (n: string) => `已登录：${n}。连接你的第一家银行，之后会自动同步。`,
    linked: (k: number) => `这个浏览器里已连接 ${k} 家银行。`, open: "打开我的账户",
  },
  ask: {
    eyebrow: "问问 Plainsight", h1: "像问朋友一样问，", h2: "像规划师一样答。",
    p1: "用你自己的话问，中文英文都行。Plainsight 会结合你的收入、平时的消费习惯、即将到期的账单和负债成本，给你一个明确的建议、背后的图表，以及下一步该做什么。",
    p2: "AI 从不自己算数。它只负责挑选要做的计算，由 Plainsight 用你的真实交易算出结果；回答里出现任何不是算出来的数字，都会被直接丢弃。",
  },
  demos: {
    eyebrow: "不用连接银行也能试", h: "走进一个演示家庭",
    p: "虚构的人物，一整年逼真的交易记录。所有数字都是实时计算的，和你真实使用时一模一样。",
    inst: "家机构", us: "美国 · 美元", ca: "加拿大 · 加元", open: "打开", opening: "正在打开…",
    csvT: "不想连接银行？导入 CSV。", csvB: "一个账户导出的文件，包含日期、描述和金额列。只在内存中读取，不会保存。",
    choose: "选择 CSV", sample: "示例文件", empty: "这个文件是空的。", big: "文件超过 2 MB，请最多导出两年的交易再试。",
    taglines: { maya: "俄勒冈州波特兰 · 3–6 个客户 · 两次收款之间间隔很长", diego: "得州奥斯汀 · 每周平台结算 + 一份小工资", priya: "安大略省多伦多 · 加元 · Sam 领工资，Priya 接翻译单" },
    names: { maya: "Maya，自由职业产品设计师", diego: "Diego，外卖骑手 + 兼职咖啡师", priya: "Priya 和 Sam，一份工资 + 自由翻译" },
  },
  product: {
    h1: "你所有的账户，", h2: "在一个安静的地方看清楚。",
    t1: "所有银行，一张资产表", b1: "这家银行的支票账户、那家银行的储蓄、信用卡、401(k)、贷款，Plainsight 全部排在一起、加在一起。",
    t2: "提前看到接下来的钱", b2: "未来 30 天的现金预测：每一笔预计的账单、每一笔固定工资，并标出余额最低的那天。",
    t3: "账单到来之前就知道", b3: "自动找出周期性扣款，告诉你下次扣款日期，涨价时提醒你。",
    t4: "收入不稳定，工资也能稳定", b4: "自由职业或提成收入？Plainsight 根据你的历史，算出一份始终发得出的固定“工资”，并预留好税。",
    t5: "揪出闲置现金与隐形漏水", b5: "一眼算出活期里有多少钱在白白睡大觉、高息信用卡一年吃掉多少利息、哪些订阅悄悄涨了价。",
    t6: "人生决策沙盘与脱敏分享卡", b6: "用真实数据推演换房、休假 Gap 或加速还债的 24 个月走势；还能一键生成隐藏具体余额的高清月度体检卡。",
    payLabel: "你的工资：每月两次，每次 {amount}", upFrom: " · 从 {amount} 涨价", low: "最低：{date} {amount}",
    idleTag: "闲置现金雷达", leakTag: "隐形年化漏水", scenarioTag: "24 个月推演", shareTag: "隐藏真实金额",
  },
  trust: [
    ["天生只读", "通过 Plaid 连接，只开通交易数据权限。不能转账、不能借款，任何钱都不会离开你的账户。"],
    ["AI 编不了数字", "模型只决定做哪些计算并组织语言；回答里的每个数字都会先和计算结果核对。"],
    ["一键离开", "删除账户后，所有银行连接都会在 Plaid 断开，所有记录都会清除。你的数据从不出售，也不用于广告。"],
  ],
  tools: {
    eyebrow: "免费小工具", h: "两个快速检查，不用连接银行",
    afford: "我买得起吗？", subs: "订阅体检",
    income: "每月到手收入", essentials: "每月房租、账单等必需开支", savings: "可以动用的存款",
    price: "想买的东西多少钱", verdictTitle: "Plainsight 的看法",
    subsP: "勾选你正在付费的订阅。大多数人会低估一半左右。", perYear: "每年", perMonth: "每月",
  },
  vsAI: {
    h: "为什么不直接问 ChatGPT？",
    sub: "ChatGPT、Grok、Perplexity 现在也能读银行账户了。但有些事，聊天框给不了你。",
    items: [
      ["它会主动开口", "聊天机器人只会等你提问。Plainsight 每天早上给你写一份简报，在现金不够付账单之前提醒你，订阅涨价当周就告诉你。"],
      ["数字靠得住", "聊天机器人靠“心算”。这里每一个数都由程序算出，回答里出现任何没算过的数字都会被直接拦下。"],
      ["名字留在我们这里", "私密模式下，AI 只看到“商家 C”这样的化名，看不到你的商家、账户和银行，更看不到账号。"],
      ["是理财工具，不是一段对话", "改分类、设规则、追目标、一键管理订阅、按天看未来两周，明天打开都还在。"],
      ["两个国家，两种语言", "美国和加拿大的银行放在一起看，中英文随意切换，各币种分开计算。"],
      ["$7.99，不是 $200", "ChatGPT 的理财功能首发在每月 $200 的 Pro 套餐。Plainsight Plus 每月 $7.99，免费版永久免费。"],
    ],
    note: "ChatGPT 信息来自 OpenAI 2026 年 5 月的发布，套餐可能调整，请以其官网为准。",
  },
  compare: {
    h: "和其他产品比一比", note: "官方定价页核查于 2026 年 11 月 25 日。Rocket Money 没有年费；表中数字把 $7–14 自选月费的 Premium 档折算成一年，不包括 Premium+。价格会变化，决定前请以各公司官网为准。",
    cols: ["", "Plainsight", "Monarch", "Copilot", "YNAB", "Rocket Money"],
    rows: [
      ["付费版一年", "$79.99", "$99.99", "$95", "$109", "$84–168"],
      ["有永久免费版（不只是试用）", "有", "没有", "没有", "没有", "有"],
      ["可用平台", "网页、iPhone、安卓", "网页、iPhone、安卓", "iPhone、Mac", "网页、iPhone、安卓", "网页、iPhone、安卓"],
    ],
    ours: "我们专注的不同点：根据你自己的交易回答“该不该花”的规划师，用你的语言回答，每个数字都经过核对。",
  },
  pricing: {
    h: "简单的价格", p: "不会提前扣费的试用，也不用打电话才能取消。",
    free: ["免费版", "$0", "永久", ["2 家银行", "90 天历史", "净资产、现金、账单和订阅", "30 天现金预测和目标", "每月 10 次 AI 回答"]],
    plus: ["Plus", "$7.99", "每月；年付 $79.99，省两个月", []],
    compare: [["银行", "2 家", "不限"], ["历史", "90 天", "全部"], ["Ask 回答", "每月 10 次", "不限"]],
    plusIntro: "包含免费版的一切，并解除这些限制。",
    start: "免费开始", get: "开通 Plus",
  },
  faq: {
    h: "常见问题",
    items: [
      ["连接银行安全吗？", "Plainsight 通过 Plaid 连接，这是美国和加拿大许多理财 App 使用的银行连接网络。你的银行登录信息只交给 Plaid，不经过我们；权限是只读的，任何人都无法动你的钱。断开银行或删除账户，权限立即终止。"],
      ["AI 能看到什么？", "私密模式默认开启：AI 只拿到你的问题和回答所需的计算结果，所有商家、账户和银行名称都换成“商家 C”这样的化名，账号和登录信息一概看不到。真名由 Plainsight 在自己的服务器上换回来；所有计算由 Plainsight 完成，AI 的回答还会和计算结果逐一核对。"],
      ["支持哪些银行？", "美国和加拿大的数千家银行、信用卡、券商和贷款机构，从 Chase、美国银行到 TD、Wealthsimple，以及本地信用社。"],
      ["和银行自己的 App 有什么不同？", "银行 App 只显示它自己。Plainsight 把所有银行放在一起：一个净资产、所有账单、所有订阅，以及跨所有账户的 30 天预测。"],
      ["可以用中文提问吗？", "可以。中文是完整支持的路径：同样经过核对的计算，用中文回答。也可以用西班牙语、法语等其他语言提问。"],
      ["怎么取消？", "在设置里就能取消，不用打电话、不用发邮件、没有挽留话术。删除账户会清除所有数据。"],
    ],
  },
  footer: { blurb: "所有银行，一个 App。只读，不提供理财或税务建议，从不动你的钱。", product: "产品", features: "功能", explore: "探索", demo: "演示", api: "API 文档" },
};

export const COPY = { en, zh };
export type Copy = typeof en;
