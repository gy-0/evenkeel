# Overnight product log

This log is written for the owner: what changed, why, and where to look. Newest batches first.

## 收尾 (2026-11-27 12:58) — Shift closed on the owner's word

**State at handover.** Backend 584 passed / E2E 108 passed, all green; production healthy; GitHub `gy-0/evenkeel` fully synced at `5aa5dc5` — zero unpushed commits, zero uncommitted files. 60+ batches shipped overnight, every one deployed to production. HANDOFF.md carries the owner's first-look list; the approval queue (Dodo keys, email provider, privacy contact, Vercel-GitHub link, model residency) is unchanged and waiting on the owner. The monthly-brief deep-dive and alerts-email preparation remain the next priorities when work resumes. UI surfaces were frozen the moment the owner started verifying with his own eyes.

## Batch 98 — Private mode: brand names stop leaking in lowercase and short forms

**Why.** Private mode's promise — the model sees aliases, never the names in your financial life — had two holes. Institution short forms leaked ("Ally" passed through when only "Ally Bank" was aliased). And case-sensitive matching leaked everything lowercase: people type "netflix" and "chase" lowercase, and those sailed to the model unaliased.

**What changed.** Institution tokens join their bank's alias; proper names match case-insensitively while derived tokens ("express") stay strict so ordinary words never garble. Roundtrips restore real names. Production verified end-to-end: the private-mode answer reads "Nothing from Netflix has hit your accounts…" — the model saw Merchant F.

**Verified.** Backend 584 passed, E2E 108 passed. Deployed.

## Batch 97 — The connect click answers where it was clicked

**Why.** "Connect your bank" opens Plaid, but the token roundtrip takes seconds — and the "Opening Plaid…" spinner sat below the hero buttons, out of sight. For those seconds the product looked dead at the exact moment a visitor decided to trust it.

**What changed.** The busy state now lives inside the clicked button: spinner + label inline, hero and nav CTA both.

**Verified.** Production serves the new build; Backend 582, E2E 108. Deployed.

## Batch 96 — JSON armor: a user never sees raw model output again

**Why.** Caught in production: "should I lease or buy a car" once answered with the model's raw JSON — `{"headline": "Buy, don't lease"…` — because an unescaped apostrophe broke the reply parse and the fallback served the raw body. The machine showing through the answer is the one failure mode a consumer finance product may never ship.

**What changed.** The parse now salvages answer text from malformed objects; total garbage empties out so deterministic rules answer instead. Pinned in tests. Production verified 5/5 clean. Plus: empty states speak in words not zeros ("No subscriptions detected yet…"), CJK-adjacent amounts parse (周末能花100吗), and 哪里能省钱 routes to the spending breakdown.

**Verified.** Backend 582 passed, E2E 108 passed. Deployed.

## Batch 95 — The miss-hunt firewall, compound questions, and the biggest-purchase fix

**Why.** "Biggest purchase this month" answered "I don't see any spending at biggest" — the bare-merchant detector swallowed the superlative. Aggregation and superlative words (biggest, average, weekly, monthly) can never be merchants now. Compound questions ("how much did I spend and earn") answer both sides via cash_flow. And the overnight manual batteries are now a permanent CI firewall: 22 harvested natural phrasings that each routed wrong once, pinned so they can never route wrong again.

**Verified.** Backend 577 passed (semantic eval 266 → 288 lines), E2E 108 passed. The final integrity battery holds 18/18 simultaneously. Deployed.

## Batch 94 — Anxiety routing and the card-balance fix

**Why.** "Credit card balance" answered with $43,365 in available cash — the exact opposite of what was asked, in the most confident voice. Card balance questions now answer with the debt across cards. Plus: overdraft anxiety routes to health, "will I make rent" to afford (while "will I make it to payday" correctly stays health), and conceptual interest questions ("explain compound interest") reach the LLM instead of triggering your debt numbers.

**Verified.** Backend 505 passed (semantic eval 259 → 262 lines), E2E 108 passed. Deployed.

## Batch 93 — Amountless afford weighs a typical purchase; day questions get day windows

**Why.** "Can I afford coffee" used to answer with the generic safe-to-spend figure — the same reply as "can I afford a house". Now it weighs the median purchase in that category. And "what did I buy yesterday" fell to the help menu while "spending last friday" answered with the whole month. Day references resolve in both languages, single-day answers say the day once instead of a zero-length span.

**Verified.** Backend 493 passed (semantic eval 249 → 253 lines), E2E 108 passed. Deployed.

## Batch 92 — Spending answers carry the comparison; payer income answers carry the payer

**Why.** Two meaning fixes. "You spent $406 on groceries" was a number without meaning — now it closes with the comparison: "below your usual $526 a month", honest arithmetic over recent full months, both languages. And "uber earnings" used to answer with total income — every deposit wearing Uber's name. Payer income questions now filter: "Uber paid you $474.63 in November so far, across 2 deposits."

**Verified.** Backend 487 passed (semantic eval 246 → 249 lines), E2E 108 passed. Deployed.

## Batch 91 — Seasonal windows, bare merchants, and the most basic Chinese money question

**Why.** Three correctness fixes in the question router: "last christmas" answered with this month instead of December; bare merchant questions ("costco spending") answered with everything instead of the honest missing-merchant note; and 我有多少钱 — the plainest possible money question — routed to the help menu as if the product didn't understand its own first question.

**Verified.** Backend 478 passed (semantic eval 238 → 242 lines), E2E 108 passed. Deployed.

## Batch 90 — Lowercase merchant names: "did I spend at costco" stops answering with everything

**Why.** Real users type merchant names lowercase. The missing-merchant probe only matched capitalized names, so "costco" fell silent and the answer quoted total spending on everything — the honest-sounding wrong answer, the most dangerous kind.

**What changed.** Lowercase names resolve: never-been merchants answer honestly with "I don't see any spending at costco — either you haven't been there, or your bank records it under a different name."

**Verified.** Backend 469 passed (semantic eval 234 → 236 lines), E2E 108 passed. Deployed.

## Batch 89 — Chinese numeral periods: 过去三个月， 最近两周 parse as real windows

**Why.** 过去三个月 — a natural way to ask for a quarter — parsed to nothing and answered with this month. Chinese numerals in relative periods now resolve.

**Verified.** Backend 466 passed (semantic eval 228 → 234 lines), E2E 108 passed. Deployed.

## Batch 88 — "How much did I spend in October" stops answering about this month

**Why.** A named month parsed to nothing: the question fell back to this_month and the user got November's partial figures under October's name — the wrong window wearing the right month's name.

**What changed.** Calendar months resolve in both languages ("in october", 十月份, Chinese numerals included), the window is the true month, and the answer names it honestly.

**Verified.** Backend 460 passed (semantic eval 219 → 228 lines), E2E 108 passed. Deployed.

## Batch 87 — The deficit question answers with the monthly average, not one partial month

**Why.** "How much do I lose each month" used to answer with the current partial month — where income has not landed yet, so every household looks like it is bleeding. A deficit question is about the average.

**What changed.** The headline is now the mean over recent full months (+$144.90/月 for Maya — honest good news instead of a panic artifact), with the month's detail honestly after. The non-deficit cash_flow answer is untouched.

**Verified.** Backend 451 passed, E2E 108 passed. Deployed.

## Batch 86 — Every intent now has semantic eval coverage

**Why.** readonly and subscriptions were the last two intents with no eval at all — silent regressions could have shipped unseen.

**What changed.** Nine more lines close the map: every way a question can route is guarded, in both languages, across all three households. The semantic eval stands at 219 lines, up from 90 at midnight.

**Verified.** Backend 451 passed, E2E 108 passed. Deployed.

## Batch 85 — "Transfer $1000" is answered with the honest boundary

**Why.** A transfer request used to fall into cash_flow and receive a lecture about spending — the right numbers for a question nobody asked, and silence about the one thing that matters: Plainsight can never move money.

**What changed.** The readonly intent answers directly in both languages — 我不动钱 / I never move money — and redirects to what the product can do: whether the transfer is affordable, and when it would be safe. The boundary is now a feature of the answer, not just of the system.

**Verified.** Backend 433 passed, E2E 108 passed. Deployed.

## Batch 84 — Chinese numerals and the k suffix: amounts people actually type

**Why.** 能花两千块吗 — a perfectly natural question — parsed to no amount at all: Chinese numerals (两千块, 三百刀) were invisible, as was the k suffix (costs 3k). The afford answer could only shrug.

**What changed.** Both parse now; the verdict for 能花两千块买个包吗 answers with the real judgment — thirteen months of usual leftover, irregular income, the expensive card first.

**Verified.** Backend 433 passed (semantic eval 195 → 201 lines), E2E 108 passed. Deployed.

## Batch 83 — Deficit phrasings, loan timing, stop-paying

**Why.** The twelfth and thirteenth rounds: "how much do I lose each month" and 每月亏多少 — the deficit question — fell to help; 车贷什么时候扣 (when does the car payment come out) fell to help; "stop paying for chatgpt" hit spending instead of the cancel answer.

**What changed.** Deficit phrasings join cash_flow in both languages; deduction-timing joins bills; stop-paying joins cancel — and now answers "ChatGPT Plus costs you $20 a month, $240 a year. Cancel it and every cent stays with you."

**Verified.** Backend 427 passed, E2E 108 passed. Deployed.

## Batch 82 — The English long tail joins: temptation, survival, where the paycheck goes

**Why.** Same hunt, other language: desire phrasings (thinking of getting / eyeing / tempted to book) are purchase judgments; survival phrasings (will I make it to payday / am I gonna be okay) are the question underneath every other question; both were falling to help or worse.

**What changed.** They route now, pinned across every household.

**Verified.** Backend 427 passed (semantic eval 177 → 195 lines — doubled since midnight), E2E 108 passed. Deployed.

## Batch 81 — The Chinese long tail: how people actually ask

**Why.** Round ten aimed at real Chinese sentences, not textbook ones, and eight misses fell out — every one a real question a real user would type. 我想买个包两千块合适吗 unheard; 这个月底能换个手机吗 misrouted to spending; 下周要交什么钱 and 还有什么没付的 falling to help; 我钱够不够用 and 存款还能撑多久 — the sufficiency and runway questions the product exists for — both unheard.

**What changed.** Desire-plus-judgment joins afford (想买/想换个/合适吗); 能换 joins afford; obligation phrasings join bills (要交/没付/还要交); bare timing joins payday (钱什么时候到); sufficiency and runway join health (够不够用/还能撑多久). 21 new evals pin the long tail across every household.

**Verified.** Backend 409 passed (semantic eval 156 → 177 lines), E2E 108 passed. Deployed.

## Batch 80 — Savings balances and biggest paychecks stop landing in the wrong report

**Why.** "How much is in my savings" hit the saving keyword and got a cash-flow verdict — a lecture about spending more than you earn in answer to a balance question. "Biggest paycheck this year" hit "biggest" and got a spending leaderboard.

**What changed.** Account-balance phrasings route to cash in both languages; biggest-deposit phrasings route to income.

**Verified.** Backend 388 passed, E2E 108 passed. Deployed.

## Batch 79 — "When does rent come out" answers with the date, not a list of everything

**Why.** A merchant-named bill question routed correctly to bills but answered with every bill: the user asks when rent comes out and learns that nine payments total $2,594 — the right database, the wrong answer.

**What changed.** The named charge leads: Riverside Properties Rent, next charges Dec 1, $1,850, with the rest honestly summed after. Chinese category questions (房租什么时候到期) reach the same focused answer through the charge's category, and the merchant's name is its pretty form rather than the raw Plaid string.

**Verified.** Backend 388 passed, E2E 108 passed. Deployed.

## Batch 78 — The payment rail is not the merchant; ruin anxiety reaches the health report

**Why.** Miss-hunt round seven, two finds. "ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT" reduced to "zelle to riverside" — the rail ate the first word of the merchant key, so "when does rent come out" never matched the rent. And "will I run out of money" / 钱会花光吗 — the most anxious question the product exists for — fell to help.

**What changed.** Payment rails (zelle, venmo, paypal, ach, transfer) are stripped from merchant keys; the landlord, and the word rent itself, survives. Ruin anxiety reaches the health report in both languages; splurge/treat-myself judgments join afford; merchant charge-date questions join bills.

