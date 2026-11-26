/** What a returning visitor sees for the second it takes to fetch their money: the app's own frame, quietly
 *  shimmering, never a flash of the marketing page. */
export default function AppSkeleton() {
  const bar = "rounded-md bg-muted/80 animate-pulse";
  return (
    <div className="min-h-dvh bg-background" aria-busy="true" aria-label="Loading your money">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-3 bg-[#0a2540] p-5 lg:flex">
        <div className="mb-4 h-7 w-32 rounded-md bg-white/10" />
        {Array.from({ length: 7 }, (_, i) => <div key={i} className="h-5 rounded-md bg-white/[0.06]" style={{ width: `${60 + ((i * 17) % 30)}%` }} />)}
      </aside>
      <header className="flex h-14 items-center border-b px-4 lg:hidden"><div className="h-7 w-28 rounded-md bg-muted" /></header>
      <main className="lg:pl-60">
        <div className="mx-auto w-full max-w-6xl space-y-8 px-4 pt-8 sm:px-6 lg:px-10 lg:pt-12">
          <div className={`${bar} h-3 w-40`} />
          <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
            <div className="space-y-4">
              <div className={`${bar} h-12 w-64`} />
              <div className={`${bar} h-8 w-full max-w-xl`} />
              <div className={`${bar} h-8 w-4/5 max-w-lg`} />
              <div className={`${bar} h-5 w-3/5 max-w-md`} />
            </div>
            <div className={`${bar} h-48 rounded-2xl`} />
          </div>
          <div className={`${bar} h-36 rounded-2xl`} />
          <div className={`${bar} h-44 rounded-2xl`} />
        </div>
      </main>
    </div>
  );
}
