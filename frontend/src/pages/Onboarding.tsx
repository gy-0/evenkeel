import { EASE_OUT } from "@/lib/motion";
import { DEFAULT_MEMBER_NAME } from "@/brand";
import { motion } from "motion/react";
import { ArrowRight, BellRing, Landmark, Loader2, Lock, Wallet } from "lucide-react";
import type { ApiError, Member } from "@/api";
import { Brand } from "@/components/Brand";
import ErrorBanner from "@/components/ErrorBanner";
import ConnectProgress from "@/components/ConnectProgress";
import { Button } from "@/components/ui/button";
import { useLang } from "@/i18n";


/** A new member's first screen: one clear thing to do (link the first bank), what happens after, and why it's safe. */
export default function Onboarding({ member, canLink, busy, connecting, error, plusInterested, onPlusInterest, onDismiss, onLink, onDemo, onSignOut }: {
  member: Member; canLink: boolean; busy: string | null; connecting?: string | null; error: ApiError | null;
  plusInterested?: boolean; onPlusInterest?: () => void;
  onDismiss: () => void; onLink: () => void; onDemo: () => void; onSignOut: () => void;
}) {
  const { zh } = useLang();
  const name = member.name && member.name !== DEFAULT_MEMBER_NAME ? member.name : null;
  const steps = zh
    ? [[Landmark, "连接一家银行", "通过 Plaid 在银行自己的登录页授权。只读，不能动你的钱。"],
       [Wallet, "看到能放心花多少", "账单、税和安全垫都先留好，剩下的才是能放心花的钱。"],
       [BellRing, "钱不够之前先提醒你", "账单前现金不够、订阅涨价、钱到账，都会先告诉你。"]]
    : [[Landmark, "Link a bank", "Sign in on your bank's own page through Plaid. Read-only: nothing can move your money."],
       [Wallet, "See what's safe to spend", "Bills, taxes and a cushion are set aside first. What's left is yours to spend."],
       [BellRing, "Get a heads-up before money runs short", "Before a bill your cash can't cover, when a price goes up, when money comes in."]];
  return (
    <div className="min-h-dvh bg-muted/50">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
        <Brand />
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onSignOut}>{zh ? "退出" : "Sign out"}</Button>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-20 pt-10 sm:pt-16">
        <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE_OUT }} className="kicker">
          {zh ? "账户已创建" : "Your account is ready"}
        </motion.p>
        <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05, duration: 0.6, ease: EASE_OUT }}
          className="mt-3 font-display text-[44px] leading-[1.02] tracking-[-0.015em] sm:text-[60px]">
          {zh ? `欢迎${name ? `，${name}` : ""}。` : `Welcome${name ? `, ${name}` : ""}.`}<br />
          <span className="text-muted-foreground">{zh ? "只差一家银行。" : "One bank away."}</span>
        </motion.h1>

        <ol className="mt-12 space-y-3">
          {steps.map(([Icon, t, b], i) => (
            <motion.li key={String(t)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + i * 0.1, duration: 0.5, ease: EASE_OUT }}
              className="flex gap-4 rounded-2xl border bg-card p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-positive">
                <Icon className="size-5" />
              </span>
              <div>
                <p className="font-medium">{t as string}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{b as string}</p>
              </div>
            </motion.li>
          ))}
        </ol>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55 }} className="mt-10 space-y-4">
          {error && <ErrorBanner error={error} onDismiss={onDismiss} />}
          {connecting && <ConnectProgress bank={connecting} />}
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" className="h-12 w-full rounded-full px-7 text-[15px] sm:w-auto" disabled={!!busy || !canLink} onClick={onLink}>
              {busy && !connecting ? <Loader2 className="animate-spin" /> : <Landmark />}{connecting ? (zh ? "正在连接…" : "Connecting…") : busy ?? (zh ? "连接我的银行" : "Link my first bank")}{!busy && <ArrowRight />}
            </Button>
            <Button size="lg" variant="ghost" className="h-12 w-full rounded-full px-5 text-[15px] text-muted-foreground sm:w-auto" disabled={!!busy} onClick={onDemo}>
              {zh ? "先看看演示" : "Look around a demo first"}
            </Button>
          </div>
          {!canLink && <p className="text-sm text-muted-foreground">{zh ? "这个部署还没有开启银行连接。" : "Bank linking isn't switched on for this deployment yet."}</p>}
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Lock className="size-3.5" />{zh ? "只读权限 · 随时在设置里一键删除所有数据" : "Read-only access · delete everything from Settings, any time"}
          </p>
          <p className="text-sm text-muted-foreground" data-testid="onboarding-matcher">
            {zh ? "还没决定？先用免费工具：" : "Not sure yet? A free tool while you decide: "}
            <a href={zh ? "/zh/cards" : "/cards"} className="font-medium text-foreground underline decoration-foreground/25 underline-offset-2 hover:decoration-foreground">
              {zh ? "你的消费配哪张信用卡" : "which credit card fits your spending"}
            </a>
          </p>
          {onPlusInterest && (plusInterested
            ? <p className="text-sm text-muted-foreground" data-testid="onboarding-plus-noted">{zh ? "Plus 开售时你会第一个知道。" : "You'll be the first to know when Plus opens."}</p>
            : <button type="button" data-testid="onboarding-plus-tellme" onClick={onPlusInterest}
                className="text-sm text-muted-foreground underline decoration-muted-foreground/30 underline-offset-2 hover:text-foreground">
                {zh ? "对 Plus 感兴趣？开售时通知我" : "Interested in Plus? Tell me when it opens"}
              </button>)}
        </motion.div>
      </main>
    </div>
  );
}