**Verified.** Backend 388 passed, E2E 108 passed. Deployed.

## Batch 77 — A Canadian household no longer plans dollar-priced iPhones

**Why.** Priya and Sam's money is in Canadian dollars, but Ask's example questions priced the iPhone in US dollars — a small thing that says the product does not know whose money this is.

**What changed.** The examples carry the household's currency sign in both languages.

**Verified.** E2E 108 passed; Priya's chips read C$1,199 / C$200. Deployed.

## Batch 76 — Miss-hunt round five: rent due dates, too-much judgments, wealth trajectories

**Why.** The battery keeps finding real users losing deterministic answers: 房租付得起吗 routed to spending; "is $2000 too much for a watch" unheard; 房租什么时候到期 eaten by the merchant match (spending instead of bills); the wealth-trajectory question (richer or poorer / 越来越有钱还是越来越穷) falling to help.

**What changed.** 付得起 joins afford; "too much for" judgments join afford; 到期 joins bills; trajectory phrasing joins net_worth. Pinned across all households in both languages.

**Verified.** Backend 388 passed (semantic eval 141 → 156 lines), E2E 108 passed. Deployed.

## Batch 75 — Chinese users had no memory: 记一下， 记住， 别忘了 now all reach it

**Why.** The overnight's biggest asymmetry, found by the miss-hunt's fourth round: the memory regex heard only the exact word 记住. 记一下我要搬家了 — the way a Chinese speaker actually asks — fell through to help, which means the memory feature, the product's whole second act, did not exist in Chinese.

**What changed.** Six command forms now capture: 记一下 / 记住 / 记下 / 帮我记住 / 别忘了 / 不要忘记 / 记得, each pinned by tests. Two afford misses fixed on the way: "worth upgrading" was heard as net worth, and "do I have enough for a $500 gift" was unheard entirely.

**Verified.** Backend 373 passed (semantic eval 135 → 141 lines), E2E 108 passed. Deployed.

## Batch 74 — "Am I spending more than I earn" stops answering with an income report

**Why.** The comparison at the heart of cash flow matched "earn" first and got the income answer: the right numbers for the wrong question.

**What changed.** The spending-vs-earning comparison now wins over either side's keyword, in both languages (spending more than I earn, 我花的比挣的多吗, 入不敷出, 月光); "any money come in recently" reaches income.

**Verified.** Backend 367 passed (semantic eval 126 → 135 lines), E2E 108 passed. Deployed.

## Batch 73 — Seven more natural questions reach their deterministic answer

**Why.** A wider miss-hunt battery: each miss was a real user losing the deterministic answer to the model's mood. "When does stripe pay me" — the freelancer's most natural income question — fell to spending. "Am I saving enough" fell to help. "Is it ok if I buy coffee every day" — a habit question, the heart of the product — fell to spending.

**What changed.** Merchant income-timing is now a deterministic route (when does X pay me / X什么时候到账); saving-enough joins the health intent; everyday-habit questions join afford. The evals are honest about household data: a stripe-timing question only routes when stripe exists in that household's history.

**Verified.** Backend 358 passed (semantic eval 105 → 126 lines), E2E 108 passed. Deployed.

## Batch 72 — "What does my credit card cost me" reaches the interest answer

**Why.** The most natural way to ask what a card costs carried no interest keyword, so the rules sent it to spending — a grocery breakdown in answer to a question about debt.

**What changed.** The interest route hears cost/costing beside a card; fifteen semantic evals pin it in both languages across all three households.

**Verified.** Backend 341 passed, E2E 108 passed. Deployed.

## Batch 71 — The weekly digest renders now, waiting only on the provider key

**Why.** The pricing page promises Plus members a daily or weekly email summary, and the promise has been undeliverable: no provider key exists. What can be built without one is everything except the send button.

**What changed.** digest.py renders a member's week — the safe-to-spend figure, money in and out, the coming week's bills — as subject, plaintext and html, bilingual. It is pure and deterministic: nothing written by a model, and tests pin that every number traces to the overview and every merchant row is a real upcoming bill. When the email key lands, the remainder is a transport, not a feature.

**Verified.** Backend 326 passed (three new digest tests). Deployed.

## Batch 70 — The signup pitch speaks the user's language, and promises what the button promised

**Why.** Found by walking the conversion seam a real user walks: landing → demo → reveal → 连接我的银行. Two mismatches. Every signUp(reason) call carried English-only copy — a Chinese user tapping the Chinese button met an English pitch. And the reveal's second act — "link my bank and see my own number" — opened a dialog pitching "remembering what you correct", a feature the button never mentioned. A promise and its payoff must be the same sentence.

**What changed.** The signup dialog now takes a bilingual reason pair and picks at render time; the reveal's pitch is aligned word for word with its button (zh: 连接你的银行，同一个数字就是你的了——账单、税和安全垫都已留好，之后自动同步).

**Verified.** Real-path e2e: landing in Chinese → demo → link-my-bank → Chinese pitch visible, zero English leak. E2E 108 passed. Deployed.

## Batch 69 — Ask's widget cards speak Chinese; 'how am I doing' in Chinese routes deterministically

**Why.** Two leaks in the Chinese experience, found by walking the product as the owner would — in Chinese, on a phone. The widget cards Ask answers with (the meter of months covered, the kept-each-month trend, the income split) carried server-built English titles, row labels and notes into a Chinese conversation. And the most natural way to ask "how am I doing" in Chinese — 我这个月财务怎么样 — fell through the rules to the language model, which sometimes answered brilliantly and sometimes declined with a generic fallback: the same question, two different products, depending on the model's mood.

**What changed.** widget-zh.ts translates every fixed widget template string at render time — titles, row labels, notes, meter legends — with dynamic nouns (merchant names, categories) passing through. 财务 now routes to the health report in the deterministic rules, pinned by tests for the three most natural phrasings.

**Verified.** Production in Chinese on a phone: the question "我这个月财务怎么样" now produces the full judgment answer ("这个月很漂亮。……不过拉长看月均支出比月均收入多……所以这个月的盈余更像是收入到账时间凑巧") with all-Chinese cards. Backend 323 passed, E2E 108 passed. Deployed.

## Batch 68 — The landing page stops paying 350KB for a classnames helper

**Why.** recharts depends on clsx; rollup vendored the tiny utility inside the big charts chunk, and since the entry needs clsx for class-variance-authority, every visitor — including the landing page that draws no chart — statically preloaded 352KB (105KB gzipped) of charting code just to join class names.

**What changed.** clsx and cva now form their own 1KB chunk; charts load lazily with the screens that use them.

**Verified.** First paint on production: 2,184ms → 1,673ms; charts no longer in the initial preload. E2E 108 passed. Deployed.

## Batch 67 — The demo's motion is pausable

**Why.** The AskDemo runs forever — exactly the auto-playing animation WCAG 2.2.2 says must be pausable. Vestibular-sensitive users had no way to stop being read a story they didn't ask for.

**What changed.** A pause control beside the example dots; reduced-motion users start paused on a finished answer.

**Verified.** E2E 108 passed. Deployed to production.

## Batch 66 — The share card stops dressing a negative month in green

**Why.** The shareable money snapshot rendered its hero figure in accent green no matter what — including "−8%", where green reads as applause for a month in the red. The growth surface was undermining the honesty the rest of the product trades on.

**What changed.** Accent means what it means: positive numbers wear it, negative ones read in plain ink. Live preview and rendered PNG agree.

**Verified.** E2E 108 passed. Deployed to production.

## Batch 64 — Dark-mode merchant logos

**What changed.** Hue-mapped fallback logos (the pastel disc for a merchant with no brand asset) no longer glow white in dark mode: same hue, deepened ground, lightened letter.

## Batch 65 — A daily pace only when a window is long enough for one

**Why.** "About C$2,235 a day" was arithmetically true for Priya — C$6,705 over three days until salary — and read as absurd: the exact kind of number that makes a money product feel tone-deaf.

**What changed.** The per-day figure shows only when the window runs five days or more; over a shorter window the total is the honest frame. Arithmetic unchanged — only the telling. Regression test pins both branches.

**Verified.** E2E 108 passed, backend 323 passed. Deployed to production.

## Batch 62 — Craft sweep: greeting, subnav edges

**Why.** The screenshot sweep found small accidental-looking moments: the Chinese greeting leaked the persona's whole title (comma-split only handled half-width), and the scrolling section tabs cut their last label with no signal more exists.

**What changed.** The greeting splits on both commas; the subnav gets fade edges so the truncation reads as intentional.

## Batch 63 — The landing demo shows memory changing an answer

**Why.** The landing copy promises "it remembers only what you ask it to" — but the demo never showed the payoff. The remember turn taught the saving ritual; nothing showed the memory at work.

**What changed.** The afford and health examples now ride on the fictional household's own memory: one honest fiction across turns. Turn three is the user asking it to remember the baby; the iPhone answer carries the note, number unchanged, the call honestly theirs. The remember turn itself starts from nothing remembered — it is the moment that creates the memory the others show. The pinning test caught exactly that inconsistency.

**Verified.** Backend 323 passed, E2E 108 passed. Deployed to production.

## Batch 61 — The hero's theatre no longer spoils its own ending

**Why.** The landing hero counted down while its ledger already printed every final amount — including the ending, $1,132.16, under a headline still reading $8,000-something. The product whose promise is "the number is worked out in front of you" was spoiling its own proof.

**What changed.** Nothing states the ending before it lands: each deduction's amount blurs in with its stage, the total reveals last, the per-day line waits, and the performance starts when the card scrolls into view instead of firing unseen above the fold.

**Verified.** E2E 108 passed, impeccable scan clean. Deployed to production.

## Batch 60 — The reveal's figure tells the same story as its rows

**Why.** The ledger is the product's signature, but the reveal played it half-heartedly: rows stepped in while the figure counted up from zero — two unrelated animations sharing the moment that should be the product's best.

**What changed.** The figure now starts at the cash and steps down as each set-aside lands, settling exactly on the safe number. Same grammar as the landing hero; one language for the signature moment. Reduced motion and the tax answer's recomputation behave honestly.

**Verified.** E2E 108 passed, backend 323 passed. Deployed to production.

## Batch 59 — Memory speaks on the decisions it bears on

**Why.** The rules answers never mentioned what you'd asked Plainsight to remember — "it remembers you" only existed where the LLM happened to use it. The feature's promise was invisible in the deterministic path, which is the path the demo shows.

**What changed.** The intents life context genuinely bears on — afford and the health check — now surface the remembered facts beside the calculation, framed honestly: yours to weigh, the number unchanged. Lookups never carry it. The demo's missing moment now exists: remember the baby, ask about the iPhone, and the answer knows your life without pretending the machine did the deciding.

**Verified.** Backend 323 passed (91 semantic rows; a regression test pins: note surfaces on decisions, never on lookups, never moves the number), E2E 108 passed, impeccable scan clean. Deployed to production.

## Batch 58 — Memory data management in Settings

**Why.** Memory's honesty loop had one open end: facts could be added, confirmed, edited and deleted in Ask, but there was no single place to audit everything Plainsight keeps. A memory you cannot audit is a memory you cannot fully trust.

**What changed.** Settings now carries the row: every fact visible, editable, deletable, with the honest note of what memory is for (fits Ask to you; never input to any figure). The empty state tells everyone how memory begins; visitors additionally see that theirs stays on this device until sign-up.

**What writing the test caught.** The first cut's empty state lied to visitors — it implied memory only existed after sign-up. The regression test failed, the copy was corrected, the honest universal empty state shipped. The test is permanent.

**Verified.** Backend 322 passed, E2E 105 passed. Deployed to production.

## Batch 57 — Swiped-away attention items sync across a member's devices

**Why.** Dismissing a Needs-you item was device-local: a member triaged the same warning on phone and then again on laptop, and the dismissal disagreed with the weekly email's memory. Small friction, compounding distrust.

**What changed.** Members' dismissal keys now persist in prefs (`dismissed_attention`, capped at 200, newest kept). Anything swiped before signing in rides along once, so the upgrade path loses nothing. Visitors stay device-local — the honest truth for them, since their money is device-local too.

**Verified.** Backend 322 passed including the prefs roundtrip test, E2E 103 passed. Deployed to production.

## Batch 56 — Ask semantic evals: cash, net worth, and the anti-invention probe

