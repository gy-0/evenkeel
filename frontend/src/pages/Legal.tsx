import { useEffect } from "react";
import { Brand } from "@/components/Brand";
import { BRAND, SUPPORT_EMAIL } from "@/brand";

type Kind = "privacy" | "terms";
type Section = { h: string; p: (string | string[])[] };
type Doc = { title: string; updated: string; lead: string; sections: Section[] };

const UPDATED = { en: "Last updated November 30, 2026", zh: "最后更新：2026 年 11 月 30 日" };

const PRIVACY: Record<"en" | "zh", Doc> = {
  en: {
    title: "Privacy policy", updated: UPDATED.en,
    lead: `${BRAND} shows you your own money. This page says, in plain words, what it reads, what it keeps, who helps run it, and how to make it forget you.`,
    sections: [
      { h: "What we read from your bank", p: [
        `Bank connections go through Plaid. You sign in to your bank on Plaid's screen; ${BRAND} never sees or stores your bank username or password.`,
        "Through Plaid we receive, read-only:",
        ["The names of your accounts and the last four digits Plaid shows", "Balances", "Transactions: date, amount, merchant or description, and category", "The name and logo of your bank"],
        "We do not receive full account or card numbers, and nothing in the connection can move, send or borrow money.",
      ] },
      { h: "What you give us directly", p: [
        ["The first name you type when you create an account (optional)", "A passkey: your device keeps the private part; we store only the public part", "Your settings: cushion, tax rate, goals, edits to transactions, alerts you dismissed", "Anything you ask Ask to remember, which you can see, edit and delete at any time", "Review marks you choose to save for particular versions of linked transactions", "Statement checks you enter: the linked account, date, currency and balance. No statement upload is needed", "A file you import, if you choose to import one"],
        "You do not need an email address, phone number or password to create a passkey account.",
      ] },
      { h: "What we do with it", p: [
        "We use it to work out your numbers, show them to you, answer your questions and send the alerts you switch on. We also keep the usage counts and card referral records described below.",
        "We do not sell your data, share it for advertising, or use it to train AI models.",
      ] },
      { h: "Ask and the AI model", p: [
        "A third-party AI model writes Ask's replies. To answer specifically, it is sent your question and the accounts, merchants and transactions needed for that answer. It is never sent account numbers or bank sign-in details.",
        `Every amount in a reply is computed by ${BRAND}'s own code and checked before you see it.`,
        "When a spending transaction's statement line has an unrecognised merchant, its statement description (never amounts, dates, income or person-to-person transfers) is sent to the AI model to find a readable name and website icon, and the result is cached.",
      ] },
      { h: "Who helps us run the service", p: [
        "A small number of service providers help run the product:",
        ["Plaid, to connect to your bank", "A cloud host and a database host, to run the app and store your records", "An AI model provider, for Ask and unrecognised merchant names", "A payments provider, once paid plans open; card details go to them, never to us", "Privacy-friendly product analytics, which count page views and button presses and never include balances, transactions or merchant names"],
        `For the current list of named providers, write to ${SUPPORT_EMAIL}.`,
      ] },
      { h: "Usage counts and card applications", p: [
        "Our usage dashboard is restricted to designated operators. It counts events by day and language, such as viewing a sample month-end report or receiving a member report ZIP in the browser. These counts do not contain member IDs, balances or transaction details. A download does not tell us whether you opened the file.",
        "To count daily visitors without cookies, we store a short code made from your network address and browser with a random value that is replaced every day. We do not store the address or browser itself, and once the day's value is deleted the code cannot be traced back. The same person on two days counts as two visits.",
        "Do Not Track and Global Privacy Control turn off product analytics, including our own counters. If external analytics is enabled, it receives event names and language, not page addresses, transaction details or error messages.",
        "The card application link uses a separate click record. We keep the card, where the link was shown, time, a random click token and, if you are signed in, your member ID. A token can be sent to the issuer or referral partner to match a later report of approval or commission. The link does not send your bank balances, transactions or member ID. A click alone does not establish approval or payment.",
        "Some cards pay us a referral commission when you're approved. Those cards are marked Partner and shown first in card lists. A commission never changes the figures we show for a card.",
      ] },
      { h: "Where your bank connection lives", p: [
        "The connection is an encrypted token. It is stored on our server, sealed and tied to your account.",
      ] },
      { h: "Keeping and deleting", p: [
        "Disconnecting a bank removes its saved connection, balances, transactions, review marks and statement checks. Transaction notes and corrections without a remaining linked transaction are removed too. Account-wide rules, goals and other member settings stay until you change them or delete the account.",
        "We ask Plaid to revoke access when you disconnect a bank or delete your account. If Plaid does not confirm, we still remove the local records and tell you which bank to check. Review access at my.plaid.com or with your bank; do not assume the link has expired.",
        "Deleting your account removes your stored bank data, settings and sign-in records. Daily usage totals remain. We keep referral records for reconciliation but remove your member ID and associated notes. Copies you downloaded are yours to delete.",
        "Exporting available transactions as a CSV is free. A member month-end report ZIP is a separate Plus feature.",
      ] },
      { h: "Your choices", p: [
        `You can see, correct and delete what ${BRAND} holds from inside the app. If you would rather ask a person, or you want a copy of your data, write to ${SUPPORT_EMAIL}.`,
      ] },
      { h: "Children", p: [`${BRAND} is for adults. It is not directed at anyone under 18.`] },
      { h: "Changes", p: ["If this policy changes in a way that matters, we will say so in the app before the change takes effect."] },
      { h: "Contact", p: [`${SUPPORT_EMAIL}`] },
    ],
  },
  zh: {
    title: "隐私政策", updated: UPDATED.zh,
    lead: `${BRAND} 让你看清自己的钱。这一页用大白话讲清楚：它读取什么、保存什么、谁在帮我们运行它，以及怎样让它忘记你。`,
    sections: [
      { h: "我们从你的银行读取什么", p: [
        `银行连接通过 Plaid 完成。你在 Plaid 的页面上登录银行；${BRAND} 看不到也不保存你的银行用户名和密码。`,
        "通过 Plaid，我们以只读方式收到：",
        ["账户名称和 Plaid 显示的尾号后四位", "余额", "交易记录：日期、金额、商家或描述、类别", "银行的名称和图标"],
        "我们收不到完整的账号或卡号；这个连接里没有任何东西能转账、付款或借钱。",
      ] },
      { h: "你直接给我们的", p: [
        ["注册时填写的名字（可选）", "Passkey：私钥留在你的设备上，我们只保存公钥", "你的设置：安全垫、税率、目标、对交易的修改、你关掉的提醒", "你让 Ask 记住的事，随时可见、可改、可删", "你主动保存的交易复核标记，对应某笔已连接交易的特定版本", "你手动填写的账单核对记录：关联账户、日期、币种和余额。无需上传银行账单", "你选择导入的文件"],
        "使用通行密钥注册账户，不需要邮箱、手机号或密码。",
      ] },
      { h: "我们拿它做什么", p: [
        "用来算出你的数字、展示给你、回答你的问题，以及发送你打开的提醒。我们还会保存下文说明的使用次数和信用卡推荐记录。",
        "我们不出售你的数据，不用于广告，也不用来训练 AI 模型。",
      ] },
      { h: "Ask 和 AI 模型", p: [
        "Ask 的回答由第三方 AI 模型撰写。为了回答得具体，它会收到你的问题，以及回答所需的账户、商家和交易明细。账号和银行登录信息从不发出。",
        `回答里的每个金额都由 ${BRAND} 自己的程序算出，并在你看到之前核对过。`,
        "遇到账单上无法识别的消费商家时，会把该笔交易的商家描述（从不含金额、日期、收入或个人转账）发给 AI 模型查找标准名称和网站图标，并缓存结果。",
      ] },
      { h: "谁在帮我们运行服务", p: [
        "有少数几家服务商帮我们运行产品：",
        ["Plaid：连接你的银行", "云主机和数据库服务商：运行应用、保存你的记录", "AI 模型服务商：用于 Ask 和识别未知商家名称", "支付服务商（付费套餐开放后）：卡信息只交给他们，不经过我们", "注重隐私的产品统计：只统计页面访问和按钮点击，从不包含余额、交易或商家名称"],
        `需要具体的服务商名单，请写信到 ${SUPPORT_EMAIL}。`,
      ] },
      { h: "使用统计和信用卡申请", p: [
        "只有获授权的运营人员可以查看使用统计。我们按日期和语言统计操作次数，例如查看月结样例、浏览器收到会员月结 ZIP。这些计数不含会员编号、余额或交易明细。文件送达并不代表你打开过它。",
        "为了不用 cookie 也能统计每天的访客数，我们会用你的网络地址和浏览器，加上一段每天更换的随机值，算出一段短码保存下来。地址和浏览器本身不保存；当天的随机值删除后，这段短码就无法再追溯到你。同一个人两天来访，算两次。",
        "如果浏览器启用了“不跟踪”或“全球隐私控制”，产品统计（包括我们自己的计数）会关闭。若启用外部统计服务，它收到的是事件名称和语言，不含页面地址、交易明细或报错内容。",
        "信用卡申请链接另有点击记录，包括卡种、链接展示位置、时间、随机点击标记；已登录时还会记录会员编号。我们可能把点击标记传给发卡机构或推荐合作方，用于核对之后报告的审批或佣金。链接不会传送你的银行余额、交易或会员编号。点击不代表获批或付款。",
        "部分卡在你获批后会付给我们推荐佣金。这些卡标有“合作”，在卡片列表里排在前面。佣金不会改变我们为任何一张卡算出的数字。",
      ] },
      { h: "银行连接保存在哪里", p: ["银行连接是一段加密令牌，加密后保存在我们的服务器上，只和你的账户绑定。"] },
      { h: "保存和删除", p: [
        "断开一家银行后，我们会移除已保存的连接、余额、交易、复核标记和账单核对记录。没有对应已连接交易的备注和更正也会被移除。适用于整个账户的规则、目标和其他设置会保留，直到你更改设置或删除账户。",
        "断开银行或删除账户时，我们会向 Plaid 请求撤销访问权限。如果未获确认，本地记录仍会删除，并会提示你需要核对哪家银行。请到 my.plaid.com 或联系银行核对授权，不要视为连接已经失效。",
        "删除账户会移除你保存的银行数据、设置和登录记录。按天汇总的使用次数会保留。用于对账的信用卡推荐记录也会保留，但我们会移除会员编号和关联备注。已下载到设备的副本需要你自行删除。",
        "你可以免费将当前可查看的交易导出为 CSV。会员月结 ZIP 报告是单独的 Plus 功能。",
      ] },
      { h: "你的选择", p: [`你可以在应用里查看、更正和删除 ${BRAND} 保存的内容。如果你更想找真人处理，或者想要一份数据副本，请写信到 ${SUPPORT_EMAIL}。`] },
      { h: "未成年人", p: [`${BRAND} 面向成年人，不面向 18 岁以下的用户。`] },
      { h: "政策变更", p: ["如果本政策有重要变更，我们会在生效之前在应用里告诉你。"] },
      { h: "联系我们", p: [`${SUPPORT_EMAIL}`] },
    ],
  },
};

