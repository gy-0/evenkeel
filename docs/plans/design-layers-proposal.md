# 规划（Plan）分层与视觉吸引力诊断报告

> 性质：纯分析报告，不含任何源码改动。2026-11-30 起，其中关于 11-28 视觉方向“已定”的说法失效：视觉方向待源重新拍板，本文只作信息架构与交互参考。
> 方法：Playwright 真实访问线上 demo 家庭（`?demo=diego`），桌面 1440×900 与移动 390×844 双端逐屏截图 + 交互探针（点开 move、添加目标、点选情景），并通读 `Plan.tsx`、`Planner.tsx`、`AppShell.tsx`、`Goals.tsx`、`CreditHealth.tsx`、`CardPicks.tsx`、`ActionPlanCard.tsx`、`SafeHero.tsx`、`UtilizationArc.tsx` 全部相关源码。
> 证据截图归档在 `docs/plans/design-review-shots/`（本报告内相对引用）。

---

## 0. 一句话结论

**老板的判断完全成立，而且比"没有层次、没有颜色"更深一层：Plan 的问题不是风格问题，是信息架构问题。** 7 个平级标签里混着三种性质完全不同的东西——设置项（安全垫/税）、赚钱建议（全部建议/卡优惠）、模拟工具（还债/假如）——它们被一视同仁地平铺，默认着陆页落在最枯燥的那个上；而"数据可以用彩色"这条 11-28 当时采用的设计许可，在 Plan 区几乎完全没有被执行：Today 页绚烂的多色现金分割条，走进 Plan 就褪色成黑色滑杆、黑色曲线、黑色圆环。Credit 视图证明这套设计语言做得到引人入胜——只是它只在 Plan 的 1/7 里发生了。

---

## 1. IA 诊断：7 个标签到底出了什么问题

### 1.1 现状清单与"性质解剖"

| 标签 | 实际内容 | 性质 | 问题 |
|---|---|---|---|
| 卡优惠 cards | CardMoments + CardPicks，带 Apply 按钮 | **商业变现** | 排第一位——用户进"规划"第一眼看到的是广告位，而且它是唯一不产生规划的视图 |
| 安全垫与税 cushion | 两个月数滑杆 + 自雇税开关 + 算式卡 | **设置/配置** | 这是"参数页"，不是"规划页"；却被设为默认着陆页（`LEGACY.plan = "plan/cushion"`） |
| 信用 credit | 利用率仪表盘、金属卡、下一步行动 | **状态+行动** | 全 Plan 最生动的屏，埋在第 3 位 |
| 目标 goals | 预算环 + 快速建议 | **行动跟踪** | 名字抽象；空态几乎是张白纸 |
| 还债与闲钱 debt | 闲钱雷达 + 还债模拟器 | **模拟工具** | 一个标签里塞了两个互不相关的工具，只因它们共用 `Planner.tsx` |
| 假如 whatif | 24 个月人生情景沙盘（Plus 门槛） | **模拟工具** | 付费墙和普通功能平级排列；与 debt 同为模拟器却分居两个标签 |
| 全部建议 moves | 按年收益排序的行动清单 | **行动（核心！）** | 全产品最有价值的内容，排在**最后一位**，手机上完全不可见 |

### 1.2 三个结构性病症

**病症一：没有叙事顺序，只有目录堆叠。** 7 个标签的排序既不是按用户旅程（现状→行动→未来），也不是按价值，而是按功能开发顺序。用户进 Plan 没有一个"从这里开始"的入口叙事——`PageHeader` 在 Money/Plan 内部甚至是 `sr-only` 的，每个视图打开就是零件本身。对比 Today 页："Sunday, November 29 · Good evening, Diego" + 一个巨人号数字 + "Needs you 3"——有问候、有主角、有悬念。Plan 里一样都没有。

**病症二：同一件事在三个标签里重复出现，互相抢戏。** "还车贷最划算"同时出现在：全部建议（$872/yr）、还债模拟器（还清顺序第 3 位）、信用（下一步行动）。"把闲钱挪去高息"同时出现在全部建议（$239/yr）和闲钱雷达。这不是冗余设计，是**没有单一事实出口**——用户无法回答"我到底该先干什么"。