**Why.** Afford, bills and income were pinned; cash and net worth weren't. And nothing pinned the product's core promise itself: no invented figures, ever.

**Added.** Cash questions must quote spendable cash; net-worth questions must quote assets minus liabilities. Then the meta-guard: an invention probe. Every money figure in any rules answer must trace to the overview — raw rows, safe-to-spend parts, bills and window totals, cash-flow months and averages, net worth and its movement, profile arithmetic, or period-windowed merchant/category sums. A figure that traces to nothing fails the build.

**What pinning it taught.** No invention found — every number the rules produce traces honestly — and three of the probe's own assumptions were corrected about which derivations are honest (flow averages, net-worth change, period-windowed group sums). Exactly what a guard test should teach its author.

**Verified.** Backend 321 passed (90 semantic rows), E2E 103 passed. Deployed to production.

## Batch 55 — Signup invitations name the value of the exact blocked action

**Why.** A visitor tapping "It's income" or "Rename or re-file" in a transaction sheet got the same boilerplate signup reason whatever they were doing. A conversion ask that knows why you're there reads truer and converts better.

**What changed.** The invitation now names the exact blocked action: correcting income makes the safe number and the tax set-aside follow your word; renaming sticks on every device. Both languages.

**Verified.** E2E 103 passed. Deployed to production.

## Batch 54 — What-if sandbox: stop double-charging the self-employed their own taxes

**Why.** The sandbox is the Plus promise — and its baseline was dishonest arithmetic for exactly the households who need it most.

**The bug.** A self-employed member's income entered the 24-month projection gross, while their quarterly tax installments also sat inside the spending baseline: the same tax charged twice, once per month, for two years. On Maya's real numbers the "current path" was understated ~$25k/yr in and overstated $1,366/mo out — the sandbox told freelancers the wrong story in the expensive direction, either panic that isn't real or room that isn't there.

**The fix.** Income enters net of the member's own tax rate — the same money the safe-to-spend number sets aside first, one rule everywhere — and spending excludes the tax installments the profile already tracked (new `tax_paid_cents` surfaced through the review profile). Salaried households untouched: their tax is withheld at source and never enters either side.

**Verified.** sandbox.spec.ts pins the math's shape end to end, including that Maya's 3-month sabbatical honestly hurts (cash goes visibly negative). Backend 303 passed, E2E 103 passed. Deployed to production.

## Batch 53 — Ask semantic evals beyond afford; three real routing defects caught

**Why.** The semantic suite only covered afford-style questions. Bills and income questions — half of what people actually ask — had no semantic coverage at all.

**Added.** Bills answers: every figure must be a real upcoming bill's amount or a window total, and the safe-to-spend number is off-topic there. Income answers: the headline must be an income figure, never cash, never the safe number. Both languages, all three households.

**The three real routing defects the new rows caught on their first run.**

1. "How much came in last month?" → help. People ask about income in the words money *arrives* in — "came in", "brought in", "deposits" — not in the word "income". Those words are now in the pattern.
2. "What do I owe before payday?" → net worth. "Owe" belongs to bills when it's about what's due.
3. "我下个月要付什么？" → help. The Chinese owing pattern never made it into the bills rule.

**One eval-design lesson pinned in the test itself:** the bills total may honestly use any of several windows (14/30 days, month-end), so the eval accepts every honest window instead of the one the author happened to assume.

**Verified.** Backend 303 passed (72 semantic rows), E2E 101 passed. Deployed to production.

## Batch 52 — The demo's reveal moment carries its honest conversion step

**Why.** The reveal dialog is the product's entire pitch in one screen: "Through Dec 27, you can safely spend $30,364 — here's the arithmetic." Demo visitors felt the conviction and then got a disclaimer and nowhere to put it. The spec says upgrade asks live at the moment of value; nothing is a more valuable moment than this one.

**What changed.** The same dialog now offers "Link my bank and see my own number" as the honest second step — opening the passkey signup with the reason spelled out (banks stay linked, corrections remembered). It never appears for members: the prop is undefined when signed in, so the already-converted are never asked to convert. "See today" stays primary; conversion is the second step, not a hijack.

**Verified.** conversion.spec.ts pins both behaviors. E2E 101 passed, backend 285 passed. Phone screenshot checked: numeral, arithmetic rows, question and both actions sit clean. Deployed to production.

## Batch 51 — Passkey e2e infrastructure, and two honesty fixes it immediately caught

**Why.** The auth loop — the single most important flow in the product — had zero end-to-end coverage. Everything else tonight was tested to the inch; signing up was assumed.

**Infrastructure.** `passkey.spec.ts` drives the real registration and sign-in ceremonies through a CDP virtual authenticator against the real backend. What it deliberately cannot do is bank linking (the sandbox Plaid API is unreachable from tests); member data flows are covered at the network edge in confirmall.spec.ts and in pytest.

**The two real defects it caught on its first run.**

1. **Signing up from inside the demo silently did nothing visible.** By design the demo stays the show — but silence reads as failure. A notice now says the account is ready and what the next real step is (link your own bank).
2. **Settings lied to signed-in members browsing the demo.** The account card read the member only from the overview; a demo overview carries none, so a signed-in member was told "you're browsing without an account" and offered a second signup. The card now falls back to the session member for identity; rich rows (limits, usage) still come only from the account overview, so nothing is ever faked.

**Also:** the income confirm-all banner now mirrors the attention item exactly (60 days, account currency) — older deposits stay correctable one sheet at a time without inflating the count.

**Verified.** E2E 99 passed, backend 285 passed. Deployed to production.

## Batch 50 — Bulk income confirmation; upgrade paths at the moments they matter

**Why.** Two leftover pains: a new member's first day means a pile of unreviewed deposits with only one-at-a-time sheets to clear them, and every upgrade moment in the app ended in words instead of an action.

**What changed.**

1. **Money → Transactions → Income** now carries a banner for exactly the same unreviewed-deposit set the "Confirm N deposits" attention item counts: one tap on "They're all income" confirms each deposit individually server-side; the banner clears when everything is answered. It never appears for demos or visitors — correcting is a member power, and the `corrections` flag decides, consistent with the transaction sheet.
2. **The two-bank plan wall** no longer dead-ends: the error banner carries the upgrade action itself — "$79.99/yr", the price the landing page promises, straight to checkout.
3. **The low-answers notice** in Ask (≤3 left this month) links to checkout for members.

**Infrastructure.** `confirmall.spec.ts` fakes the member session at the network edge over real Maya-shaped data — member-only UI contracts now tested end to end for the first time (backend member roundtrips were already covered in pytest). Debugging it surfaced one sharp lesson, recorded for future member-flow tests: the demo overview carries `source.kind: "demo"`, and a fake member overview must restage that or the app obediently renders the demo shell.

**Verified.** E2E 96 passed, backend 285 passed. Deployed to production.

## Batch 49 — Ask semantic evals for memory, plus one real compound-sentence fix

**Why.** The eval suite (`evals.py` + `test_ask_semantics.py`) pins not just "every number came from a tool" but "the answer is what the question actually needs". Memory shipped in batch 43 with unit coverage but zero semantic coverage — nothing pinned what the planner may *do* with what you told it.

**Added.** Six semantic rows: memory enters the system prompt exactly once, carrying both guardrails (never input to math; don't mention what doesn't matter); the block is absent when nothing is remembered; a corrected deposit shrinks the tax base end-to-end; asking about rent is never mistaken for a remember; compound sentences store only the fact clause; the agent's mid-conversation remember produces a proposal, never a silent save.

**The one real defect the evals caught.** "Remember that I'm moving to Austin in June — and how much can I spend?" stored the *entire tail* as the fact, money question included. Facts now stop at the clause boundary. And a design decision got pinned in the process: the remember interception answers only the proposal — the money half gets its own honest turn rather than a half-answer riding a memory confirmation.

**Verified.** Backend 285 passed (54 semantic rows). Deployed to production.

## Batch 48 — Design audit of everything this night touched: three real phone defects fixed

**Why.** Six batches of UI shipped in one night (memory, income corrections, what-if, landing compression, demo turns). The overnight workflow requires an impeccable scan plus three-size screenshots for UI changes; this batch is that audit, run as its own pass over everything at once.

**Found and fixed.** The mechanical impeccable detector found zero defects in the six changed files — and the phone-width screenshot review found three real ones anyway, which is exactly why both passes exist:

1. **Memory panel overflowed the viewport on phones.** It was anchored inside the Ask card at fixed offsets; on a 390px phone the right edge of the panel extended past the screen. Now a centered sheet under 640px, anchored popover above.
2. **The Ask header subtitle wrapped and clipped under 400px.** The sentence now hides on very narrow phones — but the Private trust pill stays visible at every width, because hiding a trust signal is never the right fix for crowding (the first version of this fix did exactly that wrong, and the ia.spec test suite caught it).
3. **Answer headlines crowded the card edge on phones** for long serif titles; 28px under 640px.

**Clean surfaces (verified by screenshot, no changes needed):** the income-correction sheet on desktop and phone, the What-if view on phone, the Chinese landing hero and pricing, the memory demo turn on the landing page.

**Verified.** impeccable detect: zero findings on the six changed files. E2E 93 passed including the Private-pill regression. Backend 279 passed. Deployed to production.

## Batch 47 — Memory on the landing page: the demo plays it, the copy promises it honestly

**Why.** The most emotional feature in the product — Plainsight remembers what you tell it — shipped in batch 43 with zero marketing surface. A first-time visitor could never discover the product's best reason to come back.

**Changed.**

- The landing Ask demo rotation is now afford, afford, **remember**: "Remember that I'm expecting a baby in March" plays as the third turn, answered with the real deterministic engine output — headline "I'll remember — once you confirm", the confirmation-first honesty intact. This turn is safe in the examples API because the answer is deterministic; there are no numbers to drift. (Test contract updated accordingly.)
- Remember answers now carry a headline in both languages instead of blank space — a product fix the in-app answer benefits from too.
- The Ask section copy gains a third paragraph, emerald-tinted: "Tell it what no transaction shows — a baby on the way, a move, a new job — and it remembers only what you ask it to, always visible and editable." The promise and its limit in one sentence, which is exactly how the feature behaves.

**Verified.** Backend 279 passed (examples contract now requires the confirmation wording); E2E 93 passed (rotation count and live-example tests updated); production API verified returning 4 examples with the memory turn third; phone screenshots reviewed — the memory turn plays exactly as designed.

**Left undone.** The demo rotation shows memory being *saved*, not memory *changing an answer* — that second beat needs an LLM answer and can't be deterministic, so it stays out of the examples API by design. If we want it, it belongs in a scripted marketing video, not the live demo.

## Batch 46 — Mobile landing compression, and pricing that says what Plus is now

**Why.** The phone landing ran 6,248px tall with pricing alone at 1,052px, and worse: the Plus feature list predated the features that make Plus worth paying for — no what-if scenarios, alert copy in two bullets where one honest line does. Meanwhile memory ("Plainsight remembers you") shipped in batch 43 with zero marketing surface; the what-if sandbox shipped in batch 45 the same way.

**Changed.**

- Plus lists (EN+ZH) now include "What-if scenarios over 24 months" / 「假如…」24 个月情景模拟, and the two alert bullets merged into one.
- Mobile compression everywhere: hero headline 50→44px, body copy →17px, section padding tightened, pricing cards denser. Desktop untouched (everything behind sm: breakpoints).
- Measured on a 390×844 phone viewport: page 6,236→5,909px; pricing 1,052→936; trust 838→790; hero 1,138→1,084 — and the product card still peeks above the fold as the scroll invitation.

**Verified.** E2E 93 passed (landing suites included). Screenshots reviewed before/after at phone width. Deployed to production.

**Left undone.** The hero is still 1,084px on a phone — the demo-links row and meta badges wrap to three lines. Compressing further starts costing trust signals; the next real win is a shorter mobile hero *design* (collapsing meta into one line), which is a design decision, not a mechanical one. Memory still has no marketing surface anywhere: it is the product's most emotional feature and the landing never mentions it — worth a dedicated section or a fold into the Ask demo copy.

## Batch 45 — What if…: the life-decision sandbox is now a first-class Plan view, Plus-gated

