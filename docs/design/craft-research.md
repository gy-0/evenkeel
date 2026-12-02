# 界面质感研究：Plainsight 为什么看起来像毛坯，怎么修

2026-12-02。只读研究，没有改代码。所有 file:line 对应分支 `design/bc-today`，commit `aa65dcd`。
注意：`AGENTS.md` 规定视觉方向由主人拍板。本文第 (e) 节的配色是**提案**，要等主人选定后才能动 `index.css`。第 (d) 节里的 bug 级问题（对齐、字号、交互状态）可以直接修。

---

## (a) AI 设计最伤质感的错误 top 15

| # | 错误 | 为什么伤质感 | 来源 |
|---|---|---|---|
| 1 | **紫/靛蓝渐变**（hero 底色、按钮、发光球） | 被称为 2026 年最显眼的 AI 痕迹。根源是 Tailwind UI 的默认 `indigo-500` 进了训练数据，之后又被反复生成、反复学进去 | [booplex: Blame Indigo](https://booplex.com/blog/why-ai-websites-look-the-same) · [Anthropic cookbook](https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics) |
| 2 | **渐变文字用了不止一次** | 一次是强调，两次就成了模板 | [29 tells as lint rules](https://dev.to/deliverui/29-tells-of-ai-slop-written-as-lint-rules-3m89) |
| 3 | **彩色光晕阴影 / 背景模糊光斑**（blurred blob） | 光斑不对应任何光源，属于“氛围填充物” | [maxiality](https://maxiality.com/how-to-spot-an-ai-generated-website/) · [29 tells](https://dev.to/deliverui/29-tells-of-ai-slop-written-as-lint-rules-3m89) |
| 4 | **标题上方的胶囊徽章 + 居中大标题 + 三张功能卡** | 典型的生成式落地页骨架 | [booplex: What is AI design slop](https://booplex.com/blog/what-is-ai-design-slop) · [Yeda: grep the three tells](https://yeda-ai.com/kb/ai-coding/grep-css-purple-gradients-centered) |
| 5 | **所有元素统一一个 16px+ 圆角、什么都装进卡片** | 没有层级，只剩一排排盒子 | [Yeda](https://yeda-ai.com/kb/ai-coding/grep-css-purple-gradients-centered) |
| 6 | **圆圈里放图标的特性网格**（icon-in-circle） | 换任何产品都能用，等于什么也没说 | [booplex](https://booplex.com/blog/what-is-ai-design-slop) |
| 7 | **emoji / ✨ Sparkles 当图标** | ✨ 已经成了“这里有 AI”的陈词滥调 | [booplex](https://booplex.com/blog/what-is-ai-design-slop) |
| 8 | **Inter / 系统字体，加上胆小的字号阶梯** | 字号之间只差 1–2px，读者分不出层级 | [Claude blog: frontend design skills](https://claude.com/resources/articles/improving-frontend-design-through-skills) · [Refactoring UI 摘要](https://maibuith.com/notes/refactoring-ui) |
| 9 | **任意字号/间距**（13px、13.5px、14.5px、15.5px 混用） | 没有事先定好的 type scale，每处都是临时决定 | [Refactoring UI：先定 type scale](https://www.pavs.dev/posts/refactoring-ui-adam-watham-steve-schoger) |
| 10 | **强调色太多**（紫+粉+青+琥珀同时出现） | 颜色不再表达意义，也就失去了指向作用 | [uiscanner: Linear 只用一个 accent](https://uiscanner.com/blog/linear-design-language-explained) · [LogRocket: Linear design](https://blog.logrocket.com/ux-design/linear-design/) |
| 11 | **玻璃拟态到处用**（backdrop-blur 叠在每个面上） | 层次被糊成一团 | [29 tells](https://dev.to/deliverui/29-tells-of-ai-slop-written-as-lint-rules-3m89) |
| 12 | **所有东西滚动时都 fade-up** | 动效不表达任何动作，用户每天看还会觉得慢 | [Emil Kowalski: You don't need animations](https://emilkowal.ski/ui/you-dont-need-animations) |
| 13 | **空洞的口号和假内容**（“Unlock the power…”、没人写过的评价、链接到 `#` 的按钮） | 读者一眼看出是填充物，信任随之下降 | [maxiality](https://maxiality.com/how-to-spot-an-ai-generated-website/) · [scanaislop teardown](https://scanaislop.com/blog/ai-slop-website-code-teardown/) |
| 14 | **低对比度的 CTA、彩色背景上的灰字** | 想“柔和”，结果显得发灰、像禁用状态 | [Refactoring UI: 别在彩色底上用灰字](https://maibuith.com/notes/refactoring-ui) |
| 15 | **换掉一个默认值，又落进另一个默认值**（不用 Inter 改用 Space Grotesk，不用紫改用米白配赤陶） | 禁令只换掉了表面那一层；真正的解法是从产品本身推出风格 | [avoid-ai-design](https://github.com/funboy322/avoid-ai-design) · [prg.sh](https://prg.sh/ramblings/Why-Your-AI-Keeps-Building-the-Same-Purple-Gradient-Website) |

还要补一条：Stripe 首页那条彩色网格渐变本身就是装饰。它是 `minigl` 着色器加噪声做出来的平面（[Bram.us 解析](https://www.bram.us/2021/10/13/how-to-create-the-stripe-website-gradient-effect/)），后来被大量模仿，已经成了“高级感”的默认值。Plainsight 的 SilkRibbon 就是同一类东西。

---

## (b) 顶级产品的具体做法

### 排版
- **先定字号阶梯，之后只能从里面选。** 例如 12 / 13 / 15 / 17 / 20 / 24 / 32 / 44 / 64 / 96（App 内大致按 1.2 递增，营销页大致按 1.333 递增）。禁止写 `text-[13.5px]` 这类任意值。见 [Refactoring UI](https://www.pavs.dev/posts/refactoring-ui-adam-watham-steve-schoger)。
- **中间字重表达克制。** Mercury 的 Arcadia 用 360 / 420 / 480，而不是 400 / 600，标题停在 480，所以显得“自信但不大声”（[Mercury 设计拆解](https://blakecrosley.com/guides/design/mercury)）。Plainsight 用的 Instrument Sans Variable 和 Geist Variable 都支持任意字重，可以直接用 `font-weight: 450 / 550`。
- **钱一律用 tabular-nums。** Vercel 把它列为 MUST（[Web Interface Guidelines](https://vercel.com/design/guidelines)）。Mercury 在余额、交易行、图表标签上从不用比例数字。
- **展示字体只给少数时刻。** Instrument Serif 只留给 H1、净资产大数字和 Ask 标题。章节标题用 Sans 550。现在落地页有 8 种标题字号，太多了。
- **文字层级靠颜色深浅，不靠变小。** 三级就够：foreground、muted-foreground、foreground/40。不要再往下用 10–11px。

### 颜色
- **中性色承担 90% 的面积，一个 accent 只做一件事。** Linear 2026 年改版：导航区域调暗，颜色从冷蓝灰往更暖、更低饱和的灰挪，图标也减少了（[Linear: A calmer interface](https://linear.app/now/behind-the-latest-design-refresh)）。
- **语义色只表达语义。** 绿 = 进账/赚到，红 = 欠款/亏损，琥珀 = 注意。紫色不能顺手拿来表示“当前选中”。
- **用感知均匀的色彩空间（OKLCH）校准对比度。** Stripe 做过一个专门的工具来调色阶（[Stripe: accessible color systems](https://stripe.com/blog/accessible-color-systems)）。
- **让真实世界的颜色说话。** 理财产品最可信的颜色就是 Chase 蓝、Amex 蓝、Ally 紫，也就是银行自己的品牌色。它们本来就在 MerchantLogo 和 bank-strip 里。

### 层次
- **阴影只用一个光源和一种色相，分层叠加。** 用 2–4 层由小到大的阴影，颜色取背景色相、降饱和，不要纯黑，也不要紫（[Josh Comeau: Designing beautiful shadows](https://www.joshwcomeau.com/css/designing-shadows/)）。现在的阴影混用了色相 70、265、275，等于有三个光源。
- **结构要让人感觉到，而不是看到。** Linear 把分隔线和边框的对比度调低、圆角调软，只保证结构清楚（[Interface Lineage](https://interfacelineage.com/linear-keyboard-first-multiplayer)）。
- **能用 hairline 分隔，就别用卡片。** 卡片留给可以拿起来的对象（一张信用卡、一个账户），列表和统计数字直接放在纸面上。
- **先给过多的留白，再往回收。** 密集的仪表盘可以密，但组和组之间要拉开距离（[Refactoring UI](https://maibuith.com/notes/refactoring-ui)）。

### 动效
- **进场和退场用 ease-out，屏幕内移动用 ease-in-out，不用 ease-in。** 推荐曲线 `cubic-bezier(0.23, 1, 0.32, 1)`，抽屉用 `cubic-bezier(0.32, 0.72, 0, 1)`（[Emil Kowalski skills](https://github.com/emilkowalski/skills)）。
- **时长参考：** 按压反馈 100–160ms，tooltip 125–200ms，下拉 150–250ms，弹窗/抽屉 200–500ms。UI 动效一般不超过 300ms（[7 practical animation tips](https://emilkowal.ski/ui/7-practical-animation-tips)）。
- **用得越频繁，动效越少。** 每天打开几十次的界面不需要进场动画；键盘触发的操作不做动画（[You don't need animations](https://emilkowal.ski/ui/you-dont-need-animations) · [Rauno: Novelty](https://rauno.me/craft/novelty)）。
- **空间一致性。** 东西从哪里来就回到哪里去。共享元素用 layoutId 变形，保持同一个物体的身份（Rauno 的 “spatial consistency and fluid morphing”，[Learn UI 章节](https://learn-ui.com/chapters/invisible-details)）。
- **不对层叠阴影做动画。** 改成对 transform 和 opacity 做动画（Josh Comeau）。

### 交互
- **交互状态的对比度要更高。** hover、active、focus 都要比静止状态更显眼；hover 只在 `@media (hover: hover)` 下生效（[Vercel guidelines](https://vercel.com/design/guidelines)）。
- **光学对齐。** 感知和几何冲突时，按感知调 ±1px，比如图标与文字的组合、圆形头像和方形 logo 并排（Vercel）。
- **按压用 `scale(0.97)` + 160ms ease-out。** 项目里已经有 `.press`，但没有全局统一使用。
- **每个数字都能点开它的来源。** 这是 Plainsight 自己的底线：净资产 → 账户 → 交易行。这类可以点开的数字，正是顶级理财 App 显得“深”的原因。
- **空状态要告诉用户接下来会出现什么，并给出一步可做的操作。** 一个居中的灰色句子不算空状态。

### 内容
- **营销页放真实数据，不写形容词。** Mercury 和 Stripe 的首页展示的是产品真实截图里的数字。Plainsight 的优势是 Maya 演示家庭有一整本真实账本，落地页上的每个数都可以从那里来。
- **一屏只讲一件事。** 首屏讲“汇成一处”，第二屏讲 Ask 的“该不该”，第三屏讲证据。现在 eyebrow（“Every bank. One place.”）和 H1（“All your money, in one place.”）说的是同一句话。

---

## (c) The Last Boring Slide 学到什么

素材：`/Users/gaoyuan/Downloads/The Last Boring Slide (Copy).html`（5 MB），以及 `/Users/gaoyuan/Projects/_last_boring_slide_analysis/report.html` 和 `script1_full.js`。以下内容都来自 grep 和切片读取，没有执行它的代码。

1. **每个视觉都是论点的物理版本，不是插图。** 锚定效应 → 锚链长度固定、海平面在涨的纸船；递归改进 → 一组齿轮；指数增长 → 30 块多米诺，最后一块是摩天楼；智能 → 灯笼能照多远。全片几乎没有 bullet point。
   **对 Plainsight 的意思**：“汇成一处”必须画成*账户真的汇合*，“可追溯”必须画成*数字由行加起来*，而不是一条彩色绸带在飘。
2. **场景是由 beat 组成的时间轴，节奏写在数据里。** 每个场景对象形如 `{id:"tower", title:"The real chart", enterWith:"portal-in", beats:[{dur:4,hold:4,delay:1.8,page:"21"},{dur:5,hold:4,page:"34"},{dur:7,hold:4,page:"55"},{dur:9,hold:6,page:"89"}]}`。每个 beat 有动作时长 `dur` 和停留时长 `hold`，**停留时间和动作时间差不多长**，观众有时间读。页码 21 / 34 / 55 / 89 是斐波那契数，连页码都在暗示“增长”。
   **对 Plainsight 的意思**：LandingScene 的三幕要给每一幕留出“停住让人读数字”的时间，不要连续滚动、连续变化。
3. **转场有名字，也有“性格”。** 共 6 种：`slam`（7 次）、`portal-in`/`portal-out`（各 5 次）、`tear`、`fold`、`daybreak`（各 2 次），每种都配一段程序化合成的音效（pink noise 带通扫频、strings、choir）。`daybreak` 只用在“Select all”这种从黑夜到白昼的场景。**转场本身就在表达含义**：撕开、折叠、天亮。
4. **先压低基线，再爆发。** 开场是一张故意做得平庸的 Arial 模板页，然后幻灯片当场自我编辑：`"Agenda"` 被逐字删掉，打出 `"This slide is bad."`，再改成 `"I can fix it."`（源码里的 `lt(Z)` 函数就是一个按时间逐字截断的状态机）。没有前面的平淡，后面就没有冲击。
5. **交互只给一次，并且给在最重要的论点上。** 全片 99% 是线性播放，唯一能拖的是 “Same power. / Different aim.” 中间那条线。
   **对 Plainsight 的意思**：落地页只放一个能亲手操作的东西，最合适的是让访客自己拖一个账户进总账，或者点一个数字看它拆成交易行。
6. **实时计数器把时间本身变成论据。** “Since this slide opened they have thought for 14.3 years”。
   **对应 Plainsight**：“你打开这一页以来，Maya 的 5 个账户已经入账 3 笔”，或者 Odometer 从各行逐笔加出总数。
7. **字体分工明确。** Geist（UI/HUD）、Newsreader 斜体（引文）、Anton（展示粗体）、JetBrains Mono（数字/HUD）。每种字体只做一件事；HUD 颜色随背景亮度切换（`color: i => i.p[3] > .12 ? "#fff" : "#243039"`）。
8. **画面丰富，但是“算”出来的。** 159 个 GLSL 程序，后期有 AgX 调色、辉光、暗角、颗粒。体积小，是因为用了程序化生成，而不是视频。说明 Plainsight 的 WebGL 能力（SilkRibbon、scene-engine）方向没错，**错在画的东西没有含义**。

一句话：**它酷，是因为每个画面都在证明它正在讲的那句话。** Plainsight 的绸带很美，但它没有证明任何事。

---

## (d) Plainsight 逐页问题清单

### `frontend/src/index.css`（tokens）
- **:75 / :95 / :112** `--primary`、`--brand`、`--sidebar-primary` 都是紫 `oklch(0.505 0.245 286)`。`ui/button.tsx:11` 的 default 变体读的是 `bg-primary`，所以**全站所有主按钮都是紫的**。改法：`--primary` 改成 ink，见 (e)。
- **:81–82** `--accent` 是紫色调。shadcn 的 dropdown-menu、select、Home、Ask、MemoryPanel 的 hover 背景都会泛紫。改法：改成中性灰。
- **:87 + :138** `--chart-1` 紫，并且 `--grp-cash: var(--chart-1)`，于是净资产和分组图里的“现金”是紫色。改法：现金用 ink-blue，见 (e)。
- **:107–109 / :188** `--hero-wash` 用紫+青的径向光斑，属于 (a)#3。改法：改成中性底，颜色交给绸带和银行色。
- **:123–125** 三个阴影 token 的色相是 275、色度 0.08–0.09，阴影偏紫。另外 `:451`、`AppShell.tsx:121` 还在用色相 70 的旧暖色阴影，等于三个光源。改法：统一成色相 265、色度 ≤ 0.02。
- **:146–147** `--acc-soft`、`--acc-ink` 是紫，移动端 tab 选中态在用（见 AppShell）。
- **:424 vs :450**、**:438 vs :453** `.range-next` 和 default 按钮各定义了两遍，“colour with a job”“One system”“Brand v2”三套注释层层覆盖。改法：合并成一处，删掉被覆盖的那份。
- **:585 / :650–660** `.brand-gradient-text` 和 `.brand-cta`（紫→品红渐变，加 `oklch(0.42 0.22 292 / 0.65)` 的紫色光晕阴影），属于 (a)#1、#3。改法：CTA 用 ink 实底，加中性分层阴影，hover 时提亮 4%。
- **:628–637** `.hero-eyebrow` 是玻璃胶囊，加紫色阴影，属于 (a)#4、#11。
- **:690–691** `.section-kicker` 的文字是紫色，前面那根短线是彩虹渐变。改法：用 muted-foreground，去掉那根线。
- **:745–750** `.ask-should` 是第二处渐变文字，还挂着 9 秒的 drift 动画，属于 (a)#2、#12。改法：用实色暖琥珀 `#ffc76b`，不加动画。

### `frontend/src/pages/Welcome.tsx`（落地页）
- **:114/141/219/251 vs :273/293/325/365/380** 前半段容器是 `max-w-[1240px]`，后半段是 `max-w-6xl`（1152px），**左边缘不对齐**，往下滚时内容会往里跳 44px。改法：统一用一个容器宽度。
- **:144–147** 胶囊 eyebrow 加紫色 ShieldCheck，文案和 H1 重复。改法：删掉；或者改成一行真实事实，比如“已连接 12,000+ 家北美机构，通过 Plaid”（前提是能核实）。
- **:151** H1 后半句 “in one place.” 用了渐变文字。改法：用 ink 实色，可以用 Instrument Serif *italic* 来强调，不用颜色。
- **:139** SilkRibbon 是纯装饰。改法：让绸带的每一股取一家银行的颜色（Chase 蓝、Amex 蓝、Ally 紫、Fidelity 绿），滚动时汇成一股，流进右侧的总账卡片。这样动效就有了含义。
- **:158/162** 主按钮是 `.brand-cta` 紫渐变。改法：用 ink。
- **:171** meta 列表的 Check 是紫色（`text-brand`）。改法：用 muted-foreground。
- **:181/189** `hover:decoration-brand`。改法：`hover:decoration-foreground`。
- **:205 / :265** hero 卡片和对账单后面各有一个紫色模糊光斑，属于 (a)#3。改法：删掉，靠 `--shadow-float` 撑起层次。
- **:224/254/274/295/327/366** 标题字号有 30、32、34、38、40、42、44、46、48、50、52、54 等十几种。改法：只留 H2 = 44（桌面）/ 32（手机）一档。正文同理，现在有 12.5、13、13.5、14、14.5、15、15.5、16.5、17、18 共 10 种。
- **:240–242** Ask 的示例问题是 `<span>` 胶囊，看起来能点，实际不能点。改法：改成 `<button>`，点击后驱动 AskDemo 回答这个问题。这样落地页就有了**唯一一个交互**（呼应 (c)5）。
- **:259** 用 `bg-brand-soft` 圆圈装 Check，属于 icon-in-circle。改法：用 13px ink 对勾，不加底。
- **:275–282** “How it works”是 1-2-3 圆圈加三栏，属于 (a)#4。LandingScene 已经讲过一遍了，改法：删掉，或者并进 LandingScene 的三幕。
- **:308–318** 安全区是 4 个图标、标题、正文的网格，属于 (a)#6。改法：改成一张“我们能看到 / 看不到”的对照表，左边是真实的 Plaid 权限范围 `transactions`。

### `frontend/src/components/BankLedger.tsx`（Today）
- **:69** 净资产 Odometer 做得好，要保留。但这个数字不能点。改法：点击后展开“由哪些账户加起来”，逐行 stagger 出现，最后一行加完再落到总数（呼应 (f)2）。
- **:78–79** 现金/资产/负债是三张带图标的阴影小卡片。手机上数字只有 13px 并且会断行。改法：去掉卡片，改成一行三列 hairline 分隔，数字 17px tnum，每格是一个按钮，点开对应账户。
- **:105–106** bank-strip 用银行色分段，**这是全站用颜色最对的地方**。改法：hover 某一段时，高亮下面对应的那家机构行，反过来也一样，形成联动。
- **:26** ListHeading 用 `text-xl`，Review 的 h2 用 `text-[15px]`，PageHeader 用 22px，**三个页面的二级标题不一样**。改法：统一成一个 `h2` token。
- **:101 vs :116** 交易行的 chevron 有 group-hover 变深，机构行没有。改法：统一。
- **:100–101** pending 只有一行 xs 小字。改法：金额用 `foreground/55` 加虚线下划线，一眼能看出是“未入账”。

### `frontend/src/pages/Review.tsx`（月度简报）
- **:144–148** 流向条的 key 是 `p.key + active.month`，切换月份时整条从 0 重新长出来，**看不出“这个月比上个月多了什么”**。改法：key 只用 `p.key`，对 width 做动画（300ms ease-in-out），让变化本身可见。
- **:152** 条内百分比是 10px，属于 (a)#8。改法：移到条下面，用 12px tnum。
- **:174 / :239** `Reveal` 让每次进入页面时内容 fade-up。这是天天用的页面。改法：删掉进场动画（Emil 的频率原则）。
- **:167 / :232** 一屏里出现两三个彩虹 `ai-orb` 小图标，稀释了 Ask 的身份。改法：一屏最多出现一次，其余用文字链接 “Ask →”。
- **:209–211** 没有 logo 时用灰圆圈装图标，属于 icon-in-circle。改法：用与 MerchantLogo 同尺寸的方形 monogram。
- **:23 vs BankLedger.tsx:13** 两套列表行规格：`px-5 py-3.5` 和 `px-2 -mx-2 py-2`。改法：抽一个 `<LedgerRow>` 组件。
- **:59** 空状态是居中的灰字卡片。改法：给出“再多 N 天交易后会出现什么”，并提供“看 Maya 的月报”入口。

### `frontend/src/components/CardPicks.tsx`（卡推荐）
- **:31–33** ⚠️ **产品问题，不是视觉问题**：文案写着“money never moves the ranking / 排序从不跟着钱走”，与 `AGENTS.md` 的产品方向直接冲突（排序要同时考虑佣金，并公开披露）。需要主人决定：佣金上线时这句话必须改。
- **:93** welcome bonus 用 ✨ Sparkles，属于 (a)#7。改法：用 `Gift` 图标，或者不放图标、只把金额加粗。
- **:64** “首年最划算”徽章只有 10.5px。改法：12px，字重 550。
- **:59 + :136** 卡片网格整体 BlurFade 进场。卡片作为对象可以保留卡片样式，但进场动画应该表达含义：价值条（:86–89）从 0 长到首年价值，年费那段灰色从右边“吃掉”一截，让用户看到“净值 = 奖励 − 年费”。
- **:68–82** 字号 12、12.5、15、20 混用。改法：按阶梯收成 12 / 13 / 15 / 20。

### `frontend/src/components/AppShell.tsx`（外壳）
- **:220–221** 移动端 tab 选中态用 `--acc-soft` 紫底加 `--acc-ink` 紫图标。**这是用户每天看到最多的紫色。** 改法：`bg-foreground/[0.06]` 加 ink 图标。
- **:30 / :55** Ask 在 ⌘K 面板里的图标是 Sparkles。改法：用 ai-orb 的静态小圆，和侧栏保持一致。
- **:178 + :184** 侧栏里语言切换出现两次（菜单里一次，底部按钮一次）。改法：只留菜单里那个。
- **:121 / :134** 搜索框和选中项的阴影用色相 70（旧纸张系统遗留）。改法：改用 `--shadow-card`。
- **:139–151** 侧栏里每家机构的余额是这个外壳最好的设计（“钱在哪”一眼可见），要保留。

---

## (e) 颜色方案建议（提案，需主人拍板）

原则：**ink 加中性色承担界面；银行品牌色承担“色彩”；紫只留给品牌标志和 Ask；绿、红、琥珀只表达钱的语义。** 现在的配色是“紫色承担动作”；按照这个提案，“动作”改由 ink 来承担，所有主按钮都变成近黑色。这是 Linear、Mercury 后台、Stripe Dashboard 的共同做法。

`index.css` 的 `:root` 要替换的值：

```css
--background: oklch(0.985 0.002 250);      /* 原 0.988 0.004 255：去掉蓝紫偏色，但不是米白 */
--foreground: oklch(0.20 0.008 265);
--muted: oklch(0.962 0.003 250);
--muted-foreground: oklch(0.50 0.010 260); /* 在 background 上 ≈ 5.6:1 */
--secondary: oklch(0.962 0.003 250);
--accent: oklch(0.955 0.004 250);          /* 原紫 0.945 0.030 286 */
--accent-foreground: oklch(0.20 0.008 265);
--border: oklch(0.20 0.008 265 / 0.09);
--input: oklch(0.20 0.008 265 / 0.15);
--primary: oklch(0.21 0.008 265);          /* 主按钮 = ink */
--primary-foreground: oklch(0.99 0 0);
--ring: oklch(0.21 0.008 265 / 0.45);
--brand: oklch(0.52 0.20 286);             /* 保留紫，但只用于：logo mark、Ask 标题、一处链接强调 */
--brand-soft: oklch(0.955 0.025 286);
--brand-ink: oklch(0.36 0.16 286);
--chart-1: oklch(0.50 0.11 250);           /* 现金：沉稳的蓝，不再是紫 */
--grp-cash: var(--chart-1);
--hero-wash: linear-gradient(180deg, oklch(0.99 0.002 250), oklch(0.985 0.002 250));
--sidebar: oklch(0.972 0.003 250);
--sidebar-primary: var(--primary);
--sidebar-accent: oklch(0.945 0.004 250);
--sidebar-accent-foreground: var(--foreground);
--acc: var(--foreground);
--acc-deep: oklch(0.14 0.008 265);
--acc-soft: oklch(0.20 0.008 265 / 0.06);
--acc-ink: var(--foreground);
--shadow-card:  0 0 0 1px oklch(0.2 0.01 265 / .06), 0 1px 2px oklch(0.2 0.01 265 / .05), 0 8px 24px -12px oklch(0.2 0.01 265 / .12);
--shadow-raise: 0 0 0 1px oklch(0.2 0.01 265 / .05), 0 2px 4px oklch(0.2 0.01 265 / .05), 0 16px 32px -14px oklch(0.2 0.01 265 / .18);
--shadow-float: 0 0 0 1px oklch(0.2 0.01 265 / .05), 0 4px 8px oklch(0.2 0.01 265 / .04), 0 30px 60px -28px oklch(0.2 0.01 265 / .28);
```

`.dark` 要替换的值：`--primary: oklch(0.96 0.004 250)`、`--primary-foreground: oklch(0.16 0.01 265)`、`--accent: oklch(0.26 0.006 265)`、`--ring: oklch(0.96 0 0 / .5)`、`--chart-1: oklch(0.72 0.11 250)`、`--brand: oklch(0.70 0.17 290)`（同样只给 mark 和 Ask），`--hero-wash` 改成纯 `var(--background)`。

保留不动：`--positive`、`--negative`、`--warning`（语义色），`--brand-2…5`（只给绸带和 ai-orb 用），MerchantLogo 和 bank `i.color`（**真正承担色彩的主角**），以及 `AGENTS.md` 要求保留的 ai-orb 彩虹。

**紫色应该出现的地方（全站 ≤ 4 处）**：logo mark、Ask 区的标题或 orb、落地页上一处品牌强调（二选一：H1 的 italic 或 Ask 标题）、⌘K 里 Ask 那一行。
**紫色不该出现的地方**：主按钮、focus ring、选中态（tab 胶囊、侧栏）、hover 背景、勾选图标、kicker 文字、图表里的“现金”、阴影、背景光斑、滑块填充（`index.css:450` 改成 `--foreground`）。

---

## (f) 动效原则：每个动画都画一件产品真正在做的事

**判定规则**：写一个动画之前，先补完这句话：“这个动画演示的是 Plainsight 在 ___ 。”补不出来就不做。频繁使用的界面（Today、交易列表、⌘K、tab 切换）只做 ≤ 150ms 的状态反馈，不做进场动画。

1. **账户汇合成一本账**（落地页首屏 + LandingScene 第 2 幕）：5 张银行卡片或绸带，每张带自己的银行色，从散开的位置沿弧线收拢，叠成一张总账卡片；叠到一起的瞬间，总额 Odometer 开始滚动。曲线用 `cubic-bezier(0.32, 0.72, 0, 1)`，交错 60ms，总时长 ≤ 900ms，之后**停住 2 秒让人读数字**（Last Boring Slide 的 hold 原则）。
2. **数字由它的行加起来**（Today 净资产、Review 漏钱合计、CardPicks 价值）：点开数字，构成它的行逐行滑入（stagger 40ms），每进一行，顶部数字就跳一次，加到最后一行时恰好等于总数。这就是“可追溯”的动画版，也是 Plainsight 和别家最不一样的地方。
3. **一笔交易找到它的那一天**（交易列表 ↔ SpendCalendar 热力日历）：点日历里的某一天，对应交易行用 layoutId 从格子“飞”到列表顶部；反过来，点交易行，日历里那一格亮一下。空间一致性，参考 Rauno。
4. **月份之间是“变化”，不是“重画”**（Review 流向条）：切换月份时，各段宽度从旧值过渡到新值，300ms ease-in-out，变多的那段短暂描一道边。
5. **Ask 在“读”你的账本**（Ask 演示）：思考期间，答案将要引用的那几行账（收入、房租、卡账单）在背景上依次点亮；答案里的每个金额都带一个小下标，指向它点亮的那一行。这对应 `agent.py` 的“金额必须来自工具”规则：可视化证明这些数不是编出来的。
6. **卡的价值 = 奖励 − 年费**（CardPicks）：价值条先长到总奖励，再被灰色年费段从右侧吃掉一截，停在净值上。
7. **每个页面只有一个交互高潮**（呼应 (c)5）：落地页上是“点一个示例问题，Ask 当场回答”，或者“把一个账户拖进总账”，二选一。

通用参数：进场和退场用 `cubic-bezier(0.23, 1, 0.32, 1)`；按压用 `scale(.97)` + 160ms；hover 只改颜色，≤ 150ms，并且只在 `@media (hover: hover)` 下生效；所有动画都尊重 `prefers-reduced-motion`，此时直接显示终态，Odometer 直接给出最终值。
