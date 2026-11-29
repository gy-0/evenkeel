# Plainsight 桌面端探索性 QA 报告

- **测试时间**：2026-11-29 晚间（Asia/Singapore）
- **测试范围**：桌面 1440×900 视口（deviceScaleFactor 2），Chromium / Playwright，真人点击级自动化
- **覆盖面**：英文与中文落地页、demo 应用入口（diego + maya 双人物）、Today、Money 全部子视图（Accounts / Transactions / Bills / Months）、Plan 全部子视图（Card offers / Cushion & taxes / Credit / Goals / Debt / What if / All moves）、Ask 页、公开卡片页面（`/cards`、`/cards/:id`、`/cards/:a/vs/:b`、`/cards/best`、`/cards/best/:bucket`）、法律页（privacy/terms）、暗色模式、404 页，共约 30 个独立界面
- **专项**：快速连续切换子导航查闪烁（rAF 逐帧监测 154 帧）、滚动条出现/消失的布局位移、中文侧栏选中态渲染
- **方法**：截图目检 + DOM 扫描（重叠、z-index 冲突、横向溢出、双重滚动条、小目标、截断）+ 控制台错误监听 + 真实交互（点击、键盘、Escape、表单提交、拖拽滑块）

**总体结论**：产品整体质量很高。27 个应用内界面扫描零控制台错误、零横向溢出、零元素重叠、零 z-index 冲突；`scrollbar-gutter` 修复已生效（各视图内容 x 坐标恒定 264px，无位移）；快速切换无空白帧、无滚动跳动。所有核心交互（⌘K、交易详情、账户详情、账单菜单、注册对话框、Ask 问答、needs-you 忽略、How it's worked out、语言切换、债务滑块联动）实测全部工作。以下是发现的问题，多数为打磨级。

---

## 编号发现

### 1. 部署切换期间旧会话页面会永久白屏（major）

**复现**：① 保持已打开的应用页面不刷新；② 等待/触发一次生产部署；③ 回到旧页面点击任何子导航（惰性加载新 chunk，如 Plan、Ask）。

**观察到**：惰性 chunk 的 URL 带部署哈希，部署后旧哈希全部失效（实测 `assets/index-V-Tf9xya.js` 当前 200，而一次旧哈希 `assets/Legal-By4RQhhL.js` 返回 404）。动态 import 失败后页面无任何反馈与恢复路径——本报告测试期间实际捕获过一次 `/privacy` 全空白场景，新鲜上下文中无法复现，符合"部署瞬间打开的旧会话"特征。

**期望**：动态 import 失败时自动重载页面获取新清单（`vite:preloadError` 监听），或至少显示"有新版本，请刷新"的提示。

**原因假设**：`frontend/src/main.tsx:10-17` 多处 `lazy(() => import(...))` 没有任何 chunk 加载错误恢复逻辑（grep 确认无 `vite:preloadError`/`ChunkLoadError` 处理）；后端按部署即删除旧静态资源。修复方向：`window.addEventListener('vite:preloadError', () => location.reload())`，或为静态资源配置保活多版本/CDN 缓存。

### 2. 侧栏底部人物身份永远被截断且丢义（minor）

**复现**：打开 demo（`?demo=diego` 或 `?demo=maya`），看侧栏左下角。

**观察到**：en 下显示 "Diego, delivery ride…"（rider 被腰斩为 ride，职业信息残缺），中文显示 "Maya, 自由职业产品…"；副行 en "Demo household · synt…" 也被截断（中文 "演示家庭·模拟数据" 恰好完整）。两张截图多个人物一致复现。

**期望**：身份是建立代入感的关键信息（"外卖骑手兼职咖啡师"），不应在 240px 侧栏内被截到语义残缺；至少完整显示第一个职业，或 tooltip/下拉中可看到全称。

**原因假设**：`frontend/src/components/AppShell.tsx:163-165` 两处 `truncate` span 在 `w-60`（240px）侧栏内空间不足。方向：允许两行、压缩字号、或优先截断副行保留主行。