**Why.** The spec says the 24-month life-decision sandbox is a low-frequency feature that belongs under Plan → "假如…", and it's explicitly on the Plus feature list. In the app it was neither: buried as a tab inside the Planner page (three levels deep) and completely unpaywalled — the one feature on the paid list anyone could use in full for free.

**Changed.**

- Plan gains a fifth view, **What if…** (假如…), with its own route, subnav entry and page header. The framing is honest in one breath: "a life decision stretched over 24 months — built on your real income and spending, not guesses." The Planner loses its internal tabs and is purely the Debt & idle cash view, matching the IA.
- **Plus gating.** Free members see the sandbox exactly as it would render with their own numbers behind a blur — the honest teaser, since a blurred abstraction sells nothing — with the upgrade card on top: what it is, the price, cancel-in-app and free-export honesty. Demo households and visitors get the full sandbox: a what-if you can actually touch is the best argument for the account.
- Regression test now covers one honest behavior worth keeping explicit: Maya's cash really does cover a 3-month sabbatical, so no runway alarm fires — the warning appears only when it truly bites.

**Verified.** E2E 93 passed (sandbox suite updated for the IA move plus new What-if view tests); typecheck and build green. Screenshots reviewed at desktop and phone widths. Deployed to production.

**Left undone.** The upgrade door links straight to `/api/billing/checkout`, which still needs the owner's Dodo Payments keys (already on the pending-approval list) — until then the checkout endpoint errors honestly but converts nothing. The sandbox itself is client-side math (no server validation); acceptable since it never touches the core number, but a per-user saved-scenario feature would need a backend model if it ever ships.

## Batch 44 — Income confirmation: the member's word wins over the bank's filing

**Why.** Banks file money-in as they see fit, and the product's core numbers rest on what counts as income: monthly income, the self-employment tax set-aside, the deposit rhythm that predicts the next paycheck, the safe-to-spend number itself. Three failures compounded: (1) there was no correction path at all — a misfiled deposit distorted everything downstream forever; (2) money back (refunds, rebates, tax refunds) filed as INCOME counted as income earned; (3) dividends, interest, pensions and unemployment filed under INCOME fed the quarterly-estimated-tax base even though they are never self-employment income.

**Fixed.**

- `money.is_income()` is now the single definition of "money earned", used by every computation that cares: cash-flow months, the tax base, income-steadiness analysis, deposit patterns, monthly review, alerts, advisor profiles. Money back is excluded by wording (EN+ZH) however the bank filed it; non-self-employment INCOME subcategories never fund the tax set-aside.
- Members answer "is this income you earned?" on any money-in transaction sheet: both answers and the reset persist in prefs (`edit.income`), and the member's word wins over the bank everywhere. The sheet explains exactly what the current answer counts toward — income figures, tax set-aside, deposit rhythms — so a correction is an informed decision, not a mystery toggle. Visitors hit the existing sign-up path, same as other corrections.
- Unreviewed money-in (last 60 days, ≥ $20) becomes a "Needs you" item — members only, since visitors can't act on it — deep-linking into Activity filtered to income. Confirming or correcting every deposit clears it. Positive rows now carry `income`/`income_override` flags so the app always shows the honest state.

**Verified.** Backend 279 passed (+7: unit semantics both directions, needs-you gating for visitors vs members, full member roundtrip including the attention item clearing after review). E2E 92 passed (+2 EN/ZH sheet flows). Live production spot-check on the demo household: Stripe payout counts as income, Venmo reimbursement and card-payment credits don't.

**Left undone.** The needs-you item fires for any unreviewed deposit ≥ $20 within 60 days — for a brand-new member that can be a dozen items' worth of triage on day one (the item aggregates them, but the triage itself is real work). A "looks right, confirm all" bulk action is the natural follow-up. Visitors still can't correct money-in at all — acceptable, since corrections are the membership's moat, but the signup prompt copy should say exactly that.

## Batch 43 — Ask memory: Plainsight remembers what you tell it, visible and editable

**Why.** The product's promise is a planner who knows your life — a baby on the way, a move, a new job — and no transaction ever shows those things. The landing page already sold that promise; the app didn't keep it. It is also the single clearest Plus-worth-paying-for surface: a money app that remembers is a different product from one that calculates.

**What it is, honestly.** Memory is only ever what the person explicitly asks to be remembered — nothing is inferred, nothing is stored silently. Every fact is visible in one list ("Things I remember" behind a brain icon on Ask), editable and deletable. Facts travel with every question as judgement context for the planner, fenced off from the math: every number still comes from deterministic tools, and in private mode the fact text is aliased exactly like merchant names before it reaches the model.

**Changed.**

- `memory.py` (backend): fact validation (one short line, 4–140 chars, dedupe, cap 50), EN/ZH "remember that…" parsing, and a soft refusal for secret-looking text (passwords, ID numbers) — those are never stored anywhere near a model.
- `ask.answer` intercepts remember-messages before any calculation: the reply is a proposal ("confirm and I'll remember it"), never a money lookup, and names duplicates instead of double-saving.
- The tool-calling agent has a `remember` tool for natural phrasings; its output is also a proposal, not a silent save. Memory lines are injected into the system prompt with the guardrail: context for judgement, never facts to invent numbers from.
- API plumbing: `/api/ask` takes `memory` (visitors keep theirs on the device, per the no-accounts privacy posture); members' memory persists in prefs through `/api/me/prefs` (`memory_add` / `memory_remove`) and migrates from the device on sign-up, like goals do.
- Frontend: a confirm chip under the answer when Plainsight offers to remember (mirroring the goal card); the brain-icon panel lists everything remembered with add/edit/delete and the honest disclaimer — "Memories guide the judgement, never the math".

**Verified end to end.** Backend 270 passed (+13: parsing, validation, dedupe, secret refusal, member roundtrip, prompt-content tests with a stubbed model including private-mode aliasing). E2E 90 passed (+4 memory flows EN+ZH, including a request-interception test proving facts ride along on later questions). Then live on production: "remember that I am expecting a baby in March" proposed correctly, and a follow-up "Can I afford a $1,500 nursery furniture set?" came back `router: llm, checked: true` with the memory visibly driving the judgement — "With a baby due in March and irregular income, I'd buy it, but keep it to one set…" — while every number traced to the tools.

**Left undone.** Memory is not yet surfaced in Settings/Privacy as a data-management entry (it lives on Ask only). The LLM could in principle reference memory even when irrelevant; prompt says not to, but there is no automated eval for it — semantic evals exist (`evals.py`) and a memory-relevance eval belongs there next.

## Batch 42 — A first bank link can no longer be told to spend the rent (thin-data P0)

**Why.** A real first bank link brings 30–90 days of history. In that state the core number was silently wrong in three compounding ways, verified on truncated households (Maya at 30 days read "$43,728 safe to spend" — essentially her entire cash balance):

1. **Bills vanished.** `recurring()` needs two or three sightings of a charge, so in a 30-day window rent, insurance, tuition and loan payments were all invisible: bills due came to $0. The provisional label said "bills may be missing" while the giant number spent them anyway.
2. **The cushion collapsed.** `profile()` averages full calendar months, so the partial first month counted as a whole month and rent fell outside every average: Maya's month of essentials computed as $121.
3. **Income steadiness was unknowable but treated as steady.** Whole-month variability needs three full months, so a first link got the steady-income one-month cushion by default.

On top of that, "Needs you" cheerfully suggested moving thousands out of checking into high-yield savings — money that included the rent Plainsight couldn't see yet.

**Fixed.**

