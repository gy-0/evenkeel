import { BRAND, SUPPORT_EMAIL } from "@/brand";
import { analyticsOn } from "@/analytics";
import { useState } from "react";
import { Ban, BarChart3, ChevronRight, Database, Eye, KeyRound, Link2Off, MousePointerClick, ShieldOff } from "lucide-react";
import type { Overview } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Button } from "@/components/ui/button";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";

/** Where people write about their data, and where they can ask for the full list of named service providers. */

// One control size across the page: 40px on a phone, 36px with a pointer.
const CTL = "h-10 rounded-full px-4 sm:h-9";

type Point = { icon: typeof Eye | "ask"; title: string; body: string };

function points(zh: boolean, isAccount: boolean): Point[] {
  const sealed = isAccount
    ? (zh
      ? "银行连接是一段加密令牌。你登录了账户，所以它加密后存在我们的服务器上，只和你的账户绑定，换设备也会自动同步。"
      : "The bank connection is an encrypted token. Because you have an account, it is stored on our server, sealed and tied to your account, so it syncs to every device you sign in on.")
    : (zh
      ? "银行连接是一段加密令牌。连接银行需要账户：令牌加密存在我们的服务器上，只和你的账户绑定，从不放在浏览器里。"
      : "The bank connection is an encrypted token. Linking a bank needs an account: the token is stored on our server, sealed and tied to your account, and never kept in the browser.");
  return zh ? [
    { icon: Eye, title: "通过 Plaid 只读访问", body: `${BRAND} 只向 Plaid 读取余额和交易记录。它看不到你的银行密码，也动不了你的钱。` },
    { icon: Database, title: "不读完整账号和卡号", body: "只读取账户名称、Plaid 显示的卡号后四位、余额和交易记录。" },
    { icon: KeyRound, title: "银行连接全程加密", body: sealed },
    { icon: "ask", title: "AI 能看到什么", body: `Ask 的回答由第三方 AI 模型撰写。为了回答得具体，它会看到你的问题，以及回答所需的账户、商家和交易明细；从不接触账号或银行登录信息。回答里的数字由 ${BRAND} 的代码计算并逐一核对。遇到无法识别的消费商家时，AI 也会按账单上的商家描述识别名称和网站图标——从不发送金额、日期、收入或个人转账。` },
    { icon: Ban, title: "不出售，不用于广告", body: "你的数据不会被出售、不会分享给别人做营销，也不会用来训练模型。" },
    { icon: Link2Off, title: "显示商家图标，但不追踪你", body: `图标来自 Plaid，或由 ${BRAND} 的服务器按网站名获取并缓存。你的浏览器从不直接访问图标服务。` },
  ] : [
    { icon: Eye, title: "Read-only through Plaid", body: `${BRAND} asks Plaid for balances and transactions only. It never sees your bank password and can't move money.` },
    { icon: Database, title: "No account or card numbers", body: "Only account names, the last four digits Plaid shows, balances and transactions are read." },
    { icon: KeyRound, title: "Your connection stays sealed", body: sealed },
    { icon: "ask", title: "What the AI sees", body: `A third-party AI model writes Ask's replies. To be specific, it sees your question and the accounts, merchants and transactions it needs to answer; never account numbers or bank logins. ${BRAND}'s code computes and checks every figure in the reply. Unrecognised merchant descriptions on spending rows are also looked up by the AI so transactions can show a readable name and icon — never amounts, dates, income or person-to-person transfers.` },
    { icon: Ban, title: "Never sold, never used for ads", body: "Your data isn't sold, shared for marketing or used to train models." },
    { icon: Link2Off, title: "Logos without tracking", body: `Logos come from Plaid or are fetched by ${BRAND}'s server by website name and cached. Your browser never calls an icon service.` },
  ];
}

/** What the product counts about visits and apply clicks, said plainly. Mirrors store.visitor_mark,
 *  store.funnel_bump and store.referral_record on the server. */