### 3. 快速切换子导航时，滑动白底药丸会短暂遮暗目标标签文字（minor）

**复现**：打开 `?demo=diego&tab=money`，以约 120ms 间隔快速点击 Accounts → Transactions → Bills → Months → Accounts 循环多轮，观察子导航药丸。

**观察到**：白色活动药丸（spring 动画）飞行途中扫过其他标签时，所到之处的标签文字被白色覆盖/变暗——因为文字总在药丸上层但药丸本身不透明，飞行中的药丸与深色文字重叠形成"文字消失一瞬"的闪烁感。rf2-6.png 截图实证：Bills 标签被经过的白色药丸半遮。

**期望**：药丸飞行不遮挡文字，或给非活动文字更高层级/混合模式处理；fast switching 不应出现视觉"咀嚼感"。

**原因假设**：`frontend/src/components/AppShell.tsx` SubNav 中 `motion.span layoutId`（约 line 274 附近）为绝对定位实心白 pill，`borderRadius` 动画扫过 label 区域；label 的 span 与 pill 同层，飞行 pill 在视觉上压过文字。方向：给 label 容器设 `z-index`/`isolate`，或在 pill 运动期间对途经文字使用 `mix-blend-mode`。

### 4. 每次切换视图，大数字都从 0 重新滚一遍，反复切换时像"闪烁"（minor）

**复现**：在 Money 各视图（或 Plan 各视图）间连续切换，盯住金额统计卡，例如 Cushion 页头部总额、Credit 表盘 24%。

**观察到**：每次进入视图数字都从接近 0 开始爬升（实测中间帧出现 "$92" 最终停在 $3,176；Credit 表盘中间帧 21% 终点 24%）；Today 大金额 $5,391 与图例行同时爬升，动画期间两者短暂不一致（$5,376 vs $5,391）。快速切换时该动画反复重放，叠加 150ms 的整页淡入，形成"数字跳动"的持续噪音。

**期望**：同一数据在极短时间内（如 2 秒内）重进同视图应直接显示终值，或在数据未变时跳过动画；至少进场动画时长压缩。这是用户对"切换闪烁"最可能的真实感知来源。

**原因假设**：`frontend/src/components/motion.tsx:20` `Odometer`——`useRef last` 随组件卸载丢失，每次重新 mount 都"from 0"；注释里虽写明有意（"First mount still rolls up from nothing"），但视图级重挂载频率远高于首次加载，`UtilizationArc`（`frontend/src/components/UtilizationArc.tsx`，1.4s 动画）同理。方向：用模块级缓存记住同 key 已播过的值，或 `instant` 于 300ms 内的重复 mount。

### 5. 多处交互目标高度仅 19–23px，远低于桌面可用舒适度（minor）

**复现**：DOM 扫描全部小目标命中（宽度足够但高度不足 24px 的文本型按钮）：

| 位置 | 元素 | 尺寸 |
| --- | --- | --- |
| Today 两周图头部 | "All bills" / "全部账单" | 46×20px / 56×20px |
| Money·Accounts 图表头部 | "past 3 months" / "近 3 个月" 下拉 | 107×20px / 72×20px |
| Plan·Card offers | 信用等级 chip（excellent/good/fair/just starting 等） | 41–129×23px |
| Plan·Card offers | "5 more cards, valued the same way" | 218×19px |
| Plan·Card offers | "Check terms on the issuer's site" / "去发卡行官网核对条款" | 191×20px / 122×20px |
| Today·Needs you | 每条告警右上角的 × 忽略按钮 | 28×28px（`NeedsYou.tsx` `size-7`） |

**期望**：虽然桌面精度高，但 19–20px 高的文字按钮已经接近可点击下限，且 Needs-you 的 × 同时承担首要清除动作；建议行内按钮加纵向 padding 或 `min-h`，× 按钮至少 32px。WCAG 2.5.8（24px 最小目标）有几处已经踩线（19–20px）。

