import { useState } from "react";
import { Fingerprint, Loader2 } from "lucide-react";
import type { ApiError, Member } from "@/api";
import { signIn, signUp } from "@/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** Create an account or sign in, with a passkey. One dialog, two modes. */
export default function AccountDialog({ open, onOpenChange, mode: initial = "signup", reason, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; mode?: "signup" | "signin"; reason?: string; onDone: (m: Member, created: boolean) => void;
}) {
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
      setError(err.code === "unknown_passkey" ? "That passkey isn't registered here. Create an account instead." : err.message || "Something went wrong. Try again.");
      if (err.code === "unknown_passkey") setMode("signup");
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (o) setMode(initial); setError(null); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <span className="ai-orb mb-2 size-10" aria-hidden="true" />
          <DialogTitle className="font-display text-3xl font-normal tracking-[-0.01em]">{mode === "signup" ? "Keep your money in one place" : "Welcome back"}</DialogTitle>
          <DialogDescription>
            {reason ?? (mode === "signup"
              ? "Your banks stay linked and sync on their own, on every device. No password: your face, fingerprint or device PIN is the key."
              : "Use the passkey you created for Plainsight.")}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); go(); }}>
          {mode === "signup" && (
            <label className="block space-y-1.5 text-sm">
              <span className="text-muted-foreground">What should we call you? <span className="text-xs">(optional)</span></span>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" placeholder="First name" />
            </label>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" size="lg" className="h-11 w-full rounded-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Fingerprint />}{mode === "signup" ? "Create account with a passkey" : "Sign in with a passkey"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {mode === "signup" ? "Already have an account? " : "New to Plainsight? "}
            <button type="button" className="font-medium text-foreground underline-offset-4 hover:underline" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(null); }}>
              {mode === "signup" ? "Sign in" : "Create an account"}
            </button>
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