- **Assumed monthly bills** (`money.assumed_monthly_bills`). Fixed essential charges — rent, insurance, tuition, non-card loan payments — seen once in a thin history are projected forward monthly and counted in the number exactly like confirmed bills, but marked `assumed` end to end. They never appear as confirmed ledger entries, dedupe against real recurring items (no double counting), honor the user's hidden-bills setting, and stop appearing the moment the charge repeats and the real detector takes over. Overestimation is deliberately impossible for variable costs (utilities, groceries): they are never assumed, because padding the number teaches people not to trust it.
- **Essentials floor.** The cushion's month-of-essentials is now never less than observed essential spending projected to a full month (shrunk 15%, since not every week holds an insurance payment). Maya's 30-day essentials went from $121 to $2,850.
- **Unknown income steadiness keeps 1.5 months of cushion** — the middle tier between steady (1) and irregular (2) — unless a steady paycheck rhythm is detected (Diego's café job) or a 30+-day income-free gap inside the history proves irregularity early (Maya). Diego keeps the right light cushion; Maya's thickens fast.
- **Idle-cash advice is suppressed while the number is provisional.** "Move $25k to high-yield savings" before the rent is even visible was the single most dangerous sentence in the product for a first-link user.
- **Honest presentation everywhere.** Estimated ribbon entries render italic with `*` and a plain-language footnote in English and Chinese; the safe-to-spend breakdown says how much of the bills figure is estimated; the provisional line now says plainly "counted as monthly until they repeat twice, so this errs on the careful side"; the flat-line ribbon no longer shows a meaningless "Lowest" label, and an empty ribbon explains itself instead of drawing a straight line.
- **`PLAINSIGHT_DEMO_HISTORY_DAYS`** truncates demo households server-side (synthetic data only), so thin-data states are exercisable end to end — the Playwright config runs a second backend on 8766 at 35 days.

Before/after, Maya with 30 days of history: "$43,728 safe, bills $0, cushion $121, move your idle cash" → "$37,585 safe, bills $1,988 (rent + insurance, marked as estimates), cushion $4,276, no move-money advice".

**Verification.** Backend 259 passed (+10: thin-data contract, assumed-bill dates and dedupe, essentials floor, cushion tiers, hidden-bill interaction, idle-cash suppression). End-to-end 86/86 passed (+5 thin-data UI tests: EN/ZH estimate copy, ribbon asterisks, breakdown explanation, idle-cash absence). Before/after screenshots in `docs/screenshots/overnight/thin-data/` (before shots are the `thin30` captures, after shots `thin30-after`).

## Batch 41 — Ask overhaul from owner feedback (bugs, honesty, texture)

**Why.** The owner walked through Ask and found a chain of real problems: a goal re-ask bug, fake thinking steps, mobile sheet breakage, and typography without texture.

**Fixed.**

- **Goal re-ask bug (root-caused).** `sourceBody` embeds the goals array in askBody, and Ask's remount key included `JSON.stringify(askBody).length` — clicking Track changed the goals array, the key changed, Ask remounted (wiping the whole conversation) and the mount-time prefill effect re-asked the same question. Two-part fix: the key is now stable source identity only (a data refresh never wipes a conversation), and prefill is cleared when consumed so no future remount can ever re-fire it.
- **iOS auto-zoom.** The Ask input was 15px; iOS zooms any focused input under 16px. Now 16px.
- **Mobile sheet rebuilt.** Was double-scroll (sheet scrolled AND the thread inside it scrolled), which read as broken layering. Now the sheet is a fixed flex column: drag handle + always-visible close button, thread is the only scroll region, composer pinned to the bottom.
- **Chinese example gone from the English rotation** — the typewriter no longer types `这个月外出吃饭花了多少？` at English users.
- **Thinking steps are now honest and specific** — they name what the engine actually does for this kind of question (subscriptions: separating subscriptions from bills, checking for price rises; cancel: adding up what cancelling saves; payday: working out when the next one lands…), instead of the same four generic lines every time.
- **Goal proposal is a real card** — target icon, serif amount, prominent Track action, confirmation state — replacing the small text button at the bottom of the answer.
- **Typography texture.** Answer body is now serif (17px, generous leading) — the planner's voice reads like a letter, not a form label. Chinese display type gets real serif fallbacks (Songti SC / Noto Serif SC) instead of unpredictable system defaults, so Chinese headlines share the Instrument Serif texture.
- **Anti-template agent instruction** — never open two answers the same way, no stock openings, start with the fact or the call itself.

**Verification.** Backend 148 passed, end-to-end 29/29. Evidence: `docs/screenshots/overnight/ask-overhaul/`.

## Batch 40 — The hero number only ever climbs (owner feedback)

**Why.** The owner watched the landing hero and hated two things: the big number tracked the partial sums of the rows as they landed, so it climbed to a peak ($108k) and then *fell* when the loan row arrived — reading as loss at the exact moment the product should feel like a win — and the sequence ended on negative debt rows, closing the whole hero on a downbeat.

**Changed.**

- The headline now rolls monotonically from zero straight to the final net worth over 1.8s the moment the first row lands. Rows are evidence beneath; the number no longer re-adds them in arrival order. Frame sampling confirms zero dips: $0 → $7k → $42k → … → $93,865 and hold.
- Rows sort ascending by balance: debts land first — acknowledged honestly, never the finale — and the sequence ends on the strongest asset (Total Checking +$49,571), so the hero closes on a high note.

**Verification.** End-to-end 29/29 passed; animation sampled frame-by-frame for monotonicity; final state captured at `color-restore/hero-final.png`.

## Batch 39 — The rainbow comes back (owner feedback)

**Why.** The owner reviewed the product and hated the monochrome green: the Ask orb had become a dark navy-green ball and the landing silk an all-green wave. Both were rainbow before `391cebf` ("Commit to one visual language") — an overcorrection that read "no AI slop" as "no colour". The owner's call: the multicolour was better. They are right — Stripe's own hero wave is multicolour; monochrome green was the generic choice, not the safe one.

**Changed.**

- Silk ribbon palette restored: emerald → cyan → indigo → violet → pink → amber.
- Ask orb restored to the rainbow conic ring, keeping the refined specular highlight and depth shadow from the monochrome iteration; the core stays light-blurred in light mode and deepens to translucent navy in dark mode so it never glares.
- The Ask input glow, the thinking glow and the aurora all return to rainbow.

**Verification.** End-to-end 29/29 passed. Evidence: `docs/screenshots/overnight/color-restore/` — multicolour silk on the landing, rainbow orb close-ups.

## Batch 38 — The hero never swaps numbers mid-count-up

**Why.** The batch 37 audit found one real first-impression flaw: the landing hero starts its account-by-account count-up as soon as it scrolls into view. On a slow connection the animation could begin with the static fallback rows and then visibly swap amounts when the live snapshot arrived mid-sequence — numbers changing for no explained reason is exactly the kind of moment that erodes trust in a money product.

**Changed.** The sequence now waits for the live snapshot before the first row lands, so the count-up always plays with real numbers. If the API is slow, a 900ms ceiling starts the animation with the fallback rather than leaving the card empty — the fallback matches a recent snapshot, so even the worst case is close and internally consistent.

**Verification.** End-to-end 29/29 passed; hero captured playing to the correct final net worth (`first-five/hero-after-fix.png`).

## Batch 37 — First-five-minutes audit: the flow holds up (verification, no code changes)

**Why.** Work-plan item 1 — landing → demo → reveal → Overview — was the one core surface never systematically audited. Captured the real click-through at desktop and phone sizes (`docs/screenshots/overnight/first-five/`).

**What the audit found.**

- The persona reveal is genuinely strong: net worth counts up with an odometer, evidence rows stagger in one at a time (accounts → transactions → monthly recurring → due in 30 days → safe to spend), and the honest footer — "Synthetic data for a fictional household. Calculations are real; the person is not." — is exactly the trust tone the bar asks for.
- The Overview entry lands fully formed: dateline, attention item with real math ("Netflix went up… about $30 more a year" — $2.50 × 12 checks out), net worth with 3-month change, the four-stat grid, chart with range picker, and "Demo household · synthetic data" disclosure in the sidebar.
- Direct links to `/?demo=maya` skip the reveal ceremony and go straight to the dashboard — correct for returning visitors; the reveal is a first-click moment.
- Error handling exists: with the API blocked, the landing shows a designed toast ("Could not reach Plainsight. Check your connection and try again.") rather than a broken page.
- Numbers are consistent live: the landing hero, the snapshot endpoint, the reveal and the Overview all derive from the same `as_of`. Production vs local differ only because the demo is relative to the server's date (UTC vs local) — internally consistent on each. The static hero fallback matches a recent snapshot and only shows if the API is slow or down.

**Left undone (small, noted for later).** The hero animation can start with fallback rows and swap to live mid-count-up on a slow connection — usually won in practice; a future batch could gate the animation on the snapshot. The truncated sidebar institution names ("American Expre…") could use the available width better.

**Verification.** No code changed; backend 148 passed, e2e 29/29 (unchanged). Evidence screenshots committed.

## Batch 36 — Chinese category words reach the matcher

**Why.** The category matcher knew Chinese words for food, shopping and travel, but not for the rest — so `我的房租是多少？` fell all the way into the generic help answer. Rent is the biggest expense in most households; a Chinese-first product cannot whiff it.

**Changed.**

- Chinese category words added across the board: `房租/租金/水电/电费/网费` → rent & utilities; `买菜/杂货/超市` → groceries; `交通/打车/油费/停车/通勤` → transportation; `娱乐/电影/游戏` → entertainment; `医疗/看病/买药/医保` → medical; `家居/家具` → home improvement.
- `我这个月交通花了多少？` now answers `…你在交通上花了 $152.27，共 6 笔交易。` instead of a shrug.

**Verification.** Backend 148 passed (+3). End-to-end unaffected (backend-only).

## Batch 35 — Biggest purchases are transactions, unknown merchants are honest

**Why.** Two answer-quality gaps from a natural-question sweep:

- "What are my biggest purchases?" answered with spending *categories* — but a purchase is a transaction, not a category. The user wants to see the actual big charges.
- "What did I spend at Target?" silently answered with spending on *everything* when Target appears nowhere in the user's transactions — a quietly misleading non-answer.

**Changed.**

- Biggest/largest purchase/expense/transaction questions (plus `大额支出`, `最大笔`) now list the actual biggest transactions: merchant, amount, date — `Your biggest purchases this month: Riverside Properties Rent $1,850 on Nov 1; Providence Health Plan $478.20 on Nov 3…`
- When a question names a merchant (capitalized after `at`/`from`, or Latin name after 在) that matches nothing in the user's transactions, the answer says so honestly and suggests the bank may record it under a different name — instead of pretending the question was about everything.
- `pretty_merchant` polish: store numbers (`#542`) stripped, apostrophes fixed (`Trader Joe'S` → `Trader Joe's`).

**Verification.** Backend 145 passed (+4). End-to-end 29/29 passed.

## Batch 34 — "Am I spending more than usual?" compares the pace

**Why.** Comparison questions used to get a flat total: "am I spending more than usual?" answered "you spent $3,869.69 this month" with no comparison at all — the one piece of information the question actually asks for.

**Changed.**

- Spending questions with comparison phrasing (`than usual`, `than normal`, `compared`, `比平时`, `比平常`, `比以前`) now append a pace comparison: the usual full-month total (averaged from up to six complete months), that total pace-adjusted to today's position in the month, and the verdict — tracking above, below, or about the same, by how much.
- The method note is honest about the approximation: spending is assumed to spread evenly, but real spending bunches (rent lands on the 1st), so the comparison is rough. Better a labelled rough answer than a silent non-answer.
- Two new facts join the answer: "A usual full month" and "Pace-adjusted to today", localized in Chinese.
- Example: `A usual full month totals about $5,783; adjusted for where today falls in the month, that's roughly $4,240.87 by now — you're tracking about $371.18 below usual.`

**Verification.** Backend 141 passed (+3). End-to-end 29/29 passed.

## Batch 33 — The agent knows when pay arrives

**Why.** Same shape as interest and cancel: the deterministic payday answer existed, but the LLM agent had no paydays tool, so production answers were composed from generic tools and the answer's intent label got stolen (`cash`).

**Changed.**

- New `paydays` tool exposing the deterministic forward income calculation to the model, with a description pointing payday/salary-timing questions at it.
- Regression test: the answer stays checked, keeps intent `payday` and uses the tool.

**Verification.** Backend 138 passed (+1).

## Batch 32 — Dark mode reaches the Paycheck page

**Why.** A dark-mode audit of the remaining screens found the Paycheck hero broken: the card uses a hardcoded navy-to-emerald gradient in both themes, but its text used `text-primary-foreground` — a token that flips dark in dark mode, leaving the big paycheck figure and its subtitle nearly invisible. The amber warning banner was also a hardcoded pale-yellow strip that glared against the navy UI.

**Changed.**

- Paycheck hero text is now hardcoded white at the same opacities, correct on the always-dark gradient in both themes: `$1,830` and its schedule line are crisp in dark mode.
- Warning notices (`Notice` warn tone) get designed dark variants: amber tint at low alpha with warm light text instead of a pale strip.
- Same class of fix swept in three more spots: the "Worth a look" insight tints on Home, the price-rise badge on Recurring, and a warning text in goals — all were light-only amber/red/sky.
- Accounts and Recurring dark modes were audited and already pass (screenshots archived).

**Before / after.** `docs/screenshots/overnight/dark-audit/paycheck-dark.png` → `paycheck-dark-fixed.png`.

**Verification.** End-to-end 29/29 passed.

## Batch 31 — The agent can answer cancel questions precisely

**Why.** After Batch 29 the deterministic fallback answered "what if I cancel Netflix?" perfectly, but production answers mostly come through the LLM agent — and the agent had no cancel tool. A live check showed it composing the right sentiment from generic tools while the answer got mislabeled `health` because no tool carries the cancel intent.

**Changed.**

- New `cancel_saving` tool: monthly and yearly saving, next charge date, any price rise and the manage link for one merchant — the deterministic cancel calculation, exposed to the model.
- The answer's primary intent now stays `cancel` end to end, verified by regression: the tool returns the real figures ($215.88 reaches the model) and the answer remains checked.

**Verification.** Backend 137 passed (+1).

## Batch 30 — "When do I get paid?" looks forward

**Why.** Payday timing questions used to route to the backward-looking income answer ("you brought in $0 so far this month"), which is true but does not answer when money next arrives. The forecasting engine already detects steady-rhythm income — the answer just never used it.

**Changed.**

- New deterministic `payday` intent, routed for timing phrasings in English (`when do I get paid`, `when is my next paycheck`, `when does my salary arrive`) and Chinese (`什么时候发工资`, `工资什么时候到账`).
- Steady income gets a forward answer: `Your next pay: $569.93 from DoorDash Dasher on Nov 23 (weekly); $612.44 from Blue Bottle Cafe on Nov 27 (every 2 weeks).` — amount, source, date and cadence per income stream, plus a "Money coming in" timeline card.
- Irregular income (Maya) gets an honest answer instead of a fake date: no steady rhythm means no predictable payday, with the real monthly average and a pointer to the Paycheck page, which exists for exactly this.
- Merchant names in answers are humanized: a new backend `pretty_merchant` strips payment noise (`DOORDASH DASHER PAYOUT` → `DoorDash Dasher`, `BLUE BOTTLE CAFE PAYROLL DIR DEP` → `Blue Bottle Cafe`) — bank memos no longer leak into answer text.
- Cadences localized in Chinese answers (每周 / 每两周); follow-up suggestions added for the intent in both languages.
- The two older routing expectations for these questions were updated from `income` to `payday` — a deliberate behaviour improvement, not a weakened test.
- Eight regression tests covering routing, exact dates/amounts, the irregular-income honest path and Chinese localization.

**Verification.** Backend 136 passed (+8). End-to-end 29/29 passed.

## Batch 29 — "What if I cancel Netflix?" gets a real answer

**Why.** The single most natural subscription question — what happens if I cancel — used to land in a merchant spending search answering "you spent $17.99", which does not answer the question at all.

**Changed.**

- New deterministic `cancel` intent, routed when a cancel phrasing (`cancel`, `退订`, `取消`) meets a recognized merchant. A cancel question without a known merchant still falls to the subscriptions overview, which is the useful answer there.
- The answer computes what cancelling actually saves: monthly cost, yearly cost (12×), the next charge date and whether cancelling before it means the charge never lands. If the price just went up, it says so — the strongest possible moment to act. It ends with the verified manage URL domain (e.g. netflix.com) where that is known.
- Asking about a merchant that exists but is not a recurring charge (e.g. Trader Joe's) gets an honest "no recurring charge matches" answer instead of a fabrication.
- Chinese fully localized: `Netflix 每月 $17.99，一年 $215.88。取消后这些钱全部留在你手里；下次扣款是12月6日，在那之前取消就不会再扣。它刚从 $15.49 涨到 $17.99。`
- Follow-up suggestions for both `cancel` and `interest` intents in English and Chinese (both previously fell through to empty English follow-ups).
- Eight regression tests: routing in both languages, exact saving arithmetic, manage-page pointer, honest unknown case, localization.

**Verification.** Backend 128 passed (+8). End-to-end 29/29 passed.

## Batch 28 — The LLM agent can compute interest too

**Why.** Batch 26 gave the deterministic fallback a real interest answer, but production mostly answers through the LLM agent — and the agent's toolbelt had no interest calculation. A live check confirmed it: "how much interest am I paying?" was answered through the generic health tool instead of the per-account cost math. The guard means the model cannot invent the figure, so without the tool it simply could not answer well.

**Changed.**

- New `interest_cost` tool: same deterministic per-debt yearly cost and savings yield as the fallback, exposed to the model with a description pointing interest/APR/rate questions at it.
- The agent prompt now names `interest_cost` for interest, APR and what-debt-costs questions.
- Regression test: the tool returns the real figures (24.49% reaches the model), the answer stays checked, and the headline matches the deterministic calculation.

**Verification.** Backend 120 passed (+1). End-to-end 29/29 passed.

## Batch 27 — Paycheck tabs fit on a phone

**Why.** Auditing the never-reviewed Paycheck page at 390px showed the tab strip (Paycheck / Last 12 months / Income inbox / Taxes) overflowing the viewport, with "Taxes" clipped mid-glyph at the screen edge. The desktop page is strong; the phone strip was broken.

**Changed.**

- `TabsList` in the design system now caps at its container width and scrolls horizontally with the scrollbar hidden, instead of overflowing the viewport. Any tab strip in the app gets the fix.
- Verified by measurement: the strip now sits inside the 16px content margins (x=16, width 358 on a 390px screen) and every tab remains reachable.
- Regression test at 390px asserts the strip's right edge stays within the viewport and the Taxes tab can be activated.
- Also audited Settings and Privacy & data while here: both are honest and well-composed (screenshots archived in `docs/screenshots/overnight/subpages-current/`); no changes needed.

**Before / after.** `docs/screenshots/overnight/subpages-current/paycheck-phone.png` → `paycheck-phone-fixed.png`.

**Verification.** Backend 119 passed. End-to-end 29/29 passed.

## Batch 26 — Interest questions get a real answer

**Why.** "How much interest am I paying on my credit card?" used to fall through to a spending search, match the word "credit" as a merchant and answer $0 — a confidently wrong answer to one of the most important debt questions. The overview already knows every account's APR/APY and balance, and the account pages already turn that into a rough yearly cost; Ask simply had no intent for it.

**Changed.**

- New deterministic `interest` intent. Routing: `interest`, `apr`, `apy`, `利息`, `利率`, checked before both net-worth and spending so "interest on my credit card" can no longer be misread as a spending search.
- The answer computes each interest-bearing debt's simple yearly cost (`balance × rate`), sums them, and — because interest is two-sided — also shows what each savings account earns at its APY, noting that it offsets part of the cost. Per-account facts, a total fact when more than one debt exists, and a method note using exactly the same caveat as the account pages ("simple estimate from today's balance and rate, before compounding, fees, payments or rate changes").
- Chinese answers fully localized: `你的负债利息一年约 $929.67：Direct Loan 欠款 $14,200、利率 5.5%，一年利息约 $781…`.
- New bars card "A year of interest, account by account" — cost in colour, savings yield muted.
- Households with no interest-bearing debt get an honest empty answer instead of a zero.
- Tests: routing in English and Chinese, exact cost arithmetic per account, savings yield, Chinese localization, plus an end-to-end test through the real API asserting the card renders.

**After.** `docs/screenshots/overnight/interest-after/interest-desktop.png` — headline, per-account costs, yield offset and the expandable method note read like a report. (Screenshot figures differ from the pinned test figures because the demo household is dated: the test fixture is Nov 22, the dev server Nov 25; both are internally consistent.)

**Verification.** Backend 119 passed (+8). End-to-end 28/28 passed.

## Batch 25 — Price-rise and payday questions reach their evidence

**Why.** A sweep of natural questions against the demo household exposed routing gaps in Ask's deterministic layer: "did anything go up in price?" fell through to the generic help answer even though price-rise evidence is one of the product's best features, and "when is my next paycheck?" never reached income because the pattern knew `salary` but not `paycheck`. Chinese twins of both questions had the same gaps.

**Changed.**

- Price-rise phrasings now route to subscriptions, whose answer already names the risen merchant with before/after amounts: `(go|went|gone) up`, `price rise/increase/hike`, `more expensive`, `raised the price`, `涨价`, `加价`.
- Payday phrasings now route to income: `paycheck`, `payday`, `pay day`, `get paid` in addition to the existing `salary`, `got paid`, `工资`, `到账`.
- Eight regression tests cover both directions in English and Chinese, including one asserting the price-rise answer actually names Netflix.

**Verification.** Backend 111 passed (+8). End-to-end 27/27 passed.

## Batch 24 — No dead links in the footer

**Why.** The footer's "Open source" column linked to `github.com/gy-0/evenkeel`, which is a private repository: for any visitor it is a 404. A landing page whose footer promises open source and delivers a dead page spends the exact trust the rest of the page earns. The link can return when the repository is public.

**Changed.**

- Removed the GitHub link and the inaccurate "Open source" heading.
- The column is now "Explore" (探索) with two real destinations: a Demo button that smooth-scrolls to the live demo households, and the API reference at `/api/docs` (verified 200 in production).
- All nav anchors were audited at the same time — `#product`, `#security`, `#pricing`, `#faq` and `/api/docs` all resolve; this was the only dead end.
- Added an end-to-end regression: no GitHub link in the footer, the API reference link is present, and clicking the footer Demo control scrolls toward the demo section. The test asserts the wiring rather than the finished animation, because headless Chromium throttles long smooth-scroll animations (the scroll was verified to move correctly; instant scrolling lands exactly).

**Verification.** Backend 103 passed. Frontend `tsc -b` and build passed. End-to-end 27/27 passed.

## Batch 23 — FAQ answers earn their claims

**Why.** Several FAQ answers made claims that could not be proven or were stronger than reality: "the service most US and Canadian finance apps use", "nothing is kept after the answer", "any other language", and a cancellation flow promised "in two clicks" that could not be counted on. A trust section that overclaims teaches users not to trust it. Separately, the FAQ opened fully collapsed, so the single most important answer — bank safety — was invisible until tapped.

**Changed.**

- Safety answer now describes Plaid as "a bank-connection network used by finance apps across the US and Canada" instead of claiming most apps use it.
- The AI answer now says Plainsight keeps no copy of the conversation after the answer, which is the true, verifiable claim, instead of the sweeping "nothing is kept".
- Chinese support is described accurately: Chinese is a first-class path with the same checked calculations; other languages are available without promising perfection in every language.
- Cancellation is described honestly — from Settings, no phone call, no email, no retention script — without inventing a click count.
- Chinese copy updated to match, in natural phrasing.
- The first FAQ item (bank safety) is now open by default, so the trust section shows its most important answer without interaction; the rest stay collapsed.
- Added an end-to-end regression verifying the safety answer is visible on load.

**Before / after.** `docs/screenshots/overnight/landing-sections-current/faq-desktop.png` → `docs/screenshots/overnight/faq-after/faq-desktop.png` (mobile Chinese: `faq-phone-zh.png`). Tablet evidence: `docs/screenshots/overnight/tablet-current/`.

**Verification.** Backend 103 passed. Frontend `tsc -b` and build passed. End-to-end 26/26 passed.

## Batch 22 — Ask cards feel designed in dark mode

**Why.** Ask's answer cards were structurally strong, but the dark theme still behaved like an inversion: muted comparison bars became bright white, split segments were separated by literal white lines, timeline logos carried white halos, and one fallback colour was violet. The split card also said `a month in`, broken English that undermined the otherwise report-like tone.

**Changed.**

- Dark-mode muted bars now recede to low-emphasis slate/white tints; the highlighted answer remains the brightest element.
- Comparison ticks, meter marks, zero lines and timeline dividers now adapt to the dark surface instead of staying light-theme navy or disappearing.
- Split segments use a deliberate navy / teal / emerald / slate sequence rather than the old sky/violet accent mix, and their separators follow the card surface.
- Timeline merchant logos ring the card colour rather than white.
- The split total is labelled `total income`, replacing `a month in`.
- Added an end-to-end regression that asks `How am I doing financially?` and verifies the report cards render with the corrected label.

**Before / after.** `docs/screenshots/overnight/ask-cards-before/health-desktop-dark.png` and `afford-phone-dark.png` → `docs/screenshots/overnight/ask-cards-after/health-desktop-dark.png` and `afford-phone-dark-settled.png`.

**Verification.** Backend 103 passed. Frontend `tsc -b` and build passed. End-to-end 25/25 passed. Impeccable detector reports no findings on `AnswerCards.tsx`.

## Batch 21 — LLM answers keep the user's real intent

**Why.** When the model used supporting tools, the response inherited the intent of whichever tool ran last. A purchase question could be labelled `bills` because the model checked upcoming bills after `can_afford`; a bills question could be labelled `cash` because cash was supporting evidence. The answer text looked right, but the structure underneath was wrong.

**Changed.** Ask now chooses the primary calculation from the user's question and the tools called, rather than blindly using the last tool. Supporting tools still contribute facts and cards, but they no longer steal the answer's intent or follow-up family. Added regression coverage for both purchase+bills and bills+cash tool orderings.

**Verification.** Backend 103 passed. End-to-end 24/24 passed. No frontend files changed.

## Batch 20 — Chinese Ask answers stay Chinese across the core money questions

**Why.** Ask promises answers in the person's own language, but only spending, purchase advice and financial health had Chinese fallbacks. Common Chinese questions about bills, subscriptions, net worth, cash, income and cash flow still received English sentences, which made the product feel partially translated rather than genuinely bilingual.

**Changed.**

- Bills, subscriptions, net worth, cash, top categories, income and cash-flow fallback answers are now written in Chinese when the question is Chinese.
- Facts, method explanations, monthly labels and chart item labels are localized with the answer; the underlying integer-cent calculations are unchanged.
- Natural Chinese phrasing such as `钱都花在哪里了` now routes to category breakdown instead of a flat total-spending answer.
- Regression coverage now exercises the core Chinese money intents end to end.

Examples after the fix:

- `未来两周有什么账单？` → `到12月9日前，预计有 6 笔定期付款，共 $2,424.17。`
- `我每个月订阅多少钱？` → `你有 6 项订阅，每月 $127.96，一年约 $1,535.52。Netflix 从 $15.49 涨到 $17.99。`
- `我的净资产是多少？` → `你的净资产是 $93,865.38：资产 $108,721.77 减去负债 $14,856.39。比上月减少 $837.29。`
- `上个月结余多少？` → `2026年10月，你入账 $13,212.45，支出 $4,424.43，因此结余 $8,788.02。`

**Verification.** Backend 102 passed. End-to-end 24/24 passed. No frontend files changed.

## Batch 19 — Ask understands Chinese currency amounts

**Why.** A real Chinese purchase question — `我适合买1200美元的相机吗？` — did not parse `1200美元` as money because the amount parser depended on ASCII word boundaries. Ask therefore fell back to a generic English safe-to-spend answer instead of a Chinese purchase recommendation. This was a core product failure, not a copy issue.

**Changed.**

- The deterministic amount parser now understands Chinese currency units written directly after the number: `美元`, `美金`, `加元`, `澳元`, `元`, `块` and `刀`.
- `相机` now maps to the shopping/merchandise category, so camera purchase questions compare against the right spending history.
- The parser still ignores numbers that are really periods, such as `未来14天`.
- Added red-green regression coverage proving `1200美元` becomes a `$1,200` purchase calculation and the fallback answer is Chinese, specific and numeric.

Example after the fix: `我适合买1200美元的相机吗？` now answers with a Chinese recommendation explaining that monthly shopping would rise to `$1,505.11` versus a usual `$443.67`, that the purchase uses 28% of normal monthly leftover, and why irregular income matters.

**Verification.** Backend 101 passed. End-to-end 24/24 passed. No frontend files changed.

## Batch 18 — transactions are keyboard-accessible and masks are consistent

**Why.** Transaction rows looked clickable but were implemented as `li` elements with click handlers. Keyboard and assistive-technology users could not reliably open the transaction detail sheet, even though that sheet contains the merchant evidence, actions and editing flows. Account masks were also written three different ways across the product (`··8821`, `••8821` and `•• 8821`).

**Changed.**

- Transaction rows are now real buttons with descriptive accessible names, keyboard focus rings and Enter/Space activation.
- The transaction sheet remains full-width on phones and shows consistent account masking.
- Transaction account names, account filters, the landing hero and the product accounts now use the same `•• 8821` mask style.
- Updated an older end-to-end test that depended on the implementation-detail selector `li.cursor-pointer`; it now uses the same accessible button contract a user or screen reader sees.
- Added a regression that focuses the first Trader Joe's row with the keyboard, presses Enter and verifies the detail sheet opens with the correct account mask.

**Before / after.** `docs/screenshots/overnight/core-current/activity-phone.png` → `docs/screenshots/overnight/activity-access-after/transaction-sheet-phone.png`.

**Verification.** Backend 101 passed. Frontend `tsc -b` and build passed. End-to-end 24/24 passed. Impeccable detector reports no findings on the changed frontend files.

## Batch 17 — recurring charges explain themselves

**Why.** Recurring rows showed a merchant, a date and sometimes a management link, but the row itself was inert. A user could not see why Plainsight believed the charge repeated, what evidence sat underneath a price rise, what the charge cost over a year, or the recent charges behind the prediction. For a money product, “trust us” is not enough.

**Changed.**

- Recurring rows now open a detail sheet from a real keyboard-focusable button.
- The sheet puts the high-intent actions first: manage or cancel at the merchant, call customer service when a verified number exists, or mark the item as not recurring.
- It shows exact per-charge, monthly and yearly figures; Netflix is `$17.99` and `$215.88`, not a rounded `$18` and `$216`.
- Price rises are shown as a before/after calculation with the date and percentage.
- A plain “Why Plainsight counts it” section explains the repetition evidence and states clearly that the date and amount are predictions from transactions, not provider bills.
- Recent charges are listed as evidence, newest first.
- Fixed the shared right-side sheet primitive so `w-full` actually wins on phones; detail sheets are now full-width at 390px instead of being compressed into 75% by the base component.
- Added an end-to-end regression that opens Netflix, checks the evidence, exact management link, full phone width and that the manage action is visible in the first phone viewport.

**Before / after.** `docs/screenshots/overnight/recurring-detail-before/recurring-desktop.png` and `recurring-phone.png` → `docs/screenshots/overnight/recurring-detail-after/recurring-sheet-desktop.png` and `recurring-sheet-phone.png`.

**Verification.** Backend 101 passed. Frontend `tsc -b` and build passed. End-to-end 23/23 passed. Impeccable detector reports no findings on `Bills.tsx`, `TxnSheet.tsx` or `ui/sheet.tsx`.

## Batch 16 — competitor claims with dates and caveats

**Why.** The comparison table used precise-looking competitor prices, but those prices are volatile and Rocket Money does not actually sell an annual plan. It also used the absolute claim “Only on Plainsight”, which is impossible to keep proving as competitors add AI features. A trust-first money product should not make marketing claims it cannot maintain.

**Changed.**

- The comparison note now gives the exact verification date (November 25, 2026), explains that Rocket's number annualizes its $7–14 choose-your-price Premium tier, excludes Premium+, and tells readers to check current pricing before deciding.
- The differentiator copy no longer says “Only on Plainsight”. It now states what Plainsight focuses on without making an unprovable claim about every competitor.
- Chinese copy carries the same verification date, Rocket caveat and non-absolute wording.
- Added an end-to-end regression covering the dated source note, Rocket explanation and removal of the absolute claim.

**Before / after.** `docs/screenshots/overnight/comparison-truth-before/comparison-desktop.png` → `docs/screenshots/overnight/comparison-truth-after/comparison-desktop.png`; Chinese phone check at `comparison-zh-phone.png`.

**Verification.** Backend 101 passed. Frontend `tsc -b` and build passed. End-to-end 22/22 passed. Impeccable detector reports no findings.

## Batch 15 — pricing promises only what Plus really does

**Why.** The pricing page and Settings were selling the wrong thing. They listed phone alerts and the paycheck planner as Plus-only even though the product definition only gates bank count, history depth and AI answers; worse, they listed partner sharing as a paid benefit before it exists. The Paycheck screen and the landing product tile also carried PLUS badges although the feature is not actually paywalled. That is not a launch-worthy pricing page.

**Changed.**

- Plus now promises only the shipped differences: every bank, full history and unlimited Ask. The unshipped partner-sharing claim is gone from pricing, and Settings uses the same truthful sentence.
- The dark Plus card now shows a compact Free → Plus comparison table — banks, history and Ask answers — instead of a sparse bullet list with a large empty area.
- Table headings are localized (`免费版` / `Plus` on `/zh`), and the Chinese annual-price note was shortened so it does not break awkwardly on a phone.
- Paycheck is no longer labelled PLUS in the sidebar, page header or landing product section, matching the actual freemium model.
- Added an end-to-end regression that rejects the unshipped sharing claim and checks that Paycheck is not presented as paywalled.

**Before / after.** `docs/screenshots/overnight/pricing-truth-before/pricing-desktop.png` → `docs/screenshots/overnight/pricing-truth-after/pricing-desktop.png`; phone checks at `pricing-phone.png` and `pricing-zh-phone.png`, plus `paycheck-phone.png`.

**Verification.** Backend 101 passed. Frontend `tsc -b` and build passed. End-to-end 21/21 passed. Impeccable detector reports no findings on the changed UI files.

## Batch 14 — free tools that behave like financial inputs

**Why.** The free tools were useful, but the details still felt like a form demo: money appeared as raw `12000`, the result card did not explain its arithmetic, and one status colour sat outside the navy/emerald system. A regression test also exposed a real editing flaw: rewriting a controlled input while it was being selected could turn `12,000` into `120002000`.

**Changed.**

- Money fields now show grouped amounts when resting (`5,200`, `12,000`) but use an uncontrolled input while editing, so selection, replacement and caret position behave normally. Amounts are formatted again on blur.
- The afford result now includes a concise “How this was worked out” note in English and Chinese: leftover means take-home pay minus essentials; cushion means spendable savings divided by one month of essentials; no return, tax change or raise is assumed.
- The verdict region is announced politely to assistive technology when the answer changes.
- The middle cushion state moved from bright sky blue to teal, staying inside the product palette.
- Added an end-to-end regression covering comma formatting, replacement editing and the visible calculation explanation.

**Before / after.** `docs/screenshots/overnight/free-tools-before/tools-desktop.png` → `docs/screenshots/overnight/free-tools-after/tools-desktop.png`; phone checks at `tools-phone.png` and `tools-zh-phone.png`.

**Verification.** Backend 101 passed. Frontend `tsc -b` and build passed. End-to-end 20/20 passed. Impeccable detector reports no findings on `FreeTools.tsx`.

## Batch 13 — every landing number is a live calculation

**Why.** The landing page had quietly accumulated three kinds of drift: the Ask examples were copied from real calculations but frozen in copy, and the product tiles still showed older hardcoded balances, a stale forecast low and a stale $2,070 paycheck. On the day inspected, Maya's real paycheck was $1,830 and the real forecast low was $65,259.52 on Dec 21. A product whose promise is “every number is computed and checked” cannot market itself with stale arithmetic.

**Changed.**

- Added `/api/demo_ask_examples/<persona>?lang=en|zh`. It runs the same deterministic Ask engine used by the app, once per persona/language/day, and returns the three landing examples with no transaction data.
- AskDemo now replaces its bundled fallback with those live answers. Fact tiles use compact labels and compact values for the small landing layout, but the numbers themselves are unchanged.
- Extended `/api/demo_snapshot/<persona>` with the forecast low, live paycheck amount and the next three subscriptions. The hero and product section share the same snapshot hook.
- Product tiles now render live account balances, subscription dates and price rises, the real 30-day forecast low and the real paycheck amount in both English and Chinese.
- Negative amounts in the marketing product sheet use the same proper minus sign as the app.
- Added backend and end-to-end coverage proving the examples and product tiles come from the live snapshot rather than static copy.

**Before / after.** `docs/screenshots/overnight/landing-live-before/product-desktop.png` → `docs/screenshots/overnight/landing-live-after/product-desktop.png` and `product-phone.png` / `product-zh-phone.png`. Live Ask check: `docs/screenshots/overnight/askdemo-live/ask-desktop.png`.

**Verification.** Backend 101 passed. Frontend `tsc -b` and build passed. End-to-end 19/19 passed, including the new live-landing regressions. Impeccable detector reports no findings on the changed UI files.

## Batch 12 — mobile accounts people can actually read

**Why.** On a 390px phone the Accounts ledger compressed names into “Total Chec…”, and the floating Ask orb could sit directly on top of the 30-day balance change. A money app cannot hide either the account name or the number.

**Changed.**

- Account rows now use a compact phone layout: smaller institution mark, tighter gutters, a narrower amount column on small screens, and no decorative chevron competing for width.
- Row subtitles now show the useful disambiguator rather than redundant type text: institution plus mask when grouped by type, or account type plus mask when grouped by institution.
- Investments moved from violet to teal in the allocation strip, keeping the palette in the navy/emerald/mint world while preserving category separation.
- Ask is no longer a floating overlay. The phone tab bar is now seven measured columns with Ask built into the centre: Overview, Accounts and Activity on the left; Recurring, Paycheck and Settings on the right. Settings moved out of the crowded top bar, and the dark-mode sign-up button is emerald rather than a glaring white pill.
- Added a regression test that proves account names do not truncate on a phone and that the Ask control cannot overlap the 30-day change figure.

**Before / after.** `docs/screenshots/overnight/accounts-mobile-before/accounts-phone-dark.png` → `docs/screenshots/overnight/accounts-mobile-after/accounts-phone.png` and `accounts-phone-dark.png`; desktop check at `accounts-desktop.png`.

**Verification.** Backend 100 passed. Frontend `tsc -b` and build passed. End-to-end 17/17 passed. Impeccable detector reports no findings on the changed UI files.

## Batch 11 — actually installable, without caching money data

**Why.** Mobile is the primary device, but the app only looked installable. The service worker was registered only after someone enabled push, it had no fetch handler, the manifest lacked maskable icons, and the viewport did not opt into edge-to-edge phone layouts. A first paying user adding Plainsight to their home screen would have had a worse product than the screenshots promised.

**Changed.**

- Registered the service worker automatically in production builds. It caches only the static app shell, including the hashed scripts, styles and font assets discovered from the built HTML/CSS, so the shell can launch offline after install.
- API responses are explicitly excluded from the cache. Account and transaction data must always come from the live read-only API rather than a stale local copy.
- Added a network-first navigation fallback, while keeping the existing push-notification behaviour.
- Completed the manifest with `id`, `scope`, maskable icons and a navy splash background; generated full-bleed maskable icons so Android/iOS masks cannot crop the mark into transparent corners.
- Added `viewport-fit=cover` and the Apple web-app metadata needed for a proper phone shell.
- Added a Playwright regression that verifies the manifest, service-worker registration, static shell cache, absence of cached `/api/` entries and offline relaunch.

**Look at.** `frontend/public/icon-maskable-512.png` for the new full-bleed install icon; the visible app UI is intentionally unchanged in this batch.

**Verification.** Backend 100 passed. Frontend `tsc -b` and build passed. End-to-end 16/16 passed, including the PWA regression. Impeccable detector reports no findings on the changed frontend entry file.

## Batch 10 — the landing hero can no longer drift from the real demo

**Why.** The hero account card was marked internally as real Maya data but used frozen balances from an older snapshot. Its net worth, safe-to-spend and credit-card balance no longer agreed with the demo household a visitor could open one click later. That is exactly the kind of small inconsistency that damages trust in a money product.

**Changed.**

- Added a lightweight `/api/demo_snapshot/{persona}` endpoint that computes only the hero-sized truth: account names, masks, signed balances, net worth, safe-to-spend, 30-day bills and monthly subscriptions. It is cached per household per day and does not ship the full transaction list.
- The hero still has a close static fallback for resilience, but hydrates from the live snapshot whenever the API is available. Net worth remains the sum of the visible signed account rows.
- Refreshed the fallback to the current Maya shape and corrected the account mask bullets.
- Added backend coverage proving the snapshot is small, signed correctly and sums exactly to net worth, plus a Playwright test proving the landing hero renders the live snapshot rather than the frozen fallback.

**Look at.** Before `docs/screenshots/overnight/aesthetic-after/landing-final-phone.png`; after `docs/screenshots/overnight/hero-live-after/landing-phone-card.png` and `zh-phone-card.png`.

**Verification.** Backend 100 passed. Frontend typecheck/build passed. End-to-end 15/15 passed, including the new live-hero regression. Impeccable detector reports no findings on the changed UI file.

## Batch 9 — landing trust details and truly Chinese fallback advice

**Why.** The landing page still had two visible inconsistencies: the dark Ask section retained a blue/violet/pink glow outside the navy/emerald world, and the Chinese headline broke “规划师” across lines on phones. More importantly, the scripted Ask examples had drifted away from Maya's current calculated outputs, and Chinese afford questions such as “你建议吗 / 适合买吗” did not always reach the purchase calculator.

**Changed.**

- Replaced the remaining multicolor Ask glow with a navy/emerald/mint aura and balanced headline wrapping.
- Rewrote the Chinese Ask headline as a short parallel pair and forced the two clauses onto intentional lines on phones.
- Refreshed the English and Chinese scripted Ask examples using current deterministic Maya calculations, including the stronger 14.5-month cushion and 42% savings-rate picture.
- Chinese “建议吗”, “适合买”, “要不要买”, “值不值得买”, “负担得起” and “能承受” now route to the afford intent; “这周 / 本周 / 下周” correctly uses a seven-day bill horizon.
- Rule-based purchase and financial-health fallbacks now answer in natural Chinese with Chinese fact labels and Chinese explanations of method. The numbers still come only from the same integer-cent calculations.
- Updated the agent regression expectation so the Chinese answer path is explicitly expected to carry Chinese evidence labels.

**Look at.** `docs/screenshots/overnight/landing-after/en-desktop-ask-answer.png`, `zh-phone-hero-final.png` and `zh-phone-ask-copy.png`.

**Verification.** Backend 99 passed. Frontend typecheck/build passed. End-to-end 14/14 passed. Impeccable detector reports no findings on the changed UI files.

## Batch 8 — Recurring becomes a bill ledger with real exits

**Why.** Recurring payments were presented as three generic metric cards above a boxed table, unlike the rest of the product's editorial ledger language. Several important billers also had no direct account link, and raw bank strings such as “IRS USATAXPYMT EFTPS” made the product feel less trustworthy than the underlying calculation really is.

**Changed.**

- Rebuilt the summary as one quiet hairline strip and the rows as a recurring-payment ledger, matching Activity.
- Canonicalised visible names: IRS estimated tax, Riverside Properties and GEICO now read as people would say them.
- On phones the category is omitted from each row's second line so cadence and next date remain readable instead of truncating the meaningful part.
- Manage buttons now use the merchant's real action label (“Manage policy”, “Member portal”, “Sign in to PGE”) rather than the generic “Account”.
- Extended the verified merchant directory with Xfinity, Verizon, Bell, State Farm, Portland General Electric, Providence Health Plan, Duolingo, LinkedIn, Peloton, Paramount+ and Peacock, including app-store caveats where subscriptions may be billed elsewhere. Added logo-domain recognition for the new subscription brands and Providence.
- Added backend regression coverage for the new directory entries.

**Look at.** Before `docs/screenshots/overnight/dark-before/recurring-desktop.png`; after `docs/screenshots/overnight/recurring-after/recurring-desktop.png` and `recurring-phone.png`.

**Verification.** Backend and frontend suites were run for this batch; Impeccable detector reports no findings on the changed UI files.

## Batch 7 — Chinese rule fallback answers in Chinese

**Why.** Chinese questions already routed to the right calculations, but if the model was unavailable the fallback answered in English and offered English next steps. A planner that claims “in their own language” must degrade in the same language too.

**Changed.** Rule-based spending answers now use natural Chinese copy, Chinese category names, Chinese date ranges and Chinese fact/method labels. Chinese follow-up questions stay in Chinese and move forward in time instead of repeating the question just asked. The help fallback and its starter questions are also Chinese. The calculation itself is unchanged: every number still comes from the deterministic overview. Added regression tests; backend coverage is now 98 tests.

**Verification.** Backend 98 passed. No frontend bundle change.

## Batch 6 — Accounts explain what money costs and earns

**Why.** Accounts already showed APR and APY, but a rate alone does not answer the owner's real question: what is this account costing or earning? The sheet now translates rates into a clearly labelled annual estimate without pretending to predict exact interest.

**Changed.** Credit and loan sheets show a rough yearly cost beside APR; savings sheets show a rough yearly yield beside APY. A footnote states exactly what the estimate leaves out. Recent transactions inside account sheets now use the same neutral treatment for card payments and own-account transfers as the Activity ledger, and account masks read as bullet-masked numbers rather than typographic noise.

**Look at.** `docs/screenshots/overnight/accounts-cost-after/account-sheet-desktop.png`.

**Verification.** Frontend typecheck/build and the end-to-end suite were run for this batch; Impeccable detector reports no findings on the changed file.

## Batch 5 — Transactions as a ledger, not a table

**Why.** Activity was functionally fine but visually generic: a boxed table with heavy grey date bars. It also had a trust problem: a credit-card payment moving money between the owner's own accounts was rendered in positive-income green. Money movement must not masquerade as earnings.

**Changed.**

- Rebuilt the list as an editorial ledger: hairline rules, quieter uppercase day headers, no enclosing card.
- Multi-transaction days now show their net total; one-transaction days no longer duplicate the same number.
- Repeated years are omitted from current-year date headers.
- Card payments and own-account transfers are neutral grey rather than income green.
- Common bank strings are humanised further: “Autopay Payment - Thank You” becomes “Card payment”, marketplace and brand abbreviations are corrected.
- Merchant and bank logos now show a monogram underneath while favicons load, eliminating blank white holes.
- On phones, category and account filters sit side by side so the ledger starts sooner.

**Look at.** Before `docs/screenshots/overnight/baseline/-demo-maya-tab-activity-desktop.png`; after `docs/screenshots/overnight/activity-ledger-after/activity-desktop.png` and `activity-phone.png`.

**Verification.** Frontend typecheck/build and the end-to-end suite were run for this batch; Impeccable detector reports no findings on the changed files.

## Batch 4 — cash facts first, with quieter motion

**Why.** The Overview had the right facts but not the right order: on a phone, safe-to-spend still sat below the chart. A money home screen should answer “am I okay today?” before asking the reader to interpret a trend. Two remaining motion details also broke the product's own restraint rule: gradient shimmer text and a spring curve with visible overshoot.

**Changed.**

- Moved safe-to-spend, cash, next-30-day bills and debts above the net-worth chart, so the phone first screen now carries the decision facts.
- Made safe-to-spend emerald rather than just neutral foreground, giving it a clear role without adding another card.
- Kept the attention heading on one line at desktop width.
- Made the active chart range emerald in dark mode instead of a bright white pill.
- Replaced gradient shimmer text with a simple opacity pulse and removed the overshooting spring curve; motion now stays within the stated 150–350ms ease-out language.

**Look at.** Light/dark desktop and phone captures in `docs/screenshots/overnight/overview-hierarchy-after/`.

**Verification.** Frontend typecheck/build passed. End-to-end 14/14 passed. Impeccable detector reports no findings on the changed UI files.

## Batch 3 — Overview tuned for the phone first

**Why.** On a phone the net-worth chart consumed the whole first viewport, hiding the range control and pushing the cash facts below the tab bar. The phone is the primary device, so the chart now yields space to the decisions around it.

**Changed.** Slightly smaller mobile net-worth figure and chart, smaller mobile strip statistics, preserving the desktop composition. The new Ask lens is now visible in mobile captures.

**Look at.** Before `docs/screenshots/overnight/first-run-after/overview-final-phone.png`; after `docs/screenshots/overnight/overview-mobile-after/home-phone.png`.

**Verification.** Frontend typecheck/build passed. End-to-end 14/14 passed.

## Batch 2 — one coherent visual world, plus better Chinese routing

**Why.** The product had strong ingredients but two visual systems competing: a rainbow AI/ribbon language and a navy/emerald money language. Award-level craft comes from commitment, so the whole product now uses one deep-navy, emerald, pale-mint spectrum.

**Changed.**

- Rebuilt the WebGL silk ribbon palette around deep navy, teal, emerald and pale mint; removed the violet/pink/amber rainbow.
- Rebuilt the Ask orb as a dark lens with an emerald rim instead of a generic rainbow AI sphere; Ask glows and auroras now use the same spectrum.
- Refined the Plainsight mark into a simpler navy/emerald horizon and regenerated app icons.
- Designed browser-owned details: selection, caret and scrollbars now come from the same palette.
- Answer cards are quieter and more report-like: solid bars, uppercase evidence labels, and a clear “Still to clear” section before listed bills.
- Chinese questions now route through rules for subscriptions, bills, net worth, spending, income, cash flow, cash and category/period phrases such as 上个月, 过去90天 and 未来两周. Added regression tests.

**Look at.**

- Before: `docs/screenshots/overnight/baseline/landing-desktop.png`, `docs/screenshots/overnight/baseline/landing-phone.png`
- After: `docs/screenshots/overnight/aesthetic-after/landing-final-desktop.png`, `docs/screenshots/overnight/aesthetic-after/landing-final-phone.png`, `docs/screenshots/overnight/aesthetic-after/ask-answer-desktop.png`

**Verification.** Backend 97 passed. Frontend typecheck/build passed. End-to-end 14/14 passed.

**Left undone.** Rule-based fallback answers are still English when the LLM is unavailable; production has the model enabled, but Chinese fallback copy deserves a dedicated pass.

## Batch 1 — first-run reveal and attention that actually appears

**Why.** The first run ended too abruptly: a demo or bank simply appeared as a dashboard. The product already had the ingredients for a memorable “here's what we found” moment, but it did not use them. Separately, the Overview had an attention surface that was almost always empty because price rises disappeared after five weeks and spending-pace insights never became alerts.

**Changed.**

- Reworked the post-connect/demo reveal into a concise readout: institutions, account count, transaction history, recurring monthly cost, next 30 days of bills, safe-to-spend and net worth. Demo households are explicitly labelled synthetic.
- Demo household cards now show an immediate “Opening…” state instead of feeling unresponsive.
- Price-rise alerts remain relevant for 90 days, and month-to-date category pace can become an attention item. Added a regression test covering Maya, Diego and Priya.
- The attention area is now part of the Overview editorial hierarchy instead of a small floating card rail.
- Replaced the fragile digit-column odometer with a count-up implementation; the old version clipped and misaligned serif digits at large sizes.
- Made the Vite API proxy configurable with `PLAINSIGHT_API_ORIGIN` so a local occupied port does not require editing source.
- Made Playwright use the backend virtualenv when present; system Python on this machine does not have uvicorn.
- Added an end-to-end test for the demo reveal flow.

**Look at.**

- Before: `docs/screenshots/overnight/baseline/-demo-maya-desktop.png`, `docs/screenshots/overnight/baseline/-demo-maya-phone.png`
- Reveal after: `docs/screenshots/overnight/first-run-after/reveal-desktop.png`, `docs/screenshots/overnight/first-run-after/reveal-phone.png`
- Overview after: `docs/screenshots/overnight/first-run-after/overview-final-desktop.png`, `docs/screenshots/overnight/first-run-after/overview-final-phone.png`

**Verification.** Backend 96 passed. Frontend typecheck/build passed. Full end-to-end run passed: 14/14. Deployed to production and verified `/api/health` plus demo attention alerts.

**Left undone.** The reveal copy is English-only like the app shell. The desktop Overview still needs a deeper hierarchy pass beyond the attention rail.

## Baseline captured

Before making product changes, the current landing, `/zh`, demo Overview, Accounts, Activity and Recurring screens were captured at desktop, phone and tablet sizes in `docs/screenshots/overnight/baseline/`. Backend baseline: 95 passed. Frontend baseline: typecheck/build passed and 13 end-to-end tests passed.