**原因假设**：多为 underline 样式的纯文字按钮（如 `frontend/src/pages/Activity.tsx` 类 ghost 按钮与 `NeedsYou.tsx:111` `size-7`）；chip 用 `py` 不足的小圆角按钮。方向：统一 `min-h-6`（24px）起步。

### 6. Today 页"Safe to spend until Nov 30"在 11 月 29 日读起来含义含糊（polish）

**复现**：11 月 29 日打开 Today（demo 数据下确定复现）。

**观察到**：标题"Safe to spend until Nov 30"——明天就是 11 月 30 日，读者会迟疑"包含当天还是到前一天？意味着明天开始就不能花了吗？"实际语义是"下一笔收入进来之前的可用余额"，只是下一笔收入恰在 11/30（或 12/1 前）。同样位置中文"12月11日下一笔钱进来前，能放心花"（maya 数据）语义明显更清晰。

**期望**：英文标题与中文对齐，明确"next money comes in"，例如 "Safe to spend before money arrives Nov 30"；或当日期很近时避免裸日期。

**原因假设**：`frontend/src/safe.ts:76` en 文案 `Safe to spend until ${when}` vs zh 文案`${when}下一笔钱进来前，能放心花`——两条文案信息量不对称。

### 7. What if 页"−$2,704"与"Lowest cash point $6,218"并列，符号关系费解（polish）

**复现**：`?demo=diego&tab=plan&view=whatif`，看任一 what-if 卡片对比数字。

**观察到**：大号 "−$2,704"（差额）与 "Lowest cash point $6,218"（绝对水位）在同一视觉层级相邻出现，用户容易把负数当作现金会跌到的水位（"现金会变负？"）。实际上 −$2,704 是"比不失业少了多少"，与 $6,218 的尺度不同。

**期望**：差额数字用更明确的语言锚定（"down $2,704 vs staying employed"），或与最低水位视觉分组拉开。

**原因假设**：what-if 卡片把 delta 和 absolute 两个语义量不加区分地并列渲染（`frontend/src/pages/` 对应 whatif 区块）。属于信息层级问题，非数据错误。

### 8. 侧栏机构名 compact 格式与正文不一致，长机构名被截断（polish）

**复现**：maya demo：侧栏 "American Expr… −$960"，正文账户页为完整 "American Express"。

**观察到**：① 长机构名在侧栏被截断（`AppShell.tsx:144` `truncate`）且无 tooltip；② 侧栏金额用 compact 记法（$111k、$1.2k、−$103），正文用全精度（$112,653、$1,250），两种格式并存，$111k vs $112,653 在细心用户眼中接近矛盾。

**期望**：hover title 或统一展示规则；compact 适合侧栏，但建议在账户行/工具提示给出精确值。

**原因假设**：`AppShell.tsx:144-145` 有意 truncate + `compact()`，属设计取舍，标为 polish。

### 9. 落地页顶部导航文字链接与轮播控制目标偏小（polish）

**复现**：`/` 与 `/zh` 落地页顶部；dom 扫描与目检。

**观察到**：顶部导航文字链接实测行高约 20px（视觉小）、卡片轮播左右箭头可视按钮约 10×20px（是细长的 chevron 区）。桌面鼠标可点，但偏出常规舒适度，且对比"Create a free account"大按钮落差明显。

**期望**：导航链接加纵向 padding 到至少 28–32px 高命中区；轮播箭头扩到 32px+ 方区。

**原因假设**：`frontend/src/pages/Landing.tsx` 顶部 nav 使用裸 `<a>` 文字链接，未加 padding；carousel 控制是装饰性 chevron。

### 10. 惰性加载页切换时，较矮视图下方短暂出现大块空白灰区（polish）

**复现**：从内容高的 Transactions 视图快速切到较矮的 Cushion/Goals 视图，盯住页面下半部。

**观察到**：旧视图卸载、新视图 150ms 淡入期间，页面高度瞬间塌陷又撑开，背景灰色大面积裸露 1–2 帧；同时新视图内容整体（包括已是静态的标题）统一从 0 透明度淡入，用户感知为"整页闪了一下"。rf2 系列截图实证。

