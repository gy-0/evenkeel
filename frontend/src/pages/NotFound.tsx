import { Brand } from "@/components/Brand";
import { BRAND } from "@/brand";

/** An address that isn't a page: say so, and offer the way back. */
export default function NotFound() {
  const zh = (navigator.language || "").toLowerCase().startsWith("zh") || window.location.pathname.startsWith("/zh");
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b"><div className="mx-auto flex h-16 max-w-3xl items-center px-5 sm:px-8"><a href={zh ? "/zh" : "/"} aria-label={BRAND}><Brand /></a></div></header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 pb-24 sm:px-8">
        <p className="text-sm text-muted-foreground">404</p>
        <h1 className="mt-3 font-display text-[44px] leading-[1.04] tracking-[-0.015em] sm:text-[60px]">{zh ? "这里没有页面。" : "There's no page here."}</h1>
        <p className="mt-4 max-w-md text-[17px] leading-relaxed text-muted-foreground">{zh ? "链接可能输错了，或者这个页面已经搬走。" : "The link may be mistyped, or the page has moved."}</p>
        <p className="mt-8"><a href={zh ? "/zh" : "/"} className="press ink-btn inline-flex h-11 items-center rounded-full px-6 text-[15px] font-medium">{zh ? "回到首页" : "Back to the start"}</a></p>
      </main>
    </div>
  );
}
