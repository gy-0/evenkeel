import { BRAND } from "@/brand";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { getJson, postJson, type Notification } from "@/api";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAppLang } from "@/i18n";

const ago = (t: number, zh: boolean) => {
  const s = Date.now() / 1000 - t;
  if (zh) return s < 3600 ? `${Math.max(1, Math.round(s / 60))} 分钟前` : s < 86400 ? `${Math.round(s / 3600)} 小时前` : `${Math.round(s / 86400)} 天前`;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
};

/** The bell: every alert Plainsight raised for a member, newest first. Opening it marks them read. */
export default function NotificationBell() {
  const zh = useAppLang()[0] === "zh";
  const [items, setItems] = useState<Notification[]>([]);
  useEffect(() => {
    const load = () => getJson<{ items: Notification[] }>("/api/me/notifications").then((r) => setItems(r.items)).catch(() => {});
    load();
    const t = window.setInterval(load, 5 * 60_000);
    return () => window.clearInterval(t);
  }, []);
  const unread = items.filter((i) => !i.read).length;
  return (
    <DropdownMenu onOpenChange={(o) => { if (o && unread) { postJson("/api/me/notifications/read", {}).catch(() => {}); setItems((xs) => xs.map((x) => ({ ...x, read: true }))); } }}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={zh ? (unread ? `${unread} 条新提醒` : "提醒") : unread ? `${unread} new alerts` : "Alerts"}>
          <Bell />
          {unread > 0 && <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-negative text-[10px] font-semibold text-white">{unread}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <DropdownMenuLabel className="px-4 py-3">{zh ? "提醒" : "Alerts"}</DropdownMenuLabel>
        <DropdownMenuSeparator className="m-0" />
        {items.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">{zh ? `还没有提醒。${BRAND} 每天都会帮你看一遍银行账户。` : `Nothing yet. ${BRAND} checks your banks every day.`}</p> : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {items.map((n) => (
              <li key={n.id} className="px-4 py-3">
                <p className="flex items-start justify-between gap-3 text-sm font-medium">{n.title}<span className="shrink-0 text-xs font-normal text-muted-foreground">{ago(n.created_at, zh)}</span></p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
