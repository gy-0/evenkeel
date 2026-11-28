import type { Overview } from "./api";

/** The visitor's own answers about their credit standing: declared, never inferred, and they can change or
 *  clear them. Visitors keep them on this device; members keep them in their account prefs. Either way they
 *  travel with every overview request so the server — never the browser — does the card arithmetic. */

export type CardProfile = { credit_tier?: "excellent" | "good" | "fair" | "limited"; newcomer?: boolean };

const KEY = "plainsight.card-profile.v1";

export function localCardProfile(): CardProfile {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}") ?? {}; } catch { return {}; }
}

export function saveLocalCardProfile(next: CardProfile) {
  try {
    if (next.credit_tier || next.newcomer) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable */ }
}

/** The profile in force: the member's stored answer if they're signed in, else this device's. */
export function cardProfileOf(d: Overview | null): CardProfile {
  return (d?.prefs?.card_profile as CardProfile | undefined) ?? localCardProfile();
}
