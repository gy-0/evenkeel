import { Scene, type ScenePanel } from "@/components/scene/Scene";
import type { Lang } from "@/copy";
import { BRAND } from "@/brand";

/**
 * The landing's scroll story, between the hero and Ask: money in pieces, pulled into one place, then watched over
 * time. The shader draws the three acts (streams into a pool, one hub fanning to every account, lines through
 * time); the words sit in normal flow, so they read the same with motion off.
 */
const PANELS: Record<Lang, ScenePanel[]> = {
  en: [
    { id: "pieces", eyebrow: "01 · Today", title: "Your money lives in pieces.", body: "Pay lands at one bank. Rent leaves from another. The card bill waits at a third. Checking means five logins." },
    { id: "one-place", eyebrow: `02 · ${BRAND}`, title: "Pulled into one place.", body: "Every account, card and loan in one list, refreshed from your banks. One number for what you own and what you owe." },
    { id: "over-time", eyebrow: "03 · Every day after", title: "Watch the whole picture move.", body: "Net worth by the day, every bank on one line. See the month that went sideways without opening a single bank app." },
  ],
  zh: [
    { id: "pieces", eyebrow: "01 · 现在", title: "钱散在好几个地方。", body: "工资进一家银行，房租从另一家扣，信用卡账单又在第三家。想看一眼，得登录五次。" },
    { id: "one-place", eyebrow: `02 · ${BRAND}`, title: "汇成一处。", body: "每个账户、每张卡、每笔贷款汇成一张清单，直接从银行刷新。你有多少、欠多少，一个数字说清。" },
    { id: "over-time", eyebrow: "03 · 以后每一天", title: "看清全局怎么变。", body: "净资产按天画出来，所有银行在一条线上。哪个月走偏了，不用打开任何一个银行 App 也看得见。" },
  ],
};

export default function LandingScene({ lang }: { lang: Lang }) {
  return (
    <div id="story" data-testid="landing-scene">
      <Scene panels={PANELS[lang]} label={lang === "zh" ? "钱怎么汇到一处" : "How your money comes together"} />
    </div>
  );
}