**期望**：保留布局高度过渡（min-height 锚定），或仅让数据卡片部分淡入、标题与框架即时显示。与 #4 叠加构成快速切换时的主要闪烁感。

**原因假设**：App 视图容器每次切换整棵子树卸载重 mount + `BlurFade`/opacity 入场（`frontend/src/App.tsx` 视图切换处）；无骨架屏或高度保持。

---

## 已验证无问题的项（为避免重复劳动，记录在此）

- **scrollbar-gutter 修复已生效**：各视图内容左缘 x=264px 恒定，滚动条出现/消失无任何位移（专项逐视图测量）
- **BlurFade 模糊已移除**（此前修复），快速切换无空白帧：rAF 逐帧 154 帧监测，无帧正文 <100 字符，无滚动跳动
- **中文侧栏选中态渲染正确**：白卡 pill + 中文标签（今天/钱/规划/Ask）无错字无错位
- 27 个界面扫描：零控制台错误、零横向溢出、零双重滚动条、零固定元素重叠、零 z-index 冲突
- 暗色模式（localStorage `plainsight.theme=dark`）：全界面渲染正常，无对比度问题，无控制台错误
- ⌘K 面板：打开正常，"Ask Plainsight:"、交易搜索、账单、债务条目齐全可导航
- 交易行点击 → 详情 sheet 正常开/关（Escape 有效）；账户行点击 → 详情对话框正常；账单行 ⋮ 菜单（"How to cancel / Not a recurring charge"）正常
- 注册对话框（Create a free account）打开正常；语言切换（中文/EN）in-place 生效；needs-you × 忽略后条目确实移除
- Ask 问答端到端：输入→发送按钮/回车→`POST /api/ask` 200→答案（大标题+图表+建议+follow-up chips+折叠历史）全部渲染；"How it's worked out" 展开器数据完整
- `Show more` 交易翻页：60→160 行正常加载
- 公开卡片页：`/cards` 匹配器输入后出结果正常；detail/versus/best/best/:bucket 中英文全部渲染健康；`/cards/match` 的"不在目录"页与 `/nonexistent` 404 页都是**正确的兜底渲染**（非 bug）
- 数字核对抽查：Cushion 大数 $5,391 vs 明细 $5,390.96（count-up 四舍五入，非 bug）；Credit 表盘终点 24% 与 API `using 24%`、与 $486/$2,000 算术一致；maya 每天 $9,388 × 12 天 ≈ $112,656 vs 显示 $112,653（演示数据舍入级别，不追究）
- 落地页英/中渲染健康，无溢出、无死链（`/api/cards/go/<id>` 外链跳转符合预期）

---

## 优先级汇总

| 优先级 | 编号 | 严重级 | 问题 | 建议动作 |
| --- | --- | --- | --- | --- |
| P1 | 1 | major | 部署切换旧会话永久白屏 | 加 `vite:preloadError` 自动刷新恢复 |
| P2 | 3 | minor | 快速切换药丸遮暗文字 | pill/label 层级或混合模式修正 |
| P2 | 4 | minor | 数字每次重 mount 从 0 重滚 | 已播值记忆/短窗口内 instant |
| P2 | 5 | minor | 多处 19–23px 小目标（× 28px） | 统一最小命中 24–32px |
| P3 | 2 | minor | 侧栏人物身份截断丢义 | 两行/压缩/保主行 |
| P3 | 6 | polish | "until Nov 30" 语义含糊 | 英文文案对齐中文表达 |
| P3 | 7 | polish | whatif 差额与水位并置费解 | 语义分组/措辞锚定 |
| P3 | 10 | polish | 矮视图切换时下方灰区 + 整页淡入 | 高度锚定/分块入场 |
| P4 | 8 | polish | 侧栏机构名截断、compact 不一致 | tooltip/精确值补充 |
| P4 | 9 | polish | 落地页导航链接/轮播箭头偏小 | 加大命中区 |

*注：#3、#4、#10 三者叠加构成用户感知中"快速切换子导航会闪"的主体，建议作为同一个打磨批次处理。*