**病症三：图标与命名失效。** 两张 `CreditCard`（cards 和 credit）、两个 `Compass`（侧边栏 Plan 和 whatif）、两个 `Landmark`（debt 和 Money/accounts）。标签语义也彼此侵蚀："Credit"和"Card offers"在用户心智里是同一件事；"Debt & idle cash"这个名字本身就承认了它是两个硬凑的功能。

**移动端证据**（`mob-en-plan-default.png`）：7 项标签在 390px 下溢出横滚，短标签版把 "Card offers" 截成 "Cards"、把 "What if…" 和 "All moves" 彻底挤出屏幕——**全产品最有价值的两个视图在手机上不存在**。且横滚条没有任何渐隐或箭头提示可滚动。

### 1.3 竞品怎么组织"规划"这一层

（外部资料，仅作参照；按 AGENTS.md 不上公开页面）

- **Monarch**：以"实体"为一等公民——Goals、Accounts、Budgets、Recurring 各自是独立对象页，建议收敛成**一条** Advice feed（"one feed"），而不是按功能切碎成七个标签。核心模式：**对象优先，建议聚合**。参考：[Monarch Money 官网](https://www.monarchmoney.com/)、[Business Insider 评测](https://www.businessinsider.com/personal-finance/banking/monarch-money-review#1)
- **Copilot Money**：靠视觉参与度取胜——分类彩色编码、emoji、预算进度条用颜色表达状态；一切分析附着在具体实体上。核心模式：**颜色承载状态，而不是装饰**。参考：[Copilot Money FAQ](https://www.copilot.money/faq)
- **Cleo**：叙事驱动、一次只给一件事、用人话和玩笑包裹（"sassy big sister"），专攻低金融素养年轻人。核心模式：**你不是在看报表，你在听一个懂你的人说话**。参考：[Inc. 报道](https://www.inc.com/ben-sherry/why-this-company-hires-comedy-writers-to-craft-an-edgy-ai-budget-assistant/91194888)

三者的交集，恰好是 Plainsight 缺的三件事：**一个聚合的行动出口、用颜色表达状态、面向"人"而非面向"功能"的叙事**。

### 1.4 重构方案：7 → 3，按"时间叙事"组织

我的意见很鲜明：**不要修修补补，把 7 个标签砍成 3 个，按普通人理解钱的自然顺序组织——现在怎么办、进展怎么样、将来会怎样。**

```
现在怎么办  Do now      ← 默认着陆页
├─ 全部建议（hero：年度总影响金额 + 前 2-3 条）
├─ 卡优惠 → 不再是标签，降级为 moves 里 card_switch 类建议的目的地，
│            或保留为 moves 页内的一个 section（"用对卡"）
└─ 信用里的 "What to do next" 行动列表也汇入此处（或双向链接）

进展怎么样  On track
├─ 目标（预算环）
├─ 信用体检（仪表盘、金属卡——这屏已经很好，原样搬入）
└─ 卡优惠如保留独立 section 也可放这里（"信用"与"用卡"本就是一件事）

将来会怎样  What if
├─ 还债与闲钱模拟器
├─ 24 个月人生沙盘（Plus 门槛原样保留）
└─ 安全垫与税 → 不再是标签，降级为"假如"页底部的"你的假设"设置区，
   以及 Today/SafeHero 拆分面板里的编辑入口（它本来就是 safe 计算的参数）
```

理由逐条：

1. **"现在怎么办"做默认页**——moves 是全产品唯一回答"so what"的内容，年影响 $1,714 这个数字应该成为 Plan 的门脸，正如 $5,391 是 Today 的门脸。这也顺势解决了"卡优惠第一"的变现气味：商业内容退居到由真实数据触发的建议后面。
2. **"进展怎么样"把状态和里程碑收拢**——目标环和信用仪表盘都是"做得好不好"的回答，视觉上都已经是环/弧/卡的图形语言，放在一起互相抬轿。
3. **"将来会怎样"把两个模拟器团圆**——还债模拟和人生沙盘本来就是同一件事的两个尺度，滑杆语言一致；Plus 门槛放在这里也不再突兀（整个视图本来就是"探索"性质）。
4. **"安全垫与税"降级为设置**——它从来不是一个"视图"，它是 `safe.py` 的两个参数。参数应该住在它们影响的东西旁边（Today 的拆分面板、"假如"的基线区），而不是冒充一页内容。这一刀砍掉了全 Plan 最"税务表格"的一屏。
5. **移动端直接得救**：3 个标签在 390px 下完整可见，不再需要横滚，不需要短标签降级。
6. **单页滚动是更激进的备选**：moves 页其实可以做成"今日行动"式的连贯滚动叙事（总影响 → 前两条建议 → 各 section 预览卡）。如果将来想再砍，3 个标签可以塌缩成 1 页 + 锚点。我不建议一步到位，先 7→3。

兼容性成本很低：`route()`/`LEGACY` 已有一层旧 id 映射（`AppShell.tsx:63-66`），把 `plan/cards`、`plan/cushion` 等旧链接重定向到新视图即可，书签和 ⌘K 不断链。

---

## 2. 逐屏视觉审计：哪里"太书卷气"，具体怎么改

总规律先说透：**Today 页已经在用 owner 批准的彩色数据语言**——`SafeHero` 的现金分割条用了 `--chart-1/2/3/5`、Needs you 里 +$60/yr 用红、$872/yr 用绿（`desk-en-home.png`）。**而 Plan 区像没收到这份许可**：滑杆填充是纯黑、图表主线是纯黑、目标环"正常"状态是纯黑。这不是设计克制，是执行遗漏。

### 2.1 卡优惠（cards）— 证据：`desk-en-plan-cards-full.png` / `mob-en-plan-cards.png`

**现状**：一堵文本墙。每张卡一行，差异全靠读。+$1,749 与 +$1,190 的差别只是一个稍大的数字，没有任何图形对比。最有戏剧性的事实——"你每年在桌上白留 $744"——只是正文里的一句灰色小字。"welcome bonus ≈ $1,050 (spend $4,000 in 3 mo — your pace reaches it)" 这句本来很有说服力的话埋在第三行小字里。移动端更糟：段落嵌段落，价格藏在文堆里。

**低素养用户视角**：不读。一眼扫过去全是字，直接划走。

**具体升级**（全部在现有设计系统内）：
1. 把"leaves about $744 a year on the table"提升为本屏 hero：`figure` 大数字 + 一句话。钱被浪费是唯一该用 `--warning` 琥珀色小号强调的。
2. 每张卡的 `value_year1_cents` 右侧加一条**按最大值归一的水平条**（`--chart-1`），第一名视觉上一眼最长——比较关系从"读出来"变成"看出来"。这与 Today 页分类条完全同语言。
3. 最佳卡给 TiltCard 金属卡待遇（资产已经在 `components/fx/TiltCard.tsx`，信用页在用），welcome bonus 进度画成"你还差多少"的小进度条。
4. "5 more cards"折叠保持，但首屏 4 张卡的行高压缩——现在每行 4 行文本，至少砍掉 reason/issuer 其中一行的视觉权重。

### 2.2 安全垫与税（cushion）— 证据：`desk-en-plan-default.png` / `mob-en-plan-default.png`

**现状**：全产品最"税务局表格"的一屏。黑滑杆 + 开关 + 算式卡，右侧算式卡（cash − bills − taxes − cushion = safe）是完全无色的纯文本账本。**讽刺的是：同一个数据在 Today 页的 SafeHero 里是彩色的分割条，在这里是黑白算式。** 两张卡讲同一件事，却一个绚烂一个素净。移动端首屏两行大段落文字（"How many months of essentials (rent, utilities, insurance, groceries, transport) to keep in case income stops."）——这句话 33 个词，低素养用户读到一半就放弃了。

**具体升级**：
1. 按 §1.4 方案，此页不再作为标签存在。其内容拆分：算式卡并入 SafeHero 的 "How it's worked out" 展开层（本来就是同一公式）；月数/税率控件挪入"假如"页的基线区和设置。
2. 若短期保留此页：算式卡的每一行着色为分割条同款颜色（bills `--chart-3`、taxes `--chart-5`、cushion `--chart-2`、safe `--chart-1`），并在公式上方画那条现成的彩色分割条——**直接复用 `SafeHero` 的 parts 渲染，零新资产**。
3. 缓冲月数从抽象滑杆变成具象图形：N 个月 = N 个格子，填满的格子用 `--chart-2`——"万一断粮能撑几个月"应该是一眼数出来的，不是读出来的。

### 2.3 信用（credit）— 证据：`desk-en-plan-credit-full.png`

**现状**：全 Plan 最好的一屏，应作为范本而非改造对象。利用率弧线有三段色带（`--positive`/`--chart-2`/`--warning`）、金属 TiltCard、状态点、每卡进度条都有颜色语义。它证明了当时的"ink on warm paper + 数据彩色"实现可以同时优雅和生动；这不代表该视觉方向仍是最终决定。

**可借力的两点**：
1. "Your check-up" 列表的状态点太小（一个小圆点 + 灰字）。状态词本身（Needs action / Keep an eye / On track）可以着色——这是状态信息不是装饰，完全符合 token 语义。
2. 这屏应该被更多人看到：它在 moves/行动里的挂钩（"Pay $141.63 on Platinum Secured"）已经存在，IA 重组后归入"进展怎么样"自然获得更高曝光。

### 2.4 目标（goals）— 证据：`desk-en-plan-goals-full.png` / `int-desk-goals-added.png`

**现状**：三个问题。
1. **"on_track" 圆环是墨黑色**（`Goals.tsx` 的 `TONE.on_track = var(--acc)`，而 `--acc*` 解析为墨色）。进度条也是黑色。超支红、预警 amber 都有色，唯独"你做对了"没有奖赏色——与 owner 的"green for money in/positive"精神相悖，与 Home 的绿色 $872/yr 不一致。**这是全 Plan 成本最低、语义最正的一处改色。**
2. 空态几乎是张白纸：一个灰图标 + 两行字 + 三枚灰扑扑的建议磁贴。加了一个目标之后更空——截图里页面下半部分除了彩带（confetti）什么都没有，建议磁贴一旦采纳就消失，若用户只想设一个目标，这页永远 80% 空白。
3. 环和进度条双重视觉重复表达同一个百分比，但都没有回答用户真正的问题："我这个月还能花多少？"——其实数据里有（"$157 left"），只是字太小。

**具体升级**：on_track 环/条改为 `--positive`（一行改动）；空态和半空态保留建议磁贴区不消失；"$xxx left"提升为卡内第一大字，百分比退为辅助。

### 2.5 还债与闲钱（debt）— 证据：`desk-en-plan-debt-full.png` / `mob-en-plan-debt.png`

**现状**：这就是老板说"图表太书卷气"的实锤。还债模拟器图表（`Planner.tsx:235-236, 302-303`）：基线是灰色虚线、加速线是**纯实黑线 + 12% 透明度黑色填充**——像教科书插图。而图旁的数字却用了 `text-positive` 绿色（$1,923 interest saved）。**数字有颜色、曲线没颜色，恰好颠倒了**：曲线才是用户先看的东西。"闲钱雷达"稍好（+$239/yr 绿色大数字），但滑杆还是黑色，"1.5 mo ($4,559)"这种表述需要心算才能理解。

**具体升级**：
1. 加速还债线改 `--chart-1`（或 `--positive`，还清债务本质是 gain），两线之间的区域用 `--positive` 低透明度填充——**那个区域就是"省下的利息"**，现在它是隐形的，而它是整个工具存在的理由。图例 `chartConfig` 同步换色（`Planner.tsx:235-236`）。灰色虚线基线保持不动（基线本来就该退后）。
2. "Interest saved / Time saved / Debt-free" 三个结果数字已经是 figure 风格，很好；把 Debt-free 日期 "Oct 2028" 提到图表右上角作为终点标注，让曲线尽头有名字。
3. 还清顺序列表是纯文本（`$292 · 29.99% APR`），可以把 APR 做成迷你对比条——29.99% vs 8.9% 的差距应该看得见，这是雪崩策略存在的直观理由。

### 2.6 假如（whatif）— 证据：`desk-en-plan-whatif-full.png` / `int-desk-whatif-sabbatical.png` / `mob-en-plan-whatif-full.png`

**现状**：默认态是这屏最大的失败——五个滑杆全在零位，两条线完全重合，图表显示的是"什么都没发生"，大面积空白。用户第一眼看到的是**一个什么都不说的图表 + 一面滑杆墙**。真正的好东西（预设情景 chips：升房租/休假三个月/加薪 20%）排成一行小胶囊，毫无主角相。点开 "3-month sabbatical" 后终于出现红色预警和分岔曲线——**这个状态才应该是首屏**。
图表同样是纯黑主线（`Planner.tsx:413` 附近，scenario 线为 `var(--foreground)`）。移动端滑杆占满首屏，图表在第二屏以下，底部 ProgressiveBlur 还会糊掉图表头部。

**具体升级**：
1. **默认预载一个情景**（例如按用户数据选最相关的预设，或轮播式 ghost 预览），让首屏就有分岔的曲线和结论数字。沙盘的价值在"看见后果"，不在"调参数"。
2. scenario 线着色：`--chart-1`；低于零的区间用 `--negative` 淡填充；"cash runs out in month 12" 用 ReferenceLine 竖线 + 红点标注在图上，而不是只在图上方一行字。
3. 预设 chips 升级为本屏入口主角（大一些的卡片式磁贴，带结果预览小数字），滑杆降级为"微调"。
4. 移动端把图表提到滑杆之前：先给结论，再给旋钮。

### 2.7 全部建议（moves）— 证据：`desk-en-plan-moves-full.png` / `int-mob-move-open.png`

**现状**：信息本身是全 Plan 最好的（排名 + 年影响 + 证据弹层 + "Take me there"），但视觉上是另一个榜单表格：$872/yr 和 $60/yr 在视觉上是等重的两行黑色数字。$1,714 的年度总影响是 display 字体，好——但它是黑白的，且不reen。MorphingDialog 弹层干净可用，但同样是纯文字。

**具体升级**：
1. 每行加**按行内最大值归一的细小影响条**（底部 3px，`--chart-1`），第一名和第四名一眼分轻重。
2. "钱流入口袋"的金额（省下的/多赚的）用 `--positive`——这正是 owner 钦定的 green 语义（money in）。Home 的 Needs you 已经这么做了（$872/yr 绿色），moves 页自己却没有，**内部不一致**。
3. 此页按 §1.4 成为 Plan 默认着陆页，获得 entry 叙事：总影响数字 + "本月最值得做的一件事"单卡突出（Home 已经在做 first-move 提升，方向一致）。

### 2.8 移动端专项

- 子导航 7 项溢出横滚、无滚动提示（`mob-en-plan-default.png`）→ IA 收到 3 项后问题消失。
- `ProgressiveBlur` 底部渐变会吃掉图表/卡片下缘（`mob-en-plan-whatif-full.png` 里投影卡标题被糊住）——可接受但建议图表区底部留白增加。
- 底部 tab 栏遮罩下的内容触手可及性尚可；滑杆 thumb 够大，这点好。

---

## 3. 让低金融素养用户"秒懂"的五条原则（贯穿以上所有修改）

1. **每个屏幕一个巨人数字，且它是有颜色的语义数字**。今天只有 Today 做到了；Plan 各屏的 hero 数字要么没有、要么黑白。
2. **比较用图形不用算术**。"$1,749 vs $1,190"、"29.99% vs 8.9% APR"、"with/without extra payment"——全部该以长度/面积对比呈现。不读字的人也在比较长短。
3. **颜色承担固定语义且全产品一致**：绿=钱变多/你做对了，红=钱在变少/要行动，琥珀=留意，chart 色板=分类。今天 Home 用绿而 Plan 用黑表达同一件事，一致性破了语言就失效。
4. **默认态必须讲故事**。空态、零态不是"还没数据"，是"还没说服用户这里值得看"。预设、建议、示例数据先行，控件靠后。
5. **一句话只说一件事，且尽量不超过一行**。AGENTS.md 的 copy 规范已经要求，但 cushion/cards 里的长段落明显超标；配合图形后这些段落可以减半。

---

## 4. 优先级清单：影响最大的 5 个改动（按 参与度影响 × 实现成本 排序）

| # | 改动 | 影响 | 成本 | 精确文件目标 |
|---|---|---|---|---|
| 1 | **IA 7→3 + 默认页改为 moves（"现在怎么办"）**；cards 并入 moves/行动叙事，cushion 降级为设置区，旧链接走 LEGACY 重定向。移动端不再横滚，全产品最有价值的内容成为门脸 | ★★★★★ | 中（1-2 天） | `frontend/src/components/AppShell.tsx`（PLAN_VIEWS、LEGACY、route）、`frontend/src/pages/Plan.tsx`（视图分组合并、入口叙事 header）、`frontend/src/App.tsx`（planView 默认值；`ActionPlanCard.tsx` 的 `SURFACE_TAB` 映射同步） |
| 2 | **模拟器图表上色**：还债加速线 `--chart-1` + 两线间 `--positive` 淡填充（=省下的利息可视化）；whatif scenario 线 `--chart-1`、负区间 `--negative` 淡填充 + 断粮月竖线标注；图例同步 | ★★★★☆ | 低（半天） | `frontend/src/pages/Planner.tsx`（chartConfig 第 235-236、413 行附近；AreaChart 第 291-304、485-499 行） |
| 3 | **moves 页视觉升级**：hero 总影响与行内金额用 `--positive`（对齐 Home 语义）；每行加归一化影响条；第一名卡片化突出 | ★★★★☆ | 低（半天） | `frontend/src/components/ActionPlanCard.tsx`（第 38-60 行 header 与列表行） |
| 4 | **whatif 默认预载一个情景 + 预设 chips 升级为主角**；移动端图表上移。消灭"零态空白图"这个全产品最尴尬首屏 | ★★★★☆ | 低-中（半天-1 天） | `frontend/src/pages/Planner.tsx`（LifeSandbox 初始 state、预设 chips 区第 440-460 行附近）、`frontend/src/pages/Plan.tsx`（whatif gate） |
| 5 | **卡优惠对比图形化**：hero 化 "$744 on the table"；每张卡加按最大值归一的 `--chart-1` 价值条；最佳卡复用 TiltCard | ★★★☆☆（商业转化影响大） | 中（1 天） | `frontend/src/components/CardPicks.tsx`（CardRow 第 26-90 行附近、首屏 hero 文案）、`frontend/src/components/fx/TiltCard.tsx`（复用） |

**顺手修（成本几乎为零，建议随上面任何一项带走）**：
- `Goals.tsx` 的 `TONE.on_track` 从 `var(--acc)` 改 `var(--positive)`——一行，语义正确性修复。
- `AppShell.tsx` PLAN_VIEWS 去重图标（credit 用 `Gauge` 或 `HeartPulse` 类，whatif 保留 Compass，debt 换 `Scale`/`TrendingDown`）——若 IA 未重组前想先止痛。
- goals 空/半空态保留建议磁贴不消失（`Goals.tsx` suggestions 渲染条件）。
- cushion 算式卡复用 SafeHero 彩色分割条（若不执行 IA 降级）。

---

## 5. 附录：证据截图索引（`docs/plans/design-review-shots/`）

| 文件 | 内容 |
|---|---|
| `desk-en-plan-default.png` | 桌面·安全垫与税（默认着陆页，黑白账本感实锤） |
| `desk-en-plan-cards-full.png` | 桌面·卡优惠整页（文本墙） |
| `desk-en-plan-credit-full.png` | 桌面·信用整页（正面范本） |
| `desk-en-plan-goals-full.png` | 桌面·目标空态 |
| `desk-en-plan-debt-full.png` | 桌面·还债与闲钱（黑色教科书图表） |
| `desk-en-plan-whatif-full.png` | 桌面·假如零态（空白图表） |
| `desk-en-plan-moves-full.png` | 桌面·全部建议 |
| `desk-en-home.png` | 桌面·Today（彩色分割条，对照组） |
| `mob-en-plan-default.png` | 移动·子导航溢出 + 文字墙 |
| `mob-en-plan-cards.png` | 移动·卡优惠文本墙 |
| `mob-en-plan-whatif-full.png` | 移动·假如整页（滑杆墙+图表靠后） |
| `int-desk-whatif-sabbatical.png` | 桌面·假如选中"休假三个月"后（有颜色有戏剧性的对照） |
| `int-desk-goals-added.png` | 桌面·目标添加后（黑环+大片空白） |
| `int-mob-move-open.png` | 移动·建议详情弹层 |

*方法与限制：所有截图取自线上 demo 家庭 Diego（合成数据），Playwright chromium `--proxy-server=direct://`，桌面 1440×900 / 移动 390×844 @2x。交互探针验证了预设情景、目标添加、建议弹层三条关键路径。中文屏抽查了 4 个视图，视觉诊断与英文一致。*
