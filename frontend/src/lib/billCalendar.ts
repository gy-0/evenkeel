import { BRAND, SITE } from "@/brand";

// One floating, all-day event per date; no account or merchant data enters the file.
export function billCalendar(dates: readonly string[], zh: boolean, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${BRAND}//Bill dates//EN`, "CALSCALE:GREGORIAN"];
  for (const date of [...new Set(dates)].sort()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const compact = date.replace(/-/g, "");
    lines.push("BEGIN:VEVENT", `UID:bill-day-${compact}@${new URL(SITE).hostname}`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact}`,
      zh ? "SUMMARY:预计有账单扣款" : "SUMMARY:Expected bill charge",
      zh ? "DESCRIPTION:预计日期。请向商家核实。" : "DESCRIPTION:Estimated date. Check with your provider.",
      "CLASS:PRIVATE", "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  return [...lines, "END:VCALENDAR", ""].join("\r\n");
}

export function downloadBillCalendar(dates: string[], zh: boolean) {
  const url = URL.createObjectURL(new Blob([billCalendar(dates, zh)], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "expected-bill-dates.ics";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