const TERMS: Record<"en" | "zh", Doc> = {
  en: {
    title: "Terms of use", updated: UPDATED.en,
    lead: `These are the terms for using ${BRAND}. They are short on purpose. By using ${BRAND} you agree to them.`,
    sections: [
      { h: "What it is", p: [
        `${BRAND} is a read-only overview of your own money: it connects to your accounts, works out what is safe to spend, and answers questions about your transactions.`,
        `${BRAND} is not a bank, a broker, a lender, a financial adviser or a tax preparer. Nothing in it is financial, investment, tax or legal advice. Decisions about your money are yours.`,
      ] },
      { h: "Who can use it", p: ["You must be at least 18 and live in the United States or Canada, and you may only connect accounts that are yours or that you are allowed to view."] },
      { h: "Your account", p: ["Your account is protected by a passkey on your device. Keep your devices secure, and tell us if you think someone else has got into your account."] },
      { h: "Bank connections", p: [
        "Connections are made through Plaid. When you connect a bank you authorise Plaid to retrieve your account information on your behalf, under Plaid's own terms and privacy policy.",
        `The connection is read-only. ${BRAND} cannot move money and will never ask you to.`,
      ] },
      { h: "About the numbers", p: [
        "Figures are computed from what your banks report. Banks can be late, incomplete or wrong, and upcoming bills and income are estimates based on your history. Check important amounts with your bank before you rely on them.",
        "Ask's replies are written by an AI model around figures our code computes. They can still be mistaken or miss context only you know.",
      ] },
      { h: "Fair use", p: [["Don't try to break, overload or reverse-engineer the service", "Don't use it to get into accounts that aren't yours", "Don't resell it or scrape it"]] },
      { h: "Plans and payment", p: [
        `The free plan is free. If you choose a paid plan, the price is shown before you pay, it renews until you cancel, and you can cancel in the app at any time; the plan then runs to the end of the period you paid for.`,
      ] },
      { h: "Ending things", p: [
        "You can request account deletion in Settings. If a paid subscription is active, cancel it first; account deletion may be unavailable until the paid period ends. We may suspend an account that breaks these terms or puts the service or other people at risk.",
      ] },
      { h: "No warranty, and limits", p: [
        `${BRAND} is provided as it is. To the extent the law allows, we make no promises that it will be error-free or always available, and we are not liable for losses that follow from relying on it, including overdrafts, fees, missed payments or tax outcomes.`,
        "Nothing here limits rights you have under consumer law that cannot be limited.",
      ] },
      { h: "Changes", p: ["If these terms change in a way that matters, we will say so in the app before the change takes effect. Carrying on using the service after that means you accept the new terms."] },
      { h: "Contact", p: [`${SUPPORT_EMAIL}`] },
    ],
  },
  zh: {
    title: "使用条款", updated: UPDATED.zh,
    lead: `这是使用 ${BRAND} 的条款，我们特意写得很短。使用 ${BRAND} 即表示你同意这些条款。`,
    sections: [
      { h: "它是什么", p: [
        `${BRAND} 是一个只读的个人财务总览：连接你的账户，算出能放心花多少，并回答关于你交易的问题。`,
        `${BRAND} 不是银行、券商、贷款机构、理财顾问或报税机构。其中的任何内容都不构成理财、投资、税务或法律建议。关于你的钱，决定由你自己做。`,
      ] },
      { h: "谁可以使用", p: ["你必须年满 18 岁，居住在美国或加拿大，并且只能连接属于你、或你有权查看的账户。"] },
      { h: "你的账户", p: ["你的账户由设备上的 passkey 保护。请保管好你的设备；如果你认为有人进入了你的账户，请告诉我们。"] },
      { h: "银行连接", p: [
        "连接通过 Plaid 完成。连接银行时，你授权 Plaid 按照它自己的条款和隐私政策，代你获取账户信息。",
        `连接是只读的。${BRAND} 无法动你的钱，也永远不会要求你转账。`,
      ] },
      { h: "关于这些数字", p: [
        "数字根据银行提供的数据算出。银行的数据可能延迟、不完整或有误；未来的账单和收入是根据你的历史做出的估计。重要的金额，请在依赖之前向银行核实。",
        "Ask 的回答由 AI 模型围绕我们程序算出的数字撰写，仍然可能出错，或缺少只有你知道的背景。",
      ] },
      { h: "合理使用", p: [["不要试图破坏、压垮或逆向这项服务", "不要用它进入不属于你的账户", "不要转售或抓取它"]] },
      { h: "套餐和付款", p: ["免费版永久免费。如果你选择付费套餐，付款前会显示价格；套餐会自动续订，直到你取消。你随时可以在应用里取消，套餐会用到已付周期结束。"] },
      { h: "终止", p: ["你可以在设置里申请删除账户。如有有效的付费订阅，请先取消订阅；在已付周期结束前，账户可能暂时无法删除。对于违反这些条款，或危及服务和他人的账户，我们可以暂停使用。"] },
      { h: "不作保证，以及责任范围", p: [
        `${BRAND} 按现状提供。在法律允许的范围内，我们不保证它没有错误或始终可用，也不对因依赖它而产生的损失负责，包括透支、手续费、逾期付款或税务后果。`,
        "消费者保护法赋予你的、不能被限制的权利，不受本条影响。",
      ] },
      { h: "条款变更", p: ["如果条款有重要变更，我们会在生效之前在应用里告诉你。此后继续使用，即表示你接受新条款。"] },
      { h: "联系我们", p: [`${SUPPORT_EMAIL}`] },
    ],
  },
};

