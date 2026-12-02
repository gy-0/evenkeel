import { useState } from "react";
import { BRAND } from "@/brand";
import { Scene, type ScenePanel } from "./Scene";
import type { TheaterStats } from "./engine";

const PANELS: ScenePanel[] = [
  {
    id: "lab-money-in",
    eyebrow: "01 · Money in",
    title: "Income arrives in waves.",
    body: "Paychecks, transfers and refunds land on different days. The stage reads them as one flow, then asks what each one is for.",
    note: "Development preview. Illustrative copy.",
  },
  {
    id: "lab-money-out",
    eyebrow: "02 · Money out",
    title: "Every dollar gets a job.",
    body: "Rent, food, transport, card payments and savings leave the same pool. The split is visible before it becomes a surprise.",
    note: "Development preview. Illustrative copy.",
  },
  {
    id: "lab-what-remains",
    eyebrow: "03 · What remains",
    title: "The gap is the truth.",
    body: "Safe to spend is what is left after bills, tax and a cushion. When the number is zero, the plan says zero.",
    note: "Development preview. Illustrative copy.",
  },
];

/**
 * Development-only page for the scene engine (`/motion-lab-preview`).
 * main.tsx imports it behind import.meta.env.DEV, so production never loads it.
 */
export default function MotionLab() {
  const [stats, setStats] = useState<TheaterStats | null>(null);
  return (
    <>
      <Scene panels={PANELS} label={`${BRAND} motion lab preview`} onStats={setStats} />
      <output
        data-testid="lab-stats"
        style={{ position: "fixed", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" }}
      >
        {stats ? `${stats.fps.toFixed(1)} fps ${stats.quality.toFixed(2)}x ${stats.width}x${stats.height}` : "starting"}
      </output>
    </>
  );
}
