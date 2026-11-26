import { useState } from "react";
import { Ban, Database, Eye, KeyRound, Link2Off, Server, Sparkles } from "lucide-react";
import type { Overview } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppLang } from "@/i18n";

/** TODO(owner): where people can ask for the full list of named service providers. No contact exists in the code yet;
 *  until one is set, the sentence that offers the list is shown without a link. */
const PRIVACY_CONTACT: string | null = null;

type Point = { icon: typeof Eye; title: string; body: string };

function points(zh: boolean, isAccount: boolean): Point[] {
  const sealed = isAccount
    ? (zh
      ? "银行连接是一段加密令牌。你登录了账户，所以它加密后存在我们的服务器上，只和你的账户绑定，换设备也会自动同步。"
      : "The bank connection is an encrypted token. Because you have an account, it is stored on our server, sealed and tied to your account, so it syncs to every device you sign in on.")
    : (zh
      ? "银行连接是一段加密令牌。注册账户后，它加密存在我们的服务器上，只和你的账户绑定；没有账户时，它只加密保存在这个浏览器里，服务器每次刷新完不留副本。"
      : "The bank connection is an encrypted token. With an account, it is stored on our server, sealed and tied to your account. Without one, the sealed token stays only in this browser and the server keeps no copy after each refresh.");
  return zh ? [
    { icon: Eye, title: "通过 Plaid 只读访问", body: "Plainsight 只向 Plaid 读取余额和交易记录。它看不到你的银行密码，也动不了你的钱。" },
    { icon: Database, title: "不读完整账号和卡号", body: "只读取账户名称、Plaid 显示的卡号后四位、余额和交易记录。" },
    { icon: KeyRound, title: "银行连接全程加密", body: sealed },
    { icon: Sparkles, title: "Ask 的 AI 能看到什么", body: "Ask 的回答由第三方 AI 模型撰写。开启“私密 Ask”（默认开启）时，它只看到“商家 C”这样的化名和回答所需的、已经算好的数字，从不接触账号或银行登录信息，也从不替你做计算。真实名称由 Plainsight 在自己的服务器上换回。" },
    { icon: Ban, title: "不出售，不用于广告", body: "你的数据不会被出售、不会分享给别人做营销，也不会用来训练模型。" },
    { icon: Link2Off, title: "显示商家图标，但不追踪你", body: "图标来自 Plaid，或由 Plainsight 的服务器按网站名获取并缓存。你的浏览器从不直接访问图标服务。" },
  ] : [
    { icon: Eye, title: "Read-only through Plaid", body: "Plainsight asks Plaid for balances and transactions only. It never sees your bank password and can't move money." },
    { icon: Database, title: "No account or card numbers", body: "Only account names, the last four digits Plaid shows, balances and transactions are read." },
    { icon: KeyRound, title: "Your connection stays sealed", body: sealed },
    { icon: Sparkles, title: "What Ask's AI sees", body: "A third-party AI model writes Ask's replies. With Private Ask (on by default) it sees only aliases like “Merchant C” and the computed figures it needs — never account numbers or bank logins — and it never does the arithmetic. Plainsight swaps the real names back on its own server." },
    { icon: Ban, title: "Never sold, never used for ads", body: "Your data isn't sold, shared for marketing or used to train models." },
    { icon: Link2Off, title: "Logos without tracking", body: "Logos come from Plaid or are fetched by Plainsight's server by website name and cached. Your browser never calls an icon service." },
  ];
}

function providers(zh: boolean): [string, string][] {
  return zh ? [
    ["Plaid", "连接你的银行，读取余额和交易记录。"],
    ["Vercel", "托管网站和服务器。"],
    ["数据库托管方（Postgres）", "保存会员账户、加密后的银行连接和你的设置。"],
    ["AI 模型提供方", "为 Ask 撰写回答，只看到化名和算好的数字。"],
  ] : [
    ["Plaid", "Connects your bank and reads balances and transactions."],
    ["Vercel", "Hosts the website and server."],
    ["Our database host (Postgres)", "Stores member accounts, sealed bank connections and your settings."],
    ["An AI model provider", "Writes Ask's replies; sees aliases and computed figures only."],
  ];
}

