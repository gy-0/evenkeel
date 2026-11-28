import { BRAND } from "@/brand";
import { useState } from "react";
import { Fingerprint, Loader2 } from "lucide-react";
import type { ApiError, Member } from "@/api";
import { signIn, signUp } from "@/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAppLang } from "@/i18n";

/** Create an account or sign in, with a passkey. One dialog, two modes. */
export default function AccountDialog({ open, onOpenChange, mode: initial = "signup", reason, reasonZh, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; mode?: "signup" | "signin"; reason?: string; reasonZh?: string; onDone: (m: Member, created: boolean) => void;
}) {
  const zh = useAppLang()[0] === "zh";
  const L = (en: string, cn: string) => (zh ? cn : en);
  const [mode, setMode] = useState(initial);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    try {
      const m = mode === "signup" ? await signUp(name) : await signIn();
      if (m) { onDone(m, mode === "signup"); onOpenChange(false); }
    } catch (e) {
      const err = e as ApiError;
      setError(err.code === "unknown_passkey"
        ? L("That passkey isn't registered here. Create an account instead.", "这个通行密钥还没在这里注册过，请先创建账户。")
        : (zh ? err.message_zh ?? (err.code === "network" ? `连不上 ${BRAND}。请检查网络后再试一次。` : err.message) : err.message) || L("Something went wrong. Try again.", "出了点问题，请再试一次。"));
      if (err.code === "unknown_passkey") setMode("signup");
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (o) setMode(initial); setError(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <span className="ai-orb mb-2 size-10" aria-hidden="true" />
          <DialogTitle className="font-display text-3xl font-normal tracking-[-0.01em]">{mode === "signup" ? L("Keep your money in one place", "把你的钱放在一处看清") : L("Welcome back", "欢迎回来")}</DialogTitle>
          <DialogDescription>
            {(zh && reasonZh ? reasonZh : reason) ?? (mode === "signup"
              ? L("Your banks stay linked and sync on their own, on every device. No password: your face, fingerprint or device PIN is the key.", "银行保持连接，在每台设备上自动同步。不用密码：你的面容、指纹或设备密码就是钥匙。")
              : L(`Use the passkey you created for ${BRAND}.`, `用你为 ${BRAND} 创建的通行密钥登录。`))}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); go(); }}>
          {mode === "signup" && (
            <label className="block space-y-1.5 text-sm">
              <span className="text-muted-foreground">{L("What should we call you?", "我们怎么称呼你？")} <span className="text-xs">{L("(optional)", "（选填）")}</span></span>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" placeholder={L("First name", "名字")} />
            </label>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" size="lg" className="h-11 w-full rounded-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Fingerprint />}{mode === "signup" ? L("Create account with a passkey", "用通行密钥创建账户") : L("Sign in with a passkey", "用通行密钥登录")}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {mode === "signup" ? L("Already have an account? ", "已经有账户了？") : L(`New to ${BRAND}? `, `第一次用 ${BRAND}？`)}
            <button type="button" className="font-medium text-foreground underline-offset-4 hover:underline" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(null); }}>
              {mode === "signup" ? L("Sign in", "登录") : L("Create an account", "创建账户")}
            </button>
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
