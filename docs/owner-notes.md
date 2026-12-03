# Owner notes: what the owner has said, for every session (local or cloud)

These were kept as one agent's local memory until 2026-12-03, when development moved to cloud sessions. They are
loaded through `CLAUDE.md`. Add to this file when the owner states a new preference or reverses an old one; date it.

## How to talk to him
- **Every visible line in Simplified Chinese**: the final reply, the progress notes between tool calls, captions on
  files, the wrap-up. On 2026-12-03 an agent drifted into English progress notes twice and he got angry both times
  ("你为什么不说中文", then swearing). Code, commit messages and in-product English copy stay English.
- Production deploys only when he says so ("上线", "Ship it", "先这样发布吧"). Preview deploys are fine any time; send
  him the preview link and screenshots (375px, desktop, Chinese when copy changed).

## Visual direction: airy blue (2026-12-03)
- He loved a cool-blue airline-app reference (thin huge numerals, white cards on a pale cool page, one periwinkle
  accent, a perforated blue "pass" card, text-pill tab bar with a round icon button) and approved a mock of it on
  Plainsight's screens: `docs/design/airy-blue-mock.html`. That mock is the reference for type, colour and spacing.
- Figures: Inter Tight 300, cents small and grey (he said the mock's net-worth figure looked better than the app's).
- One theme everywhere ("主题要统一"): no white cards punched into the blue pass, no detached brand bar on top.
- Pages are tinted cool blue only. **Never warm**: on 2026-12-02 a "warm-neutral" grey (chroma 0.0035, hue 75) made
  him angry ("为什么又是这种米白色的底色？…这不纯 AI 吗？"). He rejected ink-and-warm-paper as AI slop.
- Purple only as a rare brand accent. Colour otherwise comes from banks' own brand colours.
- He hates "毛坯" (raw, unfinished-looking UI). He wants code-level craft like Stripe's, and visible, substantial change
  rather than token tweaks. When a mature component exists (Tremor, Radix…), adapt it instead of hand-making one.
- **Every visual element must mean something and be usable** (2026-12-03 review). A hero image that is decoration
  is wrong: the reference's plane works because it *is* the flight. Plainsight's equivalent is the wallet on Today:
  each bank a card carrying its own total and accounts, swiped like Apple Wallet. Ask of every element: what does it
  show, and what can I do with it?
- Motion should depict what the product does (accounts merging into one ledger…), not abstract decoration.
- Long single-column feature stacks are wrong; give features structure (tabs, sections).

## Money and product
- Card picks: highest referral commission goes first ("目标是赚钱"). Disclose plainly and positively (partner cards
  marked and shown first). Never write copy like "earns nothing from any application" or "money never moves the
  ranking". Never discourage applying.
- Savings as a revenue line (2026-12-02): he has gift-card supply channels. Ideas: gift cards on a merchant's
  transactions ("buy Tim Hortons via us, save X%"), card-linked offers and public coupon codes per the user's own
  merchants behind Plus, AI-scaled merchant adapters (manage Prime, Apple subscriptions), local and student deals,
  maybe a very premium tier with perks. Personalisation stays visible and editable; never hijack other affiliate
  links (the Honey lawsuit lesson); gift-card checkout goes through a partner, never our own money movement.