export default function Privacy({ d, onDisconnect, onDisconnectOne, onForget, onSettings }: {
  d: Overview; onDisconnect: () => void; onDisconnectOne: (index: number, name: string) => void; onForget: () => void; onSettings?: () => void;
}) {
  const zh = useAppLang()[0] === "zh";
  const [confirm, setConfirm] = useState(false);
  const [confirmOne, setConfirmOne] = useState<number | null>(null);
  const isAccount = d.source.kind === "account";
  const linked = d.source.kind === "plaid" || isAccount;
  const n = d.institutions.length;
  const askForList = zh ? "需要完整的服务商名单（含名称）？可以向我们索取" : "The full list of named providers is available on request";
  return (
    <div>
      <PageHeader title={zh ? "隐私与数据" : "Privacy & data"} description={zh ? "Plainsight 读取什么、保留什么，以及怎么离开。" : "What Plainsight reads, what it keeps, and how to leave."} />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeader><CardTitle className="text-base font-semibold">{zh ? "我们如何处理你的数据" : "How your data is handled"}</CardTitle></CardHeader>
            <CardContent>
              <ul className="grid gap-5 sm:grid-cols-2">
                {points(zh, isAccount).map((p) => (
                  <li key={p.title} className="flex gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"><p.icon className="size-4" /></span>
                    <div className="text-sm"><p className="font-medium">{p.title}</p><p className="mt-0.5 text-muted-foreground">{p.body}</p></div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold"><Server className="size-4" />{zh ? "服务提供商" : "Service providers"}</CardTitle>
              <CardDescription>{zh ? "下面这些服务商会收到你的部分数据，各自只做一件事。" : "Who receives some of your data, and why."}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="divide-y rounded-xl border" aria-label={zh ? "服务提供商" : "Service providers"}>
                {providers(zh).map(([name, why]) => (
                  <li key={name} className="flex flex-col gap-0.5 px-4 py-3 text-sm sm:flex-row sm:items-baseline sm:gap-4">
                    <span className="shrink-0 font-medium sm:w-48">{name}</span>
                    <span className="text-muted-foreground">{why}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {PRIVACY_CONTACT
                  ? <>{askForList}：<a className="font-medium text-foreground underline underline-offset-4" href={PRIVACY_CONTACT}>{zh ? "联系我们" : "contact us"}</a>{zh ? "。" : "."}</>
                  : <>{askForList}{zh ? "。" : "."}</>}
              </p>
            </CardContent>
          </Card>
        </div>
        <Card className="self-start lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base font-semibold">{linked ? (zh ? "已连接的银行" : "Linked banks") : (zh ? "当前会话" : "This session")}</CardTitle>
            <CardDescription>
              {linked
                ? (zh ? "断开连接会同时撤销 Plaid 的访问权限，而不只是删掉这里的链接。" : "Disconnecting removes Plaid's access too, not just the link here.")
                : zh
                  ? `你正在看的是${d.source.kind === "demo" ? "演示家庭" : "导入的文件"}，不会保存任何内容。`
                  : `You're looking at ${d.source.kind === "demo" ? "a demo household" : "an imported file"}. Nothing is stored.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {linked && (
              <ul className="divide-y rounded-xl border">
                {d.institutions.map((inst, i) => {
                  const idx = inst.connection_index ?? i;
                  const status = inst.duplicate
                    ? (zh ? "重复连接，不计入" : "Duplicate link, not counted")
                    : inst.error
                      ? (zh ? "需要处理：无法刷新" : "Needs attention: couldn't refresh")
                      : zh ? `${inst.accounts} 个账户` : `${inst.accounts} ${inst.accounts === 1 ? "account" : "accounts"}`;
                  return (
                    <li key={inst.id} className="flex items-center gap-3 p-3">
                      <MerchantLogo name={inst.name} logo={inst.logo} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{inst.name}</p>
                        <p className={inst.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                          {status}{inst.synthetic ? (zh ? " · 演示数据" : " · demo data") : ""}
                        </p>
                      </div>
                      {confirmOne === idx ? (
                        <div className="flex shrink-0 gap-1">
                          <Button size="sm" variant="destructive" onClick={() => { setConfirmOne(null); onDisconnectOne(idx, inst.name); }}>{zh ? "断开" : "Disconnect"}</Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmOne(null)}>{zh ? "取消" : "Cancel"}</Button>
                        </div>
                      ) : <Button size="sm" variant="outline" className="shrink-0" disabled={idx < 0} onClick={() => setConfirmOne(idx)}>{zh ? "断开" : "Disconnect"}</Button>}
                    </li>
                  );
                })}
              </ul>
            )}
            {isAccount ? (
              onSettings && <Button variant="outline" className="w-full" onClick={onSettings}>{zh ? "账户与删除设置" : "Account & deletion settings"}</Button>
            ) : linked ? (confirm ? (
              <div className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <p>{zh
                  ? `断开${n === 1 ? ` ${d.institutions[0].name} ` : `全部 ${n} 家银行`}，并删除这个浏览器里的所有数据？`
                  : `Disconnect ${n === 1 ? d.institutions[0].name : `all ${n} banks`} and delete everything from this browser?`}</p>
                <div className="flex gap-2"><Button size="sm" variant="destructive" onClick={onDisconnect}>{zh ? "断开并删除" : "Disconnect and delete"}</Button><Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>{zh ? "取消" : "Cancel"}</Button></div>
              </div>
            ) : <Button variant="outline" className="w-full text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>{zh ? "断开所有银行并删除我的数据" : "Disconnect all banks and delete my data"}</Button>
            ) : <Button variant="outline" className="w-full" onClick={onForget}>{zh ? `关闭这个${d.source.kind === "demo" ? "演示" : "文件"}，重新开始` : `Close this ${d.source.kind === "demo" ? "demo" : "file"} and start over`}</Button>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
