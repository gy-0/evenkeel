import { ArrowLeft } from "lucide-react";
import { BRAND } from "@/brand";
import { Brand } from "@/components/Brand";
import { cn } from "@/lib/utils";

/** The shell every public card page wears: the same header, the same language toggle that mirrors
 *  the current path, the same door back to the matcher. One component, so the pages can never drift apart. */
export default function CardShell({ children, zh, langLink, wide }: {
  children: React.ReactNode; zh: boolean; langLink: string; wide?: boolean;
}) {
  const home = zh ? "/zh" : "/";
  const matcher = zh ? "/zh/cards" : "/cards";
  return (
    <div className={cn("min-h-dvh bg-background text-foreground", zh && "lang-zh")}>
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className={cn("mx-auto flex h-16 items-center justify-between px-5 sm:px-8", wide ? "max-w-5xl" : "max-w-4xl")}>
          <a href={home} aria-label={BRAND}><Brand /></a>
          <div className="flex items-center gap-4 text-sm">
            <a href={langLink} className="text-muted-foreground hover:text-foreground">{zh ? "EN" : "中文"}</a>
            <a href={matcher} className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{zh ? "匹配器" : "Matcher"}</a>
          </div>
        </div>
      </header>
      <main className={cn("mx-auto px-5 pb-24 sm:px-8", wide ? "max-w-5xl" : "max-w-4xl")}>{children}</main>
    </div>
  );
}
