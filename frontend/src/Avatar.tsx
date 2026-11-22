import { useState } from "react";
import { pretty } from "./format";

const PALETTE = ["#1f5c4a", "#3b6ea8", "#a8653b", "#7a4ea8", "#3b8a8a", "#a83b5a", "#5a7a2e"];

export default function Avatar({ name, logo }: { name: string; logo?: string | null }) {
  const [bad, setBad] = useState(false);
  if (logo && !bad) return <span className="avatar logo" aria-hidden="true"><img src={logo} alt="" loading="lazy" onError={() => setBad(true)} /></span>;
  const clean = pretty(name).replace(/[^A-Za-z]/g, "");
  const color = PALETTE[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETTE.length];
  return <span className="avatar" style={{ background: color }} aria-hidden="true">{(clean[0] || "?").toUpperCase()}</span>;
}
