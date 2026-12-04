import { BRAND } from "@/brand";
import { useEffect, useState } from "react";
import { Fingerprint, Loader2, Mail } from "lucide-react";
import type { ApiError, Member } from "@/api";
import { fetchProviders, signIn, signInPassword, signUp, signUpPassword, type AuthProviders } from "@/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLang } from "@/i18n";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-1 2.3-2.1 3v2.5h3.4c2-1.8 3-4.5 3-7.3z" opacity=".88" />
      <path d="M12 22c2.8 0 5.1-.9 6.8-2.5l-3.4-2.5c-.9.6-2.1 1-3.4 1-2.6 0-4.9-1.8-5.7-4.2H2.8v2.6C4.5 19.8 8 22 12 22z" opacity=".76" />
      <path d="M6.3 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.6H2.8C2.1 9 1.8 10.5 1.8 12s.3 3 1 4.4l3.5-2.6z" opacity=".64" />
      <path d="M12 6c1.5 0 2.9.5 3.9 1.5l2.9-2.9C17.1 2.9 14.8 2 12 2 8 2 4.5 4.2 2.8 7.6l3.5 2.6C7.1 7.8 9.4 6 12 6z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M16.7 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.6 0-1.6-.7-2.7-.7-1.4 0-2.7.8-3.4 2.1-1.5 2.6-.4 6.4 1 8.5.7 1 1.5 2.2 2.6 2.1 1 0 1.4-.7 2.7-.7 1.2 0 1.6.7 2.7.7 1.1 0 1.8-1 2.5-2 .8-1.2 1.1-2.3 1.1-2.4 0-.1-2.2-.9-2.2-3.5zM14.6 6.2c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.5-1.2z" />
    </svg>
  );
}

/** Create an account or sign in: Email + Password, Google, Apple, or Passkey. */
export default function AccountDialog({ open, onOpenChange, mode: initial = "signup", reason, reasonZh, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; mode?: "signup" | "signin"; reason?: string; reasonZh?: string; onDone: (m: Member, created: boolean) => void;
}) {
  const { zh, L } = useLang();
  const [mode, setMode] = useState(initial);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"password" | "passkey" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProviders>({ passkey: true, password: true, google: false, apple: false });

  useEffect(() => {
    if (open) void fetchProviders().then(setProviders);
  }, [open]);

  const submitPassword = async () => {
    setBusy("password"); setError(null);
    try {
      const m = mode === "signup"
        ? await signUpPassword(email, password, name)
        : await signInPassword(email, password);
      onDone(m, mode === "signup");
      onOpenChange(false);
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "email_taken") {
        setError(L("An account with this email already exists. Sign in instead.", "该邮箱已注册，请直接登录。"));
        setMode("signin");
      } else if (err.code === "invalid_credentials") {
        setError(L("Email or password is incorrect.", "邮箱或密码不正确。"));
      } else if (err.code === "invalid_email") {
        setError(L("Enter a valid email address.", "请输入有效的邮箱地址。"));
      } else {
        setError((zh ? err.message_zh ?? err.message : err.message) || L("Something went wrong. Try again.", "出了点问题，请再试一次。"));
      }
    } finally { setBusy(null); }
  };

  const goPasskey = async () => {
    setBusy("passkey"); setError(null);
    try {
      const m = mode === "signup" ? await signUp(name) : await signIn();
      if (m) { onDone(m, mode === "signup"); onOpenChange(false); }
    } catch (e) {
      const err = e as ApiError;
      setError(err.code === "unknown_passkey"
        ? L("That passkey isn't registered here. Create an account instead.", "这个通行密钥还没在这里注册过，请先创建账户。")
        : (zh ? err.message_zh ?? (err.code === "network" ? `连不上 ${BRAND}。请检查网络后再试一次。` : err.message) : err.message) || L("Something went wrong. Try again.", "出了点问题，请再试一次。"));
      if (err.code === "unknown_passkey") setMode("signup");
    } finally { setBusy(null); }
  };

  const goOAuth = (provider: "google" | "apple") => {
    if ((provider === "google" && !providers.google) || (provider === "apple" && !providers.apple)) {
      setError(provider === "google"
        ? L("Google sign-in is being enabled. Use email & password or a passkey for now.", "Google 登录正在配置中，目前可直接使用邮箱密码或通行密钥。")
        : L("Sign in with Apple is being enabled. Use email & password or a passkey for now.", "Apple 登录正在配置中，目前可直接使用邮箱密码或通行密钥。"));
      return;
    }
    window.location.href = `/api/auth/oauth/${provider}`;
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (o) setMode(initial); setError(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <span className="ai-orb mb-2 size-10" aria-hidden="true" />
          <DialogTitle className="font-display text-3xl font-normal tracking-[-0.01em]">{mode === "signup" ? L("Keep your money in one place", "把你的钱放在一处看清") : L("Welcome back", "欢迎回来")}</DialogTitle>
          <DialogDescription>
            {(zh && reasonZh ? reasonZh : reason) ?? (mode === "signup"
              ? L("Sign up with email, Google, Apple, or a passkey. Your banks stay synced on every device.", "支持邮箱密码、Google、Apple 或通行密钥注册，多设备自动同步。")
              : L(`Sign in to your ${BRAND} account.`, `登录你的 ${BRAND} 账户。`))}
          </DialogDescription>
        </DialogHeader>

        {/* Social & Passkey quick sign-in */}
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" variant="outline" className="h-10 rounded-full" disabled={!!busy} onClick={() => goOAuth("google")}>
            <GoogleIcon /><span>Google</span>
          </Button>
          <Button type="button" variant="outline" className="h-10 rounded-full" disabled={!!busy} onClick={() => goOAuth("apple")}>
            <AppleIcon /><span>Apple</span>
          </Button>
        </div>

        <Button type="button" variant="outline" className="h-10 w-full rounded-full" disabled={!!busy} onClick={goPasskey}>
          {busy === "passkey" ? <Loader2 className="animate-spin" /> : <Fingerprint />}
          {mode === "signup" ? L("Continue with passkey", "用通行密钥创建账户") : L("Sign in with passkey", "用通行密钥登录")}
        </Button>

        <div className="relative flex items-center py-0.5 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          <span className="px-2.5">{L("or with email", "或使用邮箱")}</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submitPassword(); }}>
          {mode === "signup" && (
            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">{L("Name", "称呼")} <span className="text-xs">{L("(optional)", "（选填）")}</span></span>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" placeholder={L("First name", "名字")} />
            </label>
          )}
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">{L("Email", "邮箱")}</span>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">{L("Password", "密码")}</span>
            <Input type="password" required minLength={mode === "signup" ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder={mode === "signup" ? L("At least 8 characters", "至少 8 位密码") : "••••••••"} />
          </label>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" size="lg" className="h-11 w-full rounded-full" disabled={!!busy}>
            {busy === "password" ? <Loader2 className="animate-spin" /> : <Mail />}
            {mode === "signup" ? L("Create account", "创建账户") : L("Sign in", "登录")}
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