/** The public privacy policy and terms of use: plain text on paper, readable without an account. */
export default function Legal({ kind, lang }: { kind: Kind; lang: "en" | "zh" }) {
  const zh = lang === "zh";
  const doc = (kind === "privacy" ? PRIVACY : TERMS)[lang];
  const other = kind === "privacy" ? "terms" : "privacy";
  const otherTitle = (kind === "privacy" ? TERMS : PRIVACY)[lang].title;
  const base = zh ? "/zh" : "";
  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = `${doc.title} · ${BRAND}`;
  }, [zh, doc.title]);
  const mail = (text: string) => text.split(SUPPORT_EMAIL).flatMap((part, i, all) => i < all.length - 1
    ? [part, <a key={i} href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">{SUPPORT_EMAIL}</a>]
    : [part]);
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5 sm:px-8">
          <a href={zh ? "/zh" : "/"} aria-label={BRAND}><Brand /></a>
          <nav className="flex items-center gap-5 text-sm text-muted-foreground">
            <a href={`${base}/${other}`} className="hover:text-foreground">{otherTitle}</a>
            <a href={zh ? `/${kind}` : `/zh/${kind}`} className="hover:text-foreground">{zh ? "EN" : "中文"}</a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:px-8 sm:pt-16">
        <p className="text-sm text-muted-foreground">{doc.updated}</p>
        <h1 className="mt-3 font-display text-[44px] leading-[1.04] tracking-[-0.015em] sm:text-[60px]">{doc.title}</h1>
        <p className="mt-5 max-w-2xl text-[18px] leading-relaxed text-foreground/85">{doc.lead}</p>
        <div className="mt-12 divide-y divide-border border-t">
          {doc.sections.map((s) => (
            <section key={s.h} className="grid gap-3 py-8 sm:grid-cols-[220px_1fr] sm:gap-8">
              <h2 className="text-[15px] font-semibold">{s.h}</h2>
              <div className="space-y-3 text-[15px] leading-relaxed text-foreground/80">
                {s.p.map((x, i) => Array.isArray(x)
                  ? <ul key={i} className="space-y-1.5">{x.map((li) => <li key={li} className="flex gap-2.5"><span className="mt-[9px] size-1 shrink-0 rounded-full bg-foreground/40" />{li}</li>)}</ul>
                  : <p key={i}>{mail(x)}</p>)}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