function counted(zh: boolean): Point[] {
  // External analytics only runs when a key is built in and this browser hasn't opted out; say which is true here.
  const third = analyticsOn()
    ? (zh ? "另有一家统计服务只收到事件名和语言。" : "One analytics service receives the event name and language only.")
    : (zh ? "不用第三方统计。" : "No third-party analytics.");
  return zh ? [
    { icon: BarChart3, title: "访问只计数，不认人", body: `我们记下哪天、哪个页面被打开、用的中文还是英文。不放 cookie，不存 IP。${third}算“当天有几位访客”时，用一段每天换掉的随机码，明天就认不出你。` },
    { icon: MousePointerClick, title: "点“去申请”会被记下", body: "记下哪张卡、在页面哪个位置点的，再带一段随机码去发卡方的页面，这样推荐能被记到账上。登录时会关联你的账户；删除账户就解除关联。" },
    { icon: ShieldOff, title: "浏览器说“不跟踪”，我们就不计数", body: "开着“不跟踪”或“全球隐私控制”时，访问一次都不计。申请点击仍会记下，因为推荐靠它结算。" },
  ] : [
    { icon: BarChart3, title: "Visits are counted, not people", body: `We note the day, which page opened and the language. No cookies, no stored IP addresses. ${third} Daily visitors are counted with a random code that changes every day, so tomorrow we can't recognise you.` },
    { icon: MousePointerClick, title: "Apply clicks are recorded", body: "We note the card and where on the page you tapped, and a random code rides to the issuer's page so a referral can be credited. If you're signed in it's tied to your account; deleting the account removes the link." },
    { icon: ShieldOff, title: "Do Not Track means no counting", body: "With Do Not Track or Global Privacy Control on, visits aren't counted at all. Apply clicks are still recorded, because that's how a referral is paid." },
  ];
}

function providers(zh: boolean): [string, string][] {
  return zh ? [
    ["Plaid", "连接你的银行，读取余额和交易记录。"],
    ["Vercel", "托管网站和服务器。"],
    ["数据库托管方（Postgres）", "保存会员账户、加密后的银行连接和你的设置。"],
    ["AI 模型提供方", "为 Ask 撰写回答，并识别未知商家的名称（只发商家名，不发金额或人名）。"],
  ] : [
    ["Plaid", "Connects your bank and reads balances and transactions."],
    ["Vercel", "Hosts the website and server."],
    ["Our database host (Postgres)", "Stores member accounts, sealed bank connections and your settings."],
    ["An AI model provider", "Writes Ask's replies and identifies unrecognised merchant names (never amounts or people)."],
  ];
}

