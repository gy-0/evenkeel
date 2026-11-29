# 去 AI 味行动手册：让 Plainsight 读作「人设计的」

> 2026-11-29 · 研究报告，**只读，不改代码**。
> 目标读者：任何要动 `frontend/` 的 agent。动视觉之前，先读这份。

---

## 一、问题定义：什么是「AI 味」

AI 生成的界面一眼能认出来，不是因为它丑，而是因为它**总是默认成同一套**——白底紫渐变、Inter 字体、圆角卡片九宫格、emoji 当图标、无意义的辉光。Anthropic 自己在官方博客里把这叫做「分布收敛」（distributional convergence）：不给指示时，模型从训练数据的统计重心采样，而训练数据被「安全设计」（"universally inoffensive"的输出）统治，于是「Consequently, anyone who has used Claude to build web interfaces has probably noticed a distinctive aesthetic… purple gradients on white backgrounds, the Inter font, and minimal animations」——这个审美「makes AI-generated interfaces immediately recognizable (and easily dismissible)」。([Anthropic: Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills))

更底层的定义来自 [kill-ai-slop](https://github.com/yetone/kill-ai-slop)（[killaislop.com](https://killaislop.com)，中英日韩四语图鉴，34 条 tells）：**slop 是「决定的缺席」**（"slop is the absence of a decision"）。同一个元素——渐变、衬线、圆角——被有意选择并捍卫时不是 slop；当它是没人选过的默认值时就是。这句话必须刻在脑子里，因为它解释了为什么「再扫一遍正则」不能替代品味：扫描器给出地图，人来裁决。

同质化不是 AI 发明的。Yahoo 的专栏观察到位：互联网在 AI 出现之前就在收敛，AI 是它的「高速复印机」（"The internet was already converging on a single aesthetic before AI arrived, and AI is its high-speed photocopier"）——网络安全公司全是深蓝+电蓝+盾牌，健康品牌全是低饱和大地色+小写 logo。([Yahoo Tech: Everything looks the same. Now what?](https://tech.yahoo.com/ai/articles/everything-looks-same-now-110000122.html)) AI 只是把收敛加速到秒级。所以「去 AI 味」的本质不是「不像 AI」，而是**回到有决定的设计**。

### 经典 AI tells（第一轮，2023–2024 的制服）

蒸馏自 [ifq/anti-ai-slop.md](https://github.com/peixl/ifq-design-skills/blob/main/references/anti-ai-slop.md)、[killaislop.com](https://killaislop.com) 与 Anthropic 博客，共识清单：

| 视觉层 | tell | 为什么被认出 |
|---|---|---|
| 色 | 紫→蓝斜向渐变、白底紫渐变 | Tailwind 模板库的出厂设置 |
| 色 | 渐变色标题字（`bg-clip-text`） | 牺牲可读性换一个每页都有的效果 |
| 色 | 默认语义色拼盘：蓝 info/琥珀 tip/绿 success/红 error | 没人选过的糖果色，与品牌毫无关系 |
| 色 | 同色状态框：红边红字红底半透明 | 红绿灯不是配色 |
| 色 | 氛围渐变：近黑蓝页面+顶部辉光+卡片内渐变 | 「高级暗色」模板，辉光不指向任何东西 |
| 字 | 一句话里挑一个词换成衬线斜体 | 「最病毒式的 AI 标题癖」 |
| 字 | Playfair/Cormorant 大字衬线 hero | 「模型把 premium 等同于 serif」 |
| 字 | 每个版块上方一个 tracking 拉宽的全大写 kicker | 资本化 + 拉宽 = 模板口音 |
| 字 | Inter/Roboto/系统字体当 display 嗓音 | 只能是沉默的 fallback，不是品牌声音 |
| 构 | 同尺寸 icon+标题+一句话卡片九宫格 | 节奏完全均匀 = 没有人排过版 |
| 构 | hero-metric 模板：超大数字+小标签+一排辅助 stats | 2018 年就用烂的 SaaS 套路 |
| 构 | 什么都包卡片、卡里套卡 | 层级靠盒子的套娃，而非空间 |
| 件 | emoji 当图标、✨ 表示「AI」 | 信号过载，装饰不承载意义 |
| 件 | 彩条左边框 callout、彩色光晕状态点 | 装饰没有语义 |
| 件 | 默认 glassmorphism 当卡片语言 | 磨砂玻璃只在真有纵深时成立 |
| 件 | rounded-2xl/rounded-full 万物皆可圆 | 圆角没有体系 |
| 文 | 「不只是 X——更是 Y」「赋能」「无缝」「释放潜能」 | LLM 文案腔（见 [humanizer](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing) 的判据） |
| 动 | bounce/elastic 缓动、万物回弹 | 「feels dated」——玩具感而非工具感 |
| 动 | hover 时放大回弹（springy hover） | 为动而动 |

### 第二轮 tells（2024–2026，「有品味」的新制服）

这是**对 Plainsight 最重要的一节**。killaislop 的 tell 34 直言：被骂出紫渐变之后，模型的「品味新速记」是——奶油纸 + display 衬线 + 一个深 accent + 衬线大字问候语 + 衬线数字 + 每块上一个 kicker，「stamped on any surface regardless of its job」。中文社区管这叫「Studio 风」，英文社区叫 "the editorial dashboard" 或 "Anthropic beige"。**Plainsight 的 ink-on-warm-paper + Instrument Serif 恰好落在这个靶心上。** 这不意味着方向错了——owner 已经定了方向，且方向本身比紫渐变好得多——但它意味着：**我们的差异化不能再靠「纸+衬线」本身，只能靠执行的精度和细节的诚意**。判断标准也随之改变：不是「我们有没有衬线」，而是「衬线在这个位置是不是对的材料」。

killaislop 对 tell 34 的裁决原则值得原文引用："A magazine is read once; a console is scanned all day"（杂志只读一遍，控制台要扫一整天）——所以排版要跟职责走：被扫视的界面用无衬线+等宽对齐数字，display 衬线属于真正编辑性的版面。

---

## 二、艺术指导级产品做对了什么

### Linear：克制即立场

Linear 2026 年 3 月的视觉刷新文章是最好的现代教材。核心原则："Don't compete for attention you haven't earned"——**不要争夺你没赢得的注意力**。他们把侧边栏调暗了几档，让内容区胜出；tab 变小、图标变小、「muted inactive text」；一切的原则是「carefully pruning the product's edges」（[Linear: A calmer interface for a product in motion](https://linear.app/now/behind-the-latest-design-refresh)）。注意他们做了十年的减法，不是加法。

### Mercury / Wise / Stripe / Copilot Money

- Mercury 的签名是「restraint-as-confidence」：冷的近白画布、1px hairline 而非阴影、一个紫蓝色做全部信号，**所有金额一律 tabular-nums**（"nothing decorative, every pixel load-bearing"）。([Mercury design tokens 分析](https://github.com/beefiker/superloopy/blob/main/skills/superloopy-frontend/references/design/mercury.md))
- Stripe Press 是编辑性设计做对的样子：「reads like a hardbound catalogue, not a website」——满版色彩章节、编辑衬线（Ivar）、hairline 分隔线、**零圆角**——像翻一个制作精良的实体物。([Stripe Press teardown](https://pageproofer.com/inspiration/warm-editorial/stripe-press/))
- Wise 2023 品牌焕新（Ragged Edge）：以可访问性为心脏，**一个全系统通用的强烈绿**、超大自信的排版、全球一致的视觉语言，在 B2B 线再调抑扬。([Creative Review](https://www.creativereview.co.uk/wise-rebrand-ragged-edge/) / [Design Week](https://www.designweek.co.uk/ragged-edge-rebrands-wise-platform-to-better-serve-its-b2b-audience/))
- Copilot Money 入围 Apple Design Award，创始人的话值得抄下来："I believe that having a native app makes a difference the moment you start interacting with it"——他们从 UIKit 原生组件出发，「把它们打造成我们想要的样子」，「这是我们大量调整的结果」。([Apple Developer](https://developer.apple.com/articles/copilot-money/)) 对 web 的翻译：用顺手的组件库（shadcn）没问题，但每一个默认样式都要过手。

### 「品味」在操作上是什么

Julie Zhuo 的答案（[Lenny 课笔记](https://raw.githubusercontent.com/NeverSight/skills_feed/refs/heads/main/data/skills-md/refoundai/lenny-skills/product-taste-intuition/SKILL.md)）："The number one advice... is it's just really about observation and it's about curiosity and can start by first observing yourself." 品味不是天赋，是**自我观察的训练**：先注意到自己对产品的反应，再用定性+定量验证。操作上就是：每次打开自家产品时问「这一秒我觉得它廉价还是可信，具体是哪个像素造成的」。

Rauno Freiberg（Linear/Vercel 的 staff design engineer）的方法论更直接（[UX Tools: Your UI needs more Walt Disney](https://www.uxtools.co/blog/your-ui-needs-more-walt-disney)）：他**从不在设计工具里做交互设计**。"If you have an idea for a chair, you don't just draw pictures—you build prototypes out of wood or plaster." 他管这叫 working with the material：Web 的材料是浏览器，手感只能在真实 DOM、真实事件、真实指针速度下调出来。这解释了为什么 AI 味的界面「缩略图里像设计了，一上手就散架」——它只被看过，没被用过。Rauno 的另一条主线：**robustness**——交互在快速连点、中途打断、慢网络、边角数据下都不破，才是「oh damn」和「good」的分水岭。

### 动效：便宜的动 vs 贵的动

Emil Kowalski（Linear，Sonner/Vaul 作者）的判断框架（[笔记整理](https://raw.githubusercontent.com/kylezantos/design-motion-principles/HEAD/skills/design-motion-principles/references/emil-kowalski.md)）：

1. **先问「这里该不该动」**（"Should this animate at all?"）。频率决定一切：每月一次的交互可以有 delight；每天上百次的工具最好零动画（Raycast 是教科书：高频工具的用户「don't expect to be delighted」）。
2. **快是不可妥协的**：UI 动画一般 <300ms，180ms 比 400ms 感觉快得多。
3. **缓动是最重要的变量**："Easing is the most important part of any animation. It can make a bad animation feel great." 内置 `ease` 太软，bounce/elastic 显廉价。
4. **起点要有出处**：下拉从触发点展开，不从中心凭空冒出来。
5. **可打断**：快速连点时动画要融合而非排队。「real life 里没有突然停下的东西，它们先减速」（Vaul 阻尼近边界）。
6. 目标是不可见的质量："users shouldn't notice polished interactions, they should just feel right."

**便宜的动**=为了显得 premium 而加的动（满屏 hover 回弹、入场什么都飞一遍、infinite 旋转的辉光）；**贵的动**=有出处的、快的、可打断的、帮助理解状态迁移的动。

### 色彩工艺

- 所有灰都有温度。colorarchive 的判断方法：把灰放到纯白旁边，偏黄/褐是暖灰，偏蓝是冷灰；**暖灰配暖 accent，冷灰配冷 accent，混着用是「没决定」最隐蔽的表现**。([colorarchive: warm vs cool gray](https://colorarchive.org/guides/typography-gray-color-guide/)) 这正是 Plainsight 目前最大的暗伤（见下）。
- 成熟产品用「tinted neutrals + 一个 ≤10% 的自信 accent」（impeccable 的 Restrained 档）；关键纪律是 accent 有且仅有一个色相家族，语义色从自己的色板里长出来，而不是框架默认彩虹。([impeccable 反模式综述](https://github.com/az9713/impeccable-tutorial))
- 不要纯黑纯白：中性色向品牌色相微偏（chroma 0.005–0.01 就够）。([ifq/anti-ai-slop](https://github.com/peixl/ifq-design-skills/blob/main/references/anti-ai-slop.md))——Plainsight 的 warm paper 色板在 chroma 上是做对了的。

### 数字与排版（fintech 专项）

- 被扫视的金融数字要 **tabular lining figures**，对齐列才能竖着扫（Mercury 全线 tabular-nums；Morningstar 的定制字体以「distinct numerals, designed for tabular embeddings」为卖点——[Lineto](https://direct.lineto.com/bespoke/morningstar)）。
- Display 衬线的 proportional oldstyle 数字是**散文数字**：单个 hero 数字（$1,412 这一个数字，作为戏剧主角）可以衬线；**表里、列表里、并列比较里的数字必须 tabular sans**。（killaislop tell 34 的原文警告："display serifs with proportional oldstyle figures are prose type — the numerals you can't scan down a column"）
- 字号层级要敢于拉开：Anthropic 的博客观察到，给模型「size jumps of 3x+, not 1.5x」这种明确指令后排版显著改善——人排版靠对比度，AI 排版靠均匀的中间值。([Anthropic](https://claude.com/blog/improving-frontend-design-through-skills))

### 「人做的」信号清单

从各来源蒸馏出的正向信号（不是删什么，而是有什么）：

1. **意图性的不对称与破格**：一两个元素越过网格线（ifq：「网格之外要留破格」）。Plainsight 落地页的双列非等宽网格已经有一些。
2. **节奏的不规则**：每个 section 用不同密度，而不是同 padding 同卡片同间距复读。
3. **hairline 而非阴影**、留白而非盒子：嵌套卡片永远是错的，层级用空间与细线解决。
4. **具体胜于有力**（copy）：真实数字、真实名词、真实限制（「64 张卡」「美国和加拿大」「年费 $95」）比任何形容词都有说服力。
5. **方言细节**（vernacular）：行业自己的物件——银行的拉丝金属卡面、账单的穿孔边、电报体的等宽数字——一个就够，但要真。
6. **材料的一致性**：一个产品世界里，纸张是纸张、墨是墨、金属是金属；不允许廉价塑料混进来。
7. **一个被反复打磨的主角元素**：Linear 的光标、Raycast 的搜索框、Copilot Money 的图表。Plainsight 的候选：那个数字本身（odometer），和 Ask 的 orb。
8. **克制的徽标学**：Lucide 图标 stroke width 一致、尺寸一致、彩色只在其语义要求处出现。

---

## 三、Plainsight 现状审计：哪些元素在发出 AI 味

先说结论：**方向和骨架是人的，但有一小撮「借来的装饰」和「没清干净的默认色」在漏 AI 味**。逐条列出，每条给出文件级修法。严重度从高到低。

### 🔴 P0 · 直接发出 AI 味的元素

**1. `.ai-orb` 的彩虹 = Tailwind 默认糖果色环**
`frontend/src/index.css:264-291`。conic 渐变的六色是 `#34d399 #60a5fa #a78bfa #f472b6 #fbbf24`——emerald-400/blue-400/violet-400/pink-400/amber-400，**这就是 Tailwind 默认色板原样排成一圈**，也正是 ChatGPT/Gemini/Copilot 式「AI orb」的通用制服（中文媒体早已把「AI 炫彩 orb」当作设计 cliché 讨论：「AI 产品越来越多……怎么用设计传达产品在跟 AI 交互」[极客公园](https://mp.weixin.qq.com/s?__biz=MjgzMTAwODI0MA==&mid=2652352934&idx=1&sn=d745991f921ac285a0b5d2c397529e72&poc_token=HDS87GqjKG-uNOiUiPpbTnaYUB-q_xSLrJKpMvsf)）。**Fix**：orb 的概念保留（owner 决定它是唯一的彩色物件），但颜色必须**定制**：把这六色换成自己调的、色相更少、更「油墨/宝石」的一组（例如以 chart 色板的 oklch 值为起点去饱和 10–15%、统一亮度），并在代码里注释出处。附带：`box-shadow` 里的 `rgba(7,31,56,.24)` 是蓝黑色——在暖纸世界里是冷色污染，改为 ink 色系透明黑。

**2. 思考中的光晕 + aurora = 「meaningless glow」教科书案例**
`index.css` `.ai-orb.is-thinking::before`（inset -6px、blur 10px、opacity .7 的彩色外发光）和 `.ask-aurora`（blur 70px 的彩虹雾铺满整张卡）。killaislop tell 06 的判词原文：「The glow and surface gradients carry no information」。**Fix**：思考状态用**速度与形变**表达（现在已经有 spin+breathe，足够了），删掉外层彩色光晕；aurora 保留也只留一层极淡的、单色（取 chart-1 一色）且明确「指向输入框」的渐变，或干脆删除——`is-thinking` 的 1.1s 快旋本身已经传达工作状态。**收益：删掉的代码比加的多，这本身就是最反 AI 味的动作。**

**3. HeroAccounts 的假「live」绿点 ping**
`frontend/src/components/HeroAccounts.tsx`（landing hero 卡片头部）：`animate-ping rounded-full bg-positive/50` + 绿点。这是一个明确标注为 example 的静态演示数据，却长着「实时同步中」的呼吸灯——装饰撒谎了。killaislop tell 16 修法原文：「flat dot + a word; no halo」。**Fix**：删掉 ping 动画；如果需要语义，换成一行真话文字（Example data · demo 之类，配合已有的 `c.today`/`example` 标签）。

**4. 阴影令牌是 Stripe 的冷蓝黑**
`index.css:99-100`：`--shadow-float: 0 27px 40px -27px rgba(50,50,93,.25)…`、`--shadow-raise: … rgba(50,50,93,.18)…`。`rgba(50,50,93)` 是 stripe.com 的标志性蓝黑（#32325D），**在暖纸色系里，这个阴影本身是冷紫色的**——暖纸上的影子应该偏褐（暖灰的黑），不是偏蓝。**Fix**：换成 `oklch(0.2 0.006 70 / alpha)` 派生的墨色透明（与 `--shadow-card` 的做法一致，后者已经是对的）。这是一行令牌改动，全站受益。

**5. `--grp-other: #94a3b8` 冷蓝灰混进暖色系统**
`index.css:114`。注释写着 deliberate neutral，但 `#94a3b8` 是 Tailwind slate-400——蓝灰，而整条 neutral 轴是 hue 70–80 的暖灰。账户分组、分类条形图里它会以「冷补丁」的形式出现。**Fix**：换成 `oklch(0.72 0.01 75)` 量级的暖灰。

**6. `--color-emerald-*` 一整套旧令牌残留 + 使用点语义混乱**
`index.css:101-112` 定义了完整 emerald 阶梯（上一版绿系统的化石）。现存使用点：`::selection` 用 emerald-200（dark 用 emerald-300）——文字选中的高亮不是「钱进账」，违反了 owner 定的色彩语义；`components/Today.tsx:133` 的 sparkline `stroke="var(--color-emerald-500)"`（且写法有 bug：内联 style 覆盖了前面的 stroke 属性）；`ShareCardDialog` 多处 emerald-300/400/700 accent。**Fix**：selection 改 ink 系（例如 `foreground` 15% 透明）或暖灰；Today sparkline 用 `--ribbon-line`（已定义为 chart-1）；ShareCard 是外发物料可另行裁决，但至少 dark emerald 改成与 aurora 协调的定制色。最后删除整套 emerald 令牌。

### 🟡 P1 · 读作「借来的」、需要 Plainsight 化

**7. 落地页排版骨架是 Stripe 2019–2024 的口音**
`pages/Welcome.tsx`：斜向 WebGL silk ribbon + 32px/64px 漂浮投影卡片（HeroAccounts 的阴影写法 `0_32px_64px_-24px` 即 Stripe 大软影）+ 「sticky nav + backdrop-blur-xl + 大衬线标题」的组合。代码注释坦承「after the technique behind Stripe's hero wave」。好在 ribbon 的配色已经是纸色 satin——这个转化做对了；**但信息架构的英雄视效仍让人第一联想到 Stripe**。**Fix（渐进，非必须立刻）**：(a) ribbon 的行为差异化——让它响应滚动或指针的程度更深、节奏更慢，成为「纸在光里翻动」而非「缎带飘过」；(b) hero 卡片阴影随 P0-4 换墨色后，Stripe 感会自然减半；(c) 长期可考虑把 hero 主角从产品卡片换成「那个数字」本身的排版戏剧（odometer 已经在 App 内是签名元素，landing 反而是它最少出现的地方）。

**8. `EASE_OUT` 与注释不符，且全局曲线统一但时长失控**
`lib/motion.ts` 与 `index.css:98`：`--ease-out: cubic-bezier(.25,1,.5,1)`（无回弹，正确），但 `index.css:225-226` 的注释还在讲「Plaid's primary is a soft spring cubic-bezier(.23,1.2,.32,1)」——注释描述的是已经删掉的旧曲线，误导后来者把回弹加回来。**Fix**：改写注释，明说「无回弹是有意决定；overshoot 属于玩具感」。另外抽查：`.reveal` 用 0.7s、cushion 进度条 0.9s、分段条 0.8s+stagger——入场动画普遍超出 Emil 的 <300ms 预算。对**用户每天看的仪表盘**，这些每次进 Today 都重放的动画应压缩到 300–450ms 以内；首次才见的 reveal 可以保留 700ms。BlurFade 默认 0.3s 是对的，用它的地方没问题。

**9. `Today.tsx` sparkline 的 stroke 写法 bug**
`components/Today.tsx:133`：`stroke` 属性写了 `var(--color-emerald-500)`，又用内联 `style={{ stroke: "var(--ribbon-line, #10b981)" }}` 覆盖——属性是死代码，fallback `#10b981` 是 Tailwind emerald-500（系统外颜色）。**Fix**：删掉冗余属性，fallback 改成 `var(--chart-1)`。

**10. CardVersus 残留全大写 tracking 标签**
`pages/CardVersus.tsx:126-127`：`text-[11.5px] font-semibold uppercase tracking-wide`——AGENTS.md 明文规定「No ALL-CAPS tracked 'AI-looking' labels」，这是漏网之鱼。中文环境 uppercase 无效但对英文用户是模板口音。**Fix**：去掉 uppercase/tracking-wide，靠字重与颜色分层（与其它页面的 caption 处理一致）。

### 🟢 P2 · 执行精度问题（不修也行，修了更像人）

**11. serif 数字的分工需要一次裁决**
现状：`@utility figure`（大数字主角）= Instrument Serif + tabular-nums；`.tnum`（小数字）= Geist tabular。这个二分本身有品——单个戏剧数字衬线、扫视数字无衬线，符合「type follows the job」。**但有两个漏洞**：(a) `Ask.tsx:343` 目标金额用 `tnum font-display` 混排；(b) 中文环境下 `.lang-zh .tnum.font-display` 强制回 serif，而 Songti SC/STSong 的数字是 proportional，**Windows 上无 Songti 会直接掉进 sans fallback**——中英数字字形在不同平台不可控。**Fix**：给 serif 数字的使用立一条一句话规矩写进 index.css 注释：「serif 数字只用于**单独出现**的 hero 数字；凡并列、成列、成表，一律 Geist tabular」，并审计 `font-display + tnum` 的混用点。

**12. `kicker` 工具的语义已经做对了，但要防扩散**
`index.css:302` 的 kicker 是 13px/muted/无 tracking——**正确地避开了全大写 kicker tell**；`Home.tsx:63` 的用法（日期·问候·名字）是安静元数据，正确。风险在公共 SEO 页面：`CardBest.tsx:98`「computed with real rules」、`CardVersus.tsx:90`「Compared honestly · no placement fees」这类 kicker 内容是营销主张，不是元数据——它们该长成正文副标题，不该戴元数据的帽子。**Fix**：公开页的「主张句」改用正文尺寸副标题；kicker 留给日期、类别、状态。

**13. `Ask` 的 Plus gate 文案与 gate 函数脱节**
`Ask.tsx:394` 硬编码「24 个月推演引擎是 Plus 的一部分」——plus_gate 是参数化的，文案却只认一个 feature，第二个 gate 落地时就会出现文案撒谎。**Fix**（非视觉但是「具体胜于有力」原则）：按 `plus_gate` 值映射文案。

**14. landing 大标题行高不一 + 中文换行 hack**
`Welcome.tsx:91`：`!leading-[1.02]`（en）/`!leading-[1.18]`（zh）的 important 行高与中文按逗号切 `inline-block` 的换行 hack——功能正确，但 `!` important 在 Tailwind 里是「和系统打架」的味道，两处 `text-[44px]/sm:text-[80px]` 与 `text-[38px]/sm:text-[60px]` 的中英阶梯也不一致。**Fix**：把 display 字号阶梯收敛成 token（例如 `.display-hero` 一个 utility 管两种语言），中英差异用 `.lang-zh` 覆写，与已有的 zh 字体覆写同机制。这不算 AI 味，但「system 里有补丁」是人手不足的印记——恰好我们是 AI 在维护，更该消掉。

**15. `MerchantLogo` 之外的 icon 纪律整体良好，但 `Sparkles` 被滥用于「钱」语义**
`CardPicks.tsx` 开卡奖励用 `<Sparkles>`、`AppShell.tsx` Ask 导航也用 Sparkles——后者正确（Ask=AI），前者是「welcome bonus」，不是 AI 功能，Sparkles 在 2024–2026 已经固化为「AI 功能」的行业符号，用在钱上会混淆语义。**Fix**：开卡奖励换 `Gift` 或纯文字金额前置。

**16. `--grp-*` 的 fallback 色是 Tailwind 默认彩虹**
`pages/Accounts.tsx:26-27`：`var(--grp-cash, #10b981)`、`var(--grp-inv, #0ea5a8)`、`var(--grp-credit, #f59e0b)`、`var(--grp-loans, #ef4444)`——fallback 永远不会生效（令牌已定），但它们把「emerald-500/teal-500/amber-500/red-500」这四个 Tailwind 默认色以幽灵形式留在代码里，误导后来的复制粘贴。**Fix**：删 fallback 或对齐 chart 色板的 oklch。

### ✅ 已经做对的（不要动，写进制度防止回退）

- **暖纸 + 墨色 + 无 accent 彩色 UI**：色相纪律比 Mercury 还严；`--acc*` 全部解析为 ink 的做法是一步妙棋——名字保留、语义收敛。
- **`shadow-card` 的 ring+tight shadow 写法**（`index.css`）：hairline 优先、阴影收紧，是 Mercury/Linear 式深度观。
- **kicker utility 本身**（无大写无 tracking）：正确避开 tell 10。
- **SilkRibbon 的纸色化**：把借来的技术翻译成了自己的材料——「a sheet of paper turning in the light」这句注释本身就是设计意图的范本，每个视觉元素都该有这样一句话。
- **BlurFade 的修正**：注释明确记录了为什么去掉 blur pass（remount 闪烁）——这是「被用过的设计」的证据，是反 AI 味最硬的东西。
- **motion 单一曲线、reduced-motion 全覆盖、focus-visible 实线 ink 描边**：纪律完整。
- **`copy.ts` 的文案**：「Every line is worked out by code」「Read-only」「批卡和具体条款以发卡行为准」——具体、克制、有法律感的诚实，是人写的味道。保持。
- **TiltCard 拉丝金属卡面**：vernacular detail 的正例——金融产品的物件感。
- **英中双语排版基建**（`.lang-zh` 覆写链、Songti/Noto Serif 回退链）：已经超出绝大多数双语产品。

---

## 四、行动清单（按 ROI 排序）

| # | 改动 | 文件 | 性质 | 预估 |
|---|---|---|---|---|
| 1 | orb 六色换成自调油墨色 + 阴影换墨色 | `index.css` | 删+改几行令牌 | 半小时，收益最大 |
| 2 | 删 `is-thinking` 彩色光晕，aurora 删除或单淡化 | `index.css`, `Ask.tsx`, `AskDemo.tsx` | 纯删除 | 半小时 |
| 3 | 删 hero 假 ping 绿灯 | `HeroAccounts.tsx` | 纯删除 | 5 分钟 |
| 4 | shadow-float/raise 换墨色透明 | `index.css` | 两行令牌 | 5 分钟，全站受益 |
| 5 | `--grp-other` 换暖灰；删 emerald 令牌并清理 5 个使用点 | `index.css`, `Today.tsx`, `ShareCardDialog.tsx` | 令牌收敛 | 1 小时 |
| 6 | CardVersus 去 uppercase | `pages/CardVersus.tsx` | 一行 | 5 分钟 |
| 7 | 入场动画压缩到 ≤450ms（每日看的面），首见 reveal 保留 | `index.css`, `SafeHero.tsx` | 时长审计 | 1 小时 |
| 8 | serif/sans 数字分工写进注释并审计 `font-display+tnum` 混用 | `index.css`, `Ask.tsx` 等 | 制度+抽查 | 1 小时 |
| 9 | 公开页营销句从 kicker 改副标题 | `CardBest/CardVersus/CardDetail/CardMatch` | 语义归位 | 半小时 |
| 10 | 修注释（EASE_OUT 不再 spring）；Today sparkline 清理 | `lib/motion.ts`, `index.css`, `Today.tsx` | 文档诚实 | 15 分钟 |
| 11 | Sparkles 在开卡奖励处换 Gift | `CardPicks.tsx` | 语义 | 5 分钟 |
| 12 | display 字号阶梯 token 化 | `Welcome.tsx`, `index.css` | 收敛 | 1 小时 |
| 13 | （长期）ribbon 交互差异化 / hero 主角换成数字本身 | `SilkRibbon.tsx`, `Welcome.tsx` | 艺术指导 | 需要设计讨论 |

**总原则（写进每次动手前的自检）：**

1. 每个视觉选择能一句话解释。解释不了的，删。
2. 一个 accent 一种声音；彩色只属于数据和那个 orb。
3. 层级来自尺度与空间，不靠给词染色。
4. 先减后加。
5. 文案具体胜过有力。
6. 装饰必须承载意义——图标、徽章、光晕都是信号。
7. 动的预算按使用频率分配：Today 是每天要看的面，它的动画就该快到几乎看不见。
8. 加任何东西之前问：这是 Plainsight 的材料（纸、墨、金属、数据色），还是互联网借来的塑料？

---

## 参考来源

1. Anthropic — [Improving frontend design through Skills](https://claude.com/blog/improving-frontend-design-through-skills)（分布收敛；「purple gradients on white backgrounds, the Inter font」的官方承认；typography 指令实验）
2. yetone — [kill-ai-slop](https://github.com/yetone/kill-ai-slop) / [killaislop.com](https://killaislop.com)（34 tells 图鉴，含 tell 34「editorial dashboard」第二浪潮）
3. ifq — [anti-ai-slop.md](https://github.com/peixl/ifq-design-skills/blob/main/references/anti-ai-slop.md)（中文蒸馏，绝对禁止清单、字体双轨、颜色 commit 分级、motion/copy 反 slop、pre-flight 自检）
4. Linear — [A calmer interface for a product in motion](https://linear.app/now/behind-the-latest-design-refresh)（"Don't compete for attention you haven't earned"）
5. Yahoo Tech — [Everything looks the same. Now what?](https://tech.yahoo.com/ai/articles/everything-looks-same-now-110000122.html)（同质化早于 AI；AI 是高速复印机）
6. UX Tools — [Your UI needs more Walt Disney](https://www.uxtools.co/blog/your-ui-needs-more-walt-disney)（Rauno Freiberg：working with the material、robustness）
7. Emil Kowalski 动画原则笔记 — [design-motion-principles](https://raw.githubusercontent.com/kylezantos/design-motion-principles/HEAD/skills/design-motion-principles/references/emil-kowalski.md)（频率规则、<300ms、缓动至上、起点意识、可打断）
8. impeccable — [反模式综述（fork 文档）](https://github.com/az9713/impeccable-tutorial)（禁 Inter 系 display、禁灰字上彩底、禁纯黑灰、禁嵌套卡、禁 bounce easing）
9. Mercury 设计令牌分析 — [superloopy/mercury.md](https://github.com/beefiker/superloopy/blob/main/skills/superloopy-frontend/references/design/mercury.md)（hairline over shadow；金额一律 tabular-nums；restraint-as-confidence）
10. Stripe Press 设计拆解 — [PageProofer](https://pageproofer.com/inspiration/warm-editorial/stripe-press/)（编辑性设计做对的样本：hairline、零圆角、材料感）
11. Wise 品牌焕新 — [Creative Review](https://www.creativereview.co.uk/wise-rebrand-ragged-edge/) / [Design Week](https://www.designweek.co.uk/ragged-edge-rebrands-wise-platform-to-better-serve-its-b2b-audience/)（一个强绿贯穿；可访问性为心脏）
12. Apple Developer — [Copilot Money 与 Swift Charts](https://developer.apple.com/articles/copilot-money/)（「native 从你开始交互的一刻就有差别」；把系统组件打造成自己的样子）
13. colorarchive — [Warm gray vs cool gray](https://colorarchive.org/guides/typography-gray-color-guide/)（灰的温度决定全系统配色一致性）
14. Lineto — [Morningstar 定制字体](https://direct.lineto.com/bespoke/morningstar)（金融数字的 tabular 设计是字体级工程）
15. Julie Zhuo 论品味 — [Lenny 课笔记](https://raw.githubusercontent.com/NeverSight/skills_feed/refs/heads/main/data/skills-md/refoundai/lenny-skills/product-taste-intuition/SKILL.md)（品味=自我观察的训练）
16. Nielsen Norman Group — [Visual design 专题](https://www.nngroup.com/topic/visual-design/)（scale/hierarchy/contrast 的可用性基础；dashboard 数据可视化的 preattentive 原则）
17. 极客公园 — [苹果的新 Siri 为什么要这样设计](https://mp.weixin.qq.com/s?__biz=MjgzMTAwODI0MA==&mid=2652352934&idx=1&sn=d745991f921ac285a0b5d2c397529e72&poc_token=HDS87GqjKG-uNOiUiPpbTnaYUB-q_xSLrJKpMvsf)（AI 炫彩 orb 作为行业 cliché 的演变）
18. Wikipedia — [Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing)（文案层 AI 腔判据；配合 humanizer 思路使用）
