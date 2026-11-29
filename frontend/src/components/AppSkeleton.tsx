/** What a returning visitor sees for the second it takes to fetch their money: the app's own frame, quietly
 *  shimmering, never a flash of the marketing page. */
import { getAppLang } from "@/i18n";

export default function AppSkeleton() {
  const bar = "rounded-md bg-muted/80 animate-pulse";
  return (
    <div className="min-h-dvh bg-background" aria-busy="true" aria-label={getAppLang() === "zh" ? "正在加载你的账户" : "Loading your accounts"}>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-3 border-r bg-sidebar p-5 lg:flex">
        <div className="mb-4 h-7 w-32 rounded-md bg-foreground/[0.07]" />
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-6 rounded-md bg-foreground/[0.05]" style={{ width: `${55 + ((i * 17) % 30)}%` }} />)}
      </aside>
      <header className="flex h-14 items-center border-b px-4 lg:hidden"><div className="h-7 w-28 rounded-md bg-muted" /></header>
      <main className="lg:pl-60">
        <div className="mx-auto w-full max-w-6xl space-y-8 px-4 pt-8 sm:px-6 lg:px-10 lg:pt-12">
          <div className={`${bar} h-3 w-56`} />
          <div className="grid gap-10 lg:grid-cols-[1fr_400px]">
            <div className="space-y-4">
              <div className={`${bar} h-4 w-52`} />
              <div className={`${bar} h-20 w-72`} />
              <div className={`${bar} h-4 w-full max-w-md`} />
            </div>
            <div className={`${bar} h-44 rounded-2xl`} />
          </div>
          <div className={`${bar} h-40 rounded-2xl`} />
        </div>
      </main>
    </div>
  );
}