export default function Privacy({ d, onDisconnect, onDisconnectOne, onForget, onSettings }: {
  d: Overview; onDisconnect: () => void; onDisconnectOne: (index: number, name: string) => void; onForget: () => void; onSettings?: () => void;
}) {
  const { zh } = useLang();
  const [confirm, setConfirm] = useState(false);
  const [confirmOne, setConfirmOne] = useState<number | null>(null);
  const isAccount = d.source.kind === "account";
  const n = d.institutions.length;
  const mail = <a className="-my-3 inline-block py-3 font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
  return (
    <div className="max-w-4xl">
      <PageHeader title={zh ? "隐私与数据" : "Privacy & data"} description={zh ? `${BRAND} 读取什么、保留什么，以及怎么离开。` : `What ${BRAND} reads, what it keeps, and how to leave.`} />
      <div className="space-y-8">

        <section>
          <SectionHead
            title={isAccount ? (zh ? "已连接的银行" : "Linked banks") : (zh ? "当前会话" : "This session")}
            description={isAccount ? (zh ? "移除银行会删除已保存的银行数据，并要求 Plaid 撤销连接。未确认撤销时会提示你。" : "Removing a bank deletes its stored bank data and asks Plaid to revoke the link. You’ll see a warning if Plaid doesn’t confirm.") : undefined}
          />
          {isAccount ? (
            <ul className="surface divide-y divide-border overflow-hidden">
              {d.institutions.map((inst, i) => {
                const idx = inst.connection_index ?? i;
                const status = inst.duplicate
                  ? (zh ? "重复连接，不计入" : "Duplicate link, not counted")
                  : inst.error
                    ? (zh ? "需要处理：无法刷新" : "Needs attention: couldn't refresh")
                    : zh ? `${inst.accounts} 个账户` : `${inst.accounts} ${inst.accounts === 1 ? "account" : "accounts"}`;
                return (
                  <li key={inst.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-3 px-5 py-3.5">
                    <MerchantLogo name={inst.name} logo={inst.logo} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium">{inst.name}</p>
                      <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                        {inst.error && !inst.duplicate && <span className="size-1.5 shrink-0 rounded-full bg-negative" aria-hidden="true" />}
                        {status}{inst.synthetic ? (zh ? " · 演示数据" : " · demo data") : ""}
                      </p>
                    </div>
                    {confirmOne === idx ? (
                      <div className="flex shrink-0 gap-2">
                        <Button variant="destructive" className={CTL} onClick={() => { setConfirmOne(null); onDisconnectOne(idx, inst.name); }}>{zh ? "断开" : "Disconnect"}</Button>
                        <Button variant="ghost" className={CTL} onClick={() => setConfirmOne(null)}>{zh ? "取消" : "Cancel"}</Button>
                      </div>
                    ) : <Button variant="outline" className={cn(CTL, "shrink-0")} disabled={idx < 0} onClick={() => setConfirmOne(idx)}>{zh ? "断开" : "Disconnect"}</Button>}
                  </li>
                );
              })}
              {isAccount && onSettings && (
                <li>
                  <button type="button" onClick={onSettings} className="group flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-[15px] font-medium transition-colors hover:bg-muted/40">
                    {zh ? "账户与删除设置" : "Account & deletion settings"}
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                  </button>
                </li>
              )}
            </ul>
          ) : (
            <div className="surface flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
              <p className="text-sm leading-relaxed text-muted-foreground">
                {zh
                  ? `你正在看的是${d.source.kind === "demo" ? "演示家庭" : "导入的文件"}，不会保存任何内容。`
                  : `You're looking at ${d.source.kind === "demo" ? "a demo household" : "an imported file"}. Nothing is stored.`}
              </p>
              <Button variant="outline" className={cn(CTL, "shrink-0")} onClick={onForget}>{zh ? `关闭这个${d.source.kind === "demo" ? "演示" : "文件"}，重新开始` : `Close this ${d.source.kind === "demo" ? "demo" : "file"} and start over`}</Button>
            </div>
          )}
        </section>

        <section>
          <SectionHead title={zh ? "我们如何处理你的数据" : "How your data is handled"} />
          <ul className="surface divide-y divide-border overflow-hidden">
            {points(zh, isAccount).map((p) => (
              <li key={p.title} className="flex gap-4 px-5 py-4">
                <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-foreground/75">
                  {p.icon === "ask" ? <span className="ai-orb size-[18px]" aria-hidden="true" /> : <p.icon className="size-[18px]" strokeWidth={1.75} />}
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-medium">{p.title}</p>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="what-we-count" data-testid="what-we-count">
          <h2 id="what-we-count" className="mb-3 text-[15px] font-semibold">{zh ? "我们统计什么" : "What we count"}</h2>
          <ul className="surface divide-y divide-border overflow-hidden">
            {counted(zh).map((p) => (
              <li key={p.title} className="flex gap-4 px-5 py-4">
                <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-foreground/75">
                  {p.icon !== "ask" && <p.icon className="size-[18px]" strokeWidth={1.75} />}
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-medium">{p.title}</p>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <SectionHead title={zh ? "服务提供商" : "Service providers"} description={zh ? "下面这些服务商会收到你的部分数据，各自只做一件事。" : "Who receives some of your data, and why."} />
          <ul className="surface divide-y divide-border overflow-hidden" aria-label={zh ? "服务提供商" : "Service providers"}>
            {providers(zh).map(([name, why]) => (
              <li key={name} className="flex flex-col gap-0.5 px-5 py-3.5 sm:flex-row sm:items-baseline sm:gap-6">
                <span className="shrink-0 text-[15px] font-medium sm:w-60">{name}</span>
                <span className="text-sm leading-relaxed text-muted-foreground">{why}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
            {zh
              ? <>需要完整的服务商名单（含名称）？写信到 {mail} 索取。关于你的数据，有任何问题也可以写到这里。</>
              : <>The full list of named providers is available on request: write to {mail}. Questions about your data go to the same address.</>}
          </p>
        </section>

        {isAccount && !isAccount && (
          <section aria-label={zh ? "断开并删除" : "Disconnect and delete"} className="surface overflow-hidden">
            <div className={cn("flex flex-col gap-3 px-5 py-4", !confirm && "sm:flex-row sm:items-center sm:justify-between sm:gap-8")}>
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-negative">{zh ? "断开并删除" : "Disconnect and delete"}</p>
                <p className="mt-0.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                  {confirm
                    ? (zh
                      ? `断开${n === 1 ? ` ${d.institutions[0].name} ` : `全部 ${n} 家银行`}，并删除这个浏览器里的所有数据？`
                      : `Disconnect ${n === 1 ? d.institutions[0].name : `all ${n} banks`} and delete everything from this browser?`)
                    : (zh ? "撤销 Plaid 对每家银行的访问权限，并清除这个浏览器里保存的一切。" : "Removes Plaid's access to every bank and clears everything saved in this browser.")}
                </p>
              </div>
              {confirm ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="destructive" className={CTL} onClick={onDisconnect}>{zh ? "断开并删除" : "Disconnect and delete"}</Button>
                  <Button variant="ghost" className={CTL} onClick={() => setConfirm(false)}>{zh ? "取消" : "Cancel"}</Button>
                </div>
              ) : <Button variant="outline" className={cn(CTL, "shrink-0 whitespace-normal text-negative hover:text-negative max-sm:h-auto max-sm:min-h-10 max-sm:py-2")} onClick={() => setConfirm(true)}>{zh ? "断开所有银行并删除我的数据" : "Disconnect all banks and delete my data"}</Button>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function SectionHead({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {description && <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
    </div>
  );
}
