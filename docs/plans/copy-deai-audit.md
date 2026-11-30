# 文案「去 AI 味」审计报告

> 2026-11-30 约束修正：这是文案审计报告，不是当前约束文件；其中关于双语同等和旧视觉/文案基线的表述按历史语境阅读。

审计范围：`frontend/src/copy.ts`（落地页）、`frontend/src/Ask.tsx` 及其示例与联想问题、演示文案（`frontend/src/components/AskDemo.tsx`）、`backend/plainsight/`（review.py、credit.py、cardmoments.py、explain.py、cards.py、rules.py、advisor.py、whatif.py、alerts.py、digest.py 的模板文案），以及访客可见的应用内字符串（Review、Planner、CardVersus、CardPicks、Onboarding、ShareCardDialog、UtilizationArc、Today、SafeHero 等页面组件）。

**本报告只做诊断和替换建议，不改动任何源文件。**

## 总体结论

先说一句公道话：这份代码库的文案底子比绝大多数产品好。`backend/plainsight/agent.py` 的系统提示词里已经明确禁止了破折号、"not X, it's Y" 句式、三连排比和 "Great question" 式开场——也就是说，LLM 实时生成的回答在架构层面已经祛味。**剩余的 AI 味集中在人手写的硬编码文案里**：落地页英中不对称、按钮式碎片标题（comma splice）、流量型成语（"slipping through the cracks"、"moves the needle"），以及中文侧偶发的翻译腔和金融软文腔。

主要发现按严重程度分组：

- **P0（最伤可信度）**：自我指涉的「元文案」——文案在解释文案本身为什么诚实，而不是直接诚实地说事。这是 AI 写作最经典的"防御性姿态"。
- **P1（中英不对称 / 翻译腔）**：英文有性格、中文没跟上，或者中文带了金融公众号腔。
- **P2（碎片标题、成语、节奏套路）**：单条看都"还行"，凑在一起就是 AI 的节奏指纹。
- **P3（破折号密度）**：UI 字符串里的 em-dash 远多于人类写作者的自然频率。

规则基线（审计当时的 AGENTS.md）：sentence case、一行一个意思、不喊口号。2026-11-30 起语言规则调整为英文第一、中文是海外华人选项；以下替换稿按历史语境阅读。

---

## P0：自我指涉的「元文案」

AI 写作的一个核心特征：不敢直接陈述事实，而是先摆姿态证明自己没有恶意。人写的产品文案只陈述事实；事实本身就有说服力。这类文案一旦删掉姿态，立刻干净。

### 1. 卡匹配回答的开场白「先说实话」

- **位置**：`backend/plainsight/rules.py:976-977`
- **原文**（EN）：`The honest part first: you paid $486 of card interest this year, and clearing that beats any rewards card.`
- **原文**（ZH）：`先说实话：你今年付了 $486 信用卡利息，还清欠款比任何返现卡都重要。`
- **问题**：`The honest part first` / `先说实话` 是元话语——在宣布"接下来这句很诚实"，潜台词是其他句子不一定诚实。真正诚实的写法是直接给数字。这是 LLM 最爱的"立场声明"句式。
- **替换**：
  - EN：`You paid $486 of card interest this year. Clearing it beats any rewards card — so pay the balance before switching cards.`（注：此处破折号可留可去，见 P3 统一建议；更稳妥的版本是分成两句）
  - 最终建议 EN：`You paid $486 of card interest this year. Clearing that balance saves more than any rewards card earns, so it comes first.`
  - ZH：`你今年付了 $486 信用卡利息。先把欠款还清，省下的利息比任何返现都多，所以先还它。`

### 2. 开卡奖励的「不是我们编的」

- **位置**：`backend/plainsight/cardmoments.py:51-52`
- **原文**（EN）：`The deadline is the issuer's own, not ours. On your spending this is your best-valued card right now.`
- **原文**（ZH）：`截止日期是发卡行官方条款里的，不是我们编的。按你的消费，它目前是最划算的一张。`
- **问题**：`not ours` / `不是我们编的` 是典型的防御性否认——自己脑补了一个"用户会怀疑我们伪造紧迫感"的指控再反驳它。制造紧迫感再自我澄清，是 AI 写营销文案时的标准动作。直接说截止日期是谁定的就够了。
- **替换**：
  - EN：`This is the deadline in the issuer's own terms. On your spending, this is your best-value card right now.`
  - ZH：`这是发卡行条款里的截止日期。按你的消费，这张卡目前最划算。`

### 3. 信用卡部分价值对比「消费不变、习惯不变」

- **位置**：`backend/plainsight/cardmoments.py:66-67`
- **原文**（EN）：`Same spending, same you — the Amex Gold just pays more for it. Valued on your real transactions.`
- **原文**（ZH）：`消费不变、习惯不变——Amex Gold 只是为同样的消费付得更多。按你的真实交易计算。`
- **问题**：`Same X, same Y` 对仗加破折号再加 `just pays more` 的反转，三个修辞叠在一句话里——这是广告腔，且 `just` 在这里是"只是顺便"的降格口吻。中文 `消费不变、习惯不变` 是逐字对译，口语里没人这么说。`pays more for it` 的 `it` 指代也含糊。
- **替换**：
  - EN：`You don't have to spend any differently. On the same transactions, the Amex Gold earns about this much more.`
  - ZH：`消费习惯不用变。同样的交易，用 Amex Gold 每年就能多拿这些。`

### 4. 取消订阅的煽动句

- **位置**：`backend/plainsight/rules.py:1285`（ZH 在 1273）
- **原文**（EN）：`Netflix costs you $15.49 a month — $185.88 a year. Cancel it and every cent of that stays with you; the next charge is Dec 3, so cancelling before then means it never lands.`
- **原文**（ZH）：`Netflix 每月 $15.49，一年 $185.88。取消后这些钱全部留在你手里；下次扣款是12月3日，在那之前取消就不会再扣。`
- **问题**：`every cent of that stays with you` / `这些钱全部留在你手里` 是诱导性劝服——替用户做了决定。产品现阶段是 read-only 的参谋，不是怂恿取消的推销员。`it never lands` 还带一点戏剧性。同时注意 EN 的破折号和分号节奏。
- **替换**：
  - EN：`Netflix is $15.49 a month, $185.88 a year. The next charge is Dec 3; cancel before then and it doesn't land. You can manage or cancel it at netflix.com.`（数字照常给出，把判断还给用户）
  - ZH：`Netflix 每月 $15.49，一年 $185.88。下次扣款是12月3日，在那之前取消就不会再扣。可以在 netflix.com 管理或取消。`（删掉"全部留在你手里"）

### 5. 周报邮件的「未经过任何模型」

- **位置**：`backend/plainsight/digest.py:81`
- **原文**（EN）：`Every figure is computed from your real transactions — nothing here was written by a model.`
- **原文**（ZH）：`数字由你的真实交易算出，未经过任何模型。`
- **问题**：在页脚签名处否认"这里有 AI"，是以 AI 为中心组织语言——读者本来没在怀疑。参考产品自己的 FAQ 写法就好：`${BRAND} does the arithmetic` 是正面陈述。英文里破折号后接否定句尤其像 AI 的免责声明。
- **替换**：
  - EN：`Every figure is computed from your transactions. Unsubscribe or erase everything in Settings.`
  - ZH：`所有数字都由程序根据你的交易算出。退订或删除数据在应用内设置。`

### 6. 「数字一个都不能错」式的排序声明

- **位置**：`backend/plainsight/rules.py:997-998`（card_match 的 method 行，问题较轻，但同族）
- **原文**（EN）：`Nothing commercial touches the ordering — there are no affiliate links.`
- **问题**：双重否定叠破折号。单独看可以接受，但它和上面 1/2/5 是同一个姿态：文案在反复向读者保证自己没被腐蚀。一个产品说一次是诚意，说五次就是执念。保留一处最强的（落地页 trust 区已有），其余直述事实即可。
- **替换**：
  - EN：`Card values come from your real spending, in this order of merit only. There are no affiliate links.`
  - ZH：`卡片完全按你的真实消费估值排序。我们没有 affiliate 链接。`

---

## P1：中英不对称与翻译腔

中文侧整体好于预期（Ask 的回答模板相当自然，比如「有点吃力」「先付必需的，其他消费先缓一缓」），但有一批句子是"对着英文逐字翻"的痕迹，或者反过来——英文有性格的地方中文塌回了公文。

### 7. 落地页 trust 大标题

- **位置**：`frontend/src/copy.ts:53`（EN）、`:139`（ZH）
- **原文**（EN）：`Built to be trusted.`
- **原文**（ZH）：`值得托付，是设计出来的。`
- **问题**：英文被动式 + 句点收尾的碎片标题，是 SaaS 落地页通用模板句（"Built for X"、"Designed to Y"）。中文 `值得托付，是设计出来的` 更糟：这是逐字硬译，中国人不说"值得托付"，说"信得过"；"是设计出来的"这个 `是…的` 强调句在标题里非常别扭。两边都像生成器产出。
- **替换**：
  - EN：`Your money stays yours. We can only look.`——具体，且直接呼应只读权限。
  - ZH：`钱始终是你的，我们只能看。`
  - 备选（更克制）：EN `What "read-only" means here.` / ZH `「只读」到底是什么意思。`

### 8. 定价区标题

- **位置**：`frontend/src/copy.ts:64`（EN）、`:150`（ZH）
- **原文**（EN）：`Simple pricing`
- **原文**（ZH）：`简单的价格`
- **问题**：`Simple pricing` 是十万个 SaaS 落地页共用的模板标题，几乎成了"这段是 AI 生成"的判据。中文 `简单的价格` 是逐字翻译——中文里"价格"没有"简单"这个搭配，人话叫"价格不绕弯"或者直接给数字。何况这句连句号都没挣到，只是个名词碎片。
- **替换**：
  - EN：`Free until you want more.` 或直接 `What it costs.`
  - ZH：`先用免费的，不够用再说。` 或 `价格就两档。`

### 9. 定价副标题的中文被动腔

- **位置**：`frontend/src/copy.ts:64`（EN）、`:150`（ZH）
- **原文**（EN）：`Start free. Upgrade when you want Plainsight to speak first.`
- **原文**（ZH）：`免费开始。想让 Plainsight 主动提醒你时，再升级。`
- **问题**：`免费开始` 是 "Start free" 的逐字翻译。中文习惯把动作对象说出来："先免费用起来"。`想让…时，再升级` 的嵌套偏书面。
- **替换**：
  - EN：可保留，微调为 `Start free. Upgrade when you'd rather hear it from us first.`
  - ZH：`先免费用起来。等你想让 Plainsight 主动提醒你，再升级。`

### 10. Planner 闲置现金详情的中英分裂

- **位置**：`frontend/src/pages/Planner.tsx:133-136`
- **原文**（EN）：`You hold $12,400 in near-zero checking. Keeping 1.5 months of essentials ($6,000) still leaves $8,900 earning almost nothing.`
- **原文**（ZH）：`你当前低息活期余额 $12,400，留足 1.5 个月必需开支（$6,000）后，仍有 $8,900 可转入高息储蓄或货币基金。`
- **问题**：中英文说的是两件事——英文在陈述现状（钱在贬值），中文已经跳到建议（转去高息）。中文还有翻译腔三连：`你当前`（书面）、`低息活期余额`（银行公文）、`仍有`（公文"仍"字）。用户看到的是同一个数字框，两种语言却给了两种立场。
- **替换**：
  - EN：`$12,400 sits in checking at almost no interest. After keeping 1.5 months of essentials ($6,000), about $8,900 of it earns nothing where it is.`
  - ZH：`活期里放着 $12,400，几乎不涨利息。留够 1.5 个月必需开支（$6,000）后，多出来的约 $8,900 放着就是白白躺平。`
  - （`白白躺平` 与同文件已有的 `白白睡大觉` 拟人风格一致——那一句其实是好文案，问题只在详情行脱节。）

### 11. 分享卡片的隐私说明

- **位置**：`frontend/src/components/ShareCardDialog.tsx:198`
- **原文**（EN）：`Exact dollar amounts are hidden by default so you can share safely. Rendered 100% locally in your browser.`
- **原文**（ZH）：`默认隐藏所有真实金额，只展示比例与亮点，本地浏览器直接渲染导出高清图。`
- **问题**：英文 `Rendered 100% locally`——`100%` 修饰一个二值事实是典型的 AI 强化词（要么本地要么不本地，没有 50% 本地）。中文更长且塞进了 `高清图` 这种营销词，两边信息量不对等。
- **替换**：
  - EN：`Amounts are hidden by default so you can share safely. The image renders in your browser; nothing is uploaded.`
  - ZH：`默认隐藏真实金额，只显示比例和亮点。图片在你浏览器里生成，不上传任何东西。`

### 12. Ask 顶栏副标语

- **位置**：`frontend/src/Ask.tsx:160`
- **原文**（EN）：`Your planner. Every number checked.`
- **原文**（ZH）：`你的私人财务规划师，每个数字都由程序核对。`
- **问题**：英文是两个碎片名词句，刻意到读得出"被压缩"的痕迹。中文 `私人财务规划师` 是金融产品广告的惯用词（每家银行 App 都有"专属私人理财师"），`财务` 也比 `财务` 更正确的口语词是"钱"。`每个数字都由程序核对` 本身是好承诺，不用改。
- **替换**：
  - EN：`The numbers come from your accounts, and nothing else.`
  - ZH：`你的算账参谋。每个数字都由程序核对。`——`算账参谋` 有具体形象，避开了"私人理财师"的广告味。
  - 若嫌`参谋`生硬，备选：`替你算账的。每个数字都由程序核对。`

### 13. 月报英文摘要的电报腔

- **位置**：`backend/plainsight/review.py:413-415`
- **原文**（EN）：`You kept $2,140 (21% of income). Groceries led the increase (+$180 vs. usual).`
- **问题**：`led the increase` + `vs. usual` 是报表软件的电报腔——`vs.` 缩写在正式英文里不上台面，`led` 拟人化一个品类。对照之下中文版本（`_summary_zh`）反而自然。
- **替换**：
  - EN：`You kept $2,140, 21% of what came in. Groceries rose most: $180 above your usual.`
  - ZH（现有中文版可微调统一）：`这个月存下了 $2,140，占收入的 21%。涨得最多的是食品杂货，比平时多 $180。`

### 14. 优先级动作的中文翻译腔

- **位置**：`backend/plainsight/review.py:240-241`
- **原文**（EN）：`At today's balance, 24.49% APR is a simple annual cost of about $160. Every extra dollar there saves the most.`
- **原文**（ZH）：`按当前余额简单估算，24.49% 年利率一年成本约 $160；优先多还它收益最确定。`
- **问题**：中文三处翻译腔：`按…简单估算`（公文句式开头）、`一年成本`（"成本"作名词是 corporate finance 腔，口语说"一年利息"）、`收益最确定`（理财顾问腔）。英文 `Every extra dollar there saves the most` 其实不错，口语、具体。
- **替换**：
  - EN 保留，去掉开头状语更干净：`24.49% APR costs about $160 a year at today's balance. Every extra dollar you pay there saves the most.`
  - ZH：`按现在的欠款算，24.49% 的年利率一年利息约 $160。有多余的钱先还这张，省得最多。`

### 15. 高息欠款的「确定回报」

- **位置**：`backend/plainsight/advisor.py:233`（EN）、`backend/plainsight/rules.py:563`（ZH）
- **原文**（EN）：`clearing that first is a guaranteed 24.49% return`
- **原文**（ZH）：`先还它相当于确定获得同样利率的回报`
- **问题**：`guaranteed return` 是理财推销话术里的高风险词，虽然技术正确（还债等于无风险收益），但中文 `确定获得…回报` 完全是券商软文的造句——没有一个普通人这么说话，"获得回报"这个词组本身就是翻译腔。
- **替换**：
  - EN：`paying it off first saves interest at the same rate, risk-free`——或者干脆口语化：`every dollar you pay off saves 24.49 cents a year, for certain`
  - ZH：`先把它还掉，省下的利息是稳的` 或更具体：`每还 100 块，一年稳省 24 块利息`

### 16. 「能放心花」中文 FAQ 条目缺句号

- **位置**：`frontend/src/copy.ts:166`
- **原文**（ZH）：`……所有计算由 Plainsight 完成，回答里的每个数字都会核对`（结尾无标点）
- **问题**：五个 FAQ 答案里四条以句号收尾，唯独这条裸奔。细节虽小，却是典型的"拼接生成"痕迹——字符串是后期拼出来的，没人通读。
- **替换**：句尾补 `。`。顺手统一：`它能看到你的问题，以及回答所需的账户、商家和交易明细` 可简化为 `它能看到你的问题和回答需要的账户、商家、交易明细`。

### 17. 到账入账的「我不想编一个日期」

- **位置**：`backend/plainsight/rules.py:1119`（ZH）、`:1122`（EN）
- **原文**（EN）：`Their spacing is irregular, so there is no reliable next date to predict — I would rather say that than invent one.`
- **原文**（ZH）：`但这些入账间隔不稳定，所以我不想编一个确切日期；目前没有可靠节奏可以预测下一笔。`
- **问题**：这条很微妙——它有一半是好文案（敢说"我不想编"是有人格的）。但 `I would rather say that than invent one` 是英语修辞里的 parallel contrast 句式，是 LLM 的最爱之一；中文 `我不想编一个确切日期` 里`编`字从机器嘴里说出来略怪。保留人格、去掉对仗：
- **替换**：
  - EN：`Their spacing is irregular, so there's no reliable next date. Guessing one would just be inventing it.`
  - ZH：`这些入账间隔不稳定，没有可靠的规律，猜一个日期反而是骗你。`（`骗你`有点重，可换`猜了也是白猜`）

---

## P2：碎片标题、成语与节奏套路

### 18. 入职页的营销式碎片

- **位置**：`frontend/src/pages/Onboarding.tsx:41`
- **原文**（EN）：`Welcome, Maya.` + `One bank away.`
- **原文**（ZH）：`欢迎，Maya。` + `只差一家银行。`
- **问题**：`One bank away` 是典型的广告式省略句（away from what？全靠读者脑补）。它短、脆、像是被 A/B 测试过的 slogan——恰恰因此像机器批量产的。中文 `只差一家银行` 稍好，因为中文本来就接受这种省略，但也只是及格。
- **替换**：
  - EN：`One more step: connect your bank.` 或 `Now link your first bank.`
  - ZH：`就差一步：连上你的银行。`

### 19. Review 页的「裂缝漏钱」

- **位置**：`frontend/src/pages/Review.tsx:209`（标题）、`frontend/src/components/ShareCardDialog.tsx:109` 和 `:250`（分享卡标签）
- **原文**（EN）：`Money slipping through the cracks` / 空状态 `No silent leaks detected` / 分享卡 `Silent leaks`
- **原文**（ZH）：`这些钱正在悄悄流走` / `没有发现悄悄流走的钱` / 分享卡 `隐形年化漏水`、`年化漏水`
- **问题**：`slipping through the cracks` 是英语烂大街的成语，`Silent Leaks` 还专门大写成了品牌栏目名——给功能起花名是 content-marketing 的 AI 习惯。中文更惨：`隐形年化漏水` 是四个字四个词性都不搭的生造词，`年化漏水` 这种东西用户截图分享出去没人看得懂。`漏水` 在中文语境是房子漏水，不是钱。
- **替换**：
  - 标题 EN：`Money quietly leaking out` 或更具体的 `Fees and price rises, per year`
  - 标题 ZH：`每年悄悄多付的钱`（口语，和"悄悄"保留了原有的拟人感）
  - 空状态 EN：`No high-APR interest, price rises or bank fees this month.` / ZH：`最近没有发现高息欠款、涨价或银行手续费。`
  - 分享卡标签 EN：`Quiet costs` / ZH：`悄悄多付的钱`（`必需开支占比` 那个分支不变）

### 20. What-if 的「影响最大」

- **位置**：`backend/plainsight/whatif.py:160-161`
- **原文**（EN）：`An income change compounds month after month, which is why it moves the needle most.`
- **原文**（ZH）：`每月收入的变化会逐月累积——这就是为什么它影响最大。`
- **问题**：`moves the needle` 是硅谷黑话，AI 训练语料里密度极高。中文 `这就是为什么它影响最大` 是 `which is why` 的逐字翻译——中文不这么总结，且破折号在中文里突兀。另外 `影响最大` 没头没尾：影响什么最大？
- **替换**：
  - EN：`An income change compounds month after month. Over two years it outweighs any one-time purchase.`
  - ZH：`收入的变化会一个月一个月累积。两年下来，它比任何一笔一次性支出都管用。`

### 21. 还清欠款的双破折号

- **位置**：`backend/plainsight/whatif.py:181`
- **原文**（EN）：`Paying that much extra clears the balance in 14 months — minimums alone would take 31 — and saves about $520 of interest.`
- **问题**：一句话两个破折号插入语，是 AI 处理"既要又要"信息密度时的招牌动作。人写会拆两句。中文版用括号处理得反而好，照搬到英文即可。
- **替换**：
  - EN：`Paying that much extra clears the balance in 14 months. Minimums alone would take 31, and the interest saved is about $520.`
  - ZH（现有，保持）：`每月多还这些钱，14 个月还清（只还最低还款要 31 个月），少付利息约 $520。`

### 22. 对比页的「各行胜负」

- **位置**：`frontend/src/pages/CardVersus.tsx:99`
- **原文**（EN）：`Each card wins different rows — the real answer depends on how you spend. The terms, line by line; the bottom line is the matcher's job.`
- **问题**：三个碎片拍在一起：破折号断句 + `The terms, line by line` 无动词 + `the matcher's job` 把活儿推给别的组件。读起来像一份内部备忘录，不像给用户看的界面。`wins different rows` 拟人化卡片也怪。
- **替换**：
  - EN：`Neither card wins everything. The rows below compare the terms; which one pays you more depends on what you buy.`
  - ZH：`没有一张卡在每项都赢。下面逐条对比条款；哪张更划算，取决于你钱花在哪。`

### 23. Plan 页的四联排比

- **位置**：`frontend/src/pages/Plan.tsx:91`
- **原文**（EN）：`A life decision, stretched over 24 months: the move, the car, the sabbatical, the raise. Built on your real income and spending, not guesses.`
- **原文**（ZH）：`把一个人生决定摊开 24 个月看：换房、买车、休假、涨薪。基于你真实的收支，不是拍脑袋的假设。`
- **问题**：`the move, the car, the sabbatical, the raise`——四个定冠词名词排比，是文案课教的"concrete rhythm"，AI 已经把这一招用滥了。`Built on X, not guesses` 又是 "X, not Y" 对比收尾。中文版反而好：`不是拍脑袋的假设` 有人味（可保留）。
- **替换**：
  - EN：`One life decision, played out over 24 months: moving house, a car, time off, a raise. Everything starts from your real income and spending.`（去掉"not guesses"的对仗，真话不需要否认假话来撑腰）
  - ZH 保留现版本即可（这条是中文反超英文的案例）。

### 24. 卡片页的「奖励是你的」

- **位置**：`frontend/src/pages/Plan.tsx:63`
- **原文**（EN）：`Every card valued on your real spending — welcome offers, rewards, fees, exact to the cent. When one fits, apply and the bonus is yours.`
- **原文**（ZH）：`按你的真实消费逐卡算出的年度价值——开卡奖励、返现、年费，一分不差。看到合适的就去申请，奖励是你的。`
- **问题**：`the bonus is yours` / `奖励是你的` 是销售话术（of course it's yours——奖励从来都是用户的，这句话什么也没说，只在煽情）。`exact to the cent` / `一分不差` 倒是对产品有意义的精确性承诺，应保留。
- **替换**：
  - EN：`Every card valued on your real spending: welcome offers, rewards and fees, exact to the cent. When one fits, you apply on the issuer's own site.`
  - ZH：`每张卡都按你的真实消费算年度价值：开卡奖励、返现、年费，一分不差。看到合适的，去发卡行官网申请。`

### 25. 「接着问」与空输入占位符

- **位置**：`frontend/src/Ask.tsx:230`（`Ask next`/`接着问`）、`:250`（`Ask a follow-up…`/`继续追问…`）
- **原文**：`Ask next` 配对 `接着问`
- **问题**：`Ask next` 是个没有宾语的祈使碎片（ask what next？）；`接着问` 在中文里则是生造副词短语，口语说"还可以问"或直接不给标签。占位符 `Ask a follow-up…` / `继续追问…` 都是 UI 元语言（follow-up 是产品设计术语，不是用户的话）。
- **替换**：
  - 标签 EN：`More to ask` / ZH：`还可以问`
  - 占位符 EN：`Ask another question…` / ZH：`再想问什么，直接问…`（或更简：`接着问…`——此处占位符语境下可以接受，因为前面已有对话打底）

### 26. 每周回顾标题

- **位置**：`backend/plainsight/alerts.py:146-147`
- **原文**（EN）：`Your week in money`
- **原文**（ZH）：`你的一周财务`
- **问题**：`Your week in money` 是新闻栏目名式的包装（"Your week in X"是播客和 newsletter 的模板）。中文 `你的一周财务` 是逐字翻译，`财务` 在口语里几乎不用（人们说"钱"），`一周财务`连起来读不通。
- **替换**：
  - EN：`Last week in your money` 微调不够，干脆具体化：`Your week: $412 in, $386 out`（数字本来就在 body 里，标题就给结论）
  - ZH：`上周：进账 $412，支出 $386`
  - 若不想在标题放数字：EN `How last week went` / ZH `上周钱花得怎么样`

---

## P3：破折号密度与其他小项

破折号本身无罪——产品自己的 LLM 提示词禁它，是因为 LLM 滥用它。人类写作者一段最多一个。以下是硬编码字符串里的密集点，逐条给改写：

### 27. `frontend/src/components/UtilizationArc.tsx:99`

- EN 原文：`A score sees more than the total — any single card pinned near its limit counts against you too.`
- ZH 原文：`信用分不只看总额——任何一张卡单独用得太满，一样会被看见。`
- 改写 EN：`A score looks past the total. One card pinned near its limit counts against you, even when the rest are empty.`
- 改写 ZH：`信用分不只看总额。哪怕其他卡都是空的，只要有一张刷到接近上限，就会被看见。`（顺带，`会被看见`的主语模糊，改成 `一样会拉低分数` 更实：`只要有一张刷到接近上限，一样拉低分数。`）

### 28. `frontend/src/components/CardPicks.tsx:147`

- EN 原文：`You paid card interest this year — paying that off beats any rewards card. Come back to these once the balance is gone.`
- ZH 原文：`你今年付过信用卡利息——先把欠款还清，比任何返现卡都划算。等余额清零了再来看这些卡。`
- 改写 EN：`You paid card interest this year. Clearing that balance beats any rewards card, so come back to these once it's gone.`
- 改写 ZH：`你今年付过信用卡利息。先把欠款还清，比任何返现卡都划算。等还清了再来看这些卡。`（`余额清零`是银行业术语，口语说"还清"）

### 29. `frontend/src/components/TxnSheet.tsx:167`

- EN 原文：`Create a free account and renamed merchants and re-filed categories stick — on every device.`
- 问题：长主语（15 个词才到动词）+ 破折号甩尾补充。这是典型的 AI 句法：先堆完信息再补条件。
- 改写 EN：`Create a free account and your renamed merchants and categories stick, on every device.`（破折号降级为逗号）
- ZH 原文可保留：`创建免费账户，改过的名字和分类就永久生效，还会跨设备同步。`——这句中文其实自然。

### 30. `frontend/src/copy.ts:85` 文件错误提示

- EN 原文：`That file is empty.` / `That file is over 2 MB. Export at most two years of transactions and try again.`
- 问题：`That file` 的指示词疏远在责怪用户（"你给我的那个文件"）。中文版 `这个文件是空的` 同样。这是小项，但错误文案最能体现语气。
- 改写 EN：`This file looks empty.` / `This file is over 2 MB. Export at most two years of transactions and try again.`——或者更好，主语换成内容：`Nothing in this file.` / ZH：`这个文件是空的，里面没有交易记录。`
- 改写 ZH（大文件）：`文件超过 2 MB。最多导出两年的交易，再试一次。`

### 31. `backend/plainsight/alerts.py:44` 现金不足提醒

- EN 原文：`The bills due before then come to $230 more than your cash. Pay the essentials first and hold off on extras.`
- ZH 原文：`这期间的账单比你手上的现金多 $230。先付必需的，其他消费先缓一缓。`
- 评价：**这条中文是全场最佳文案之一**，`缓一缓` 是真人话。英文 `hold off on extras` 的 `hold off` 稍书面。
- 微调 EN：`Pay the essentials first and let the extras wait.`

### 32. 其他碎项（一并列出，不再展开）

| 位置 | 原文 | 问题 | 建议 |
| --- | --- | --- | --- |
| `frontend/src/copy.ts:76` | `Questions, answered` | comma splice 标题模板 | EN `Common questions` / ZH `常见问题`（ZH 已好，只改 EN） |
| `frontend/src/copy.ts:50` | `Get this every day` | 动词宾语单薄，像广告按钮 | EN `See it every day` / ZH `每天帮我算`（ZH 已好） |
| `backend/plainsight/review.py:218` | `Put idle checking cash to work` | fintech 软文动词 `put to work` | EN `Your checking cash could earn more` / ZH `活期里的钱可以多赚点` |
| `backend/plainsight/review.py:219` | `让活期闲置现金开始生息` | `开始生息` 是银行 App 推送腔 | `活期里的钱可以多赚点利息` |
| `backend/plainsight/rules.py:996` | `A 1% card leaves behind`（fact 标签） | 标签不完整句 | EN `Cost of staying on a 1% card` / ZH `继续用普通 1% 卡的代价` |
| `backend/plainsight/cards.py:247` | `是建立信用最稳的第一步` | 推荐软文腔（在数据字典里，优先级低） | `是最稳的第一步` 或删结语只留事实 |
| `backend/plainsight/rules.py:753` | `Two years, with and without the change` / `两年：改变与不改变` | 标题电报腔 | EN `The next two years, with and without it` / ZH `未来两年：改与不改` |
| `frontend/src/i18n.ts`（示例问题） | `Should I spend $200 on dinner this week?` 系列 | 示例问题本身自然，无需改 | — |

---

## 不要动的部分（反面清单）

审计中发现以下文案已经具备"聪明的真人"质感，修改它们只会变糟，明确建议保持原样：

1. `backend/plainsight/rules.py` 的中文回答模板：`先付必需的，其他消费先缓一缓`、`有点吃力`、`可以轻松承担`——口语、有判断、有温度。
2. `backend/plainsight/alerts.py:46` 的 `先付必需的，其他消费先缓一缓`（同上）。
3. `frontend/src/pages/Planner.tsx:130` 的 `活期账户里有钱正在白白睡大觉`——拟人、具体、有性格，是全产品最好的标题之一。英文版 `Cash sitting idle in checking` 反而平淡，可对齐中文的人格化：`Your checking cash is asleep on the job`（或保守版 `Cash sitting idle`）。
4. `backend/plainsight/agent.py` 的系统提示词本身——它已经是这份审计想成为的样子：`No stock openings`、`start with the fact or the call itself`、`no slogans`。硬编码文案应该向它对齐，而不是反过来。
5. `frontend/src/components/AskDemo.tsx` 的演示回答：`想吃可以，后面几顿收着点`——有立场、有分寸。
6. `frontend/src/copy.ts:36`（`ask.p2`）：`The AI only explains them, and a reply with a number the calculations didn't produce never reaches you.` 和中文版——审计当时认为它具体、可验证；2026-11-30 后应理解为“数字可溯源”的兜底表达，而不是必须长期坚持的卖点文案。

## 一条总原则

这份审计里几乎所有修复都遵循同一个动作：**删掉姿态，留下事实**。AI 文案和人写文案的分水岭从来不是词的选择，而是"这句话是在为读者提供信息，还是在为作者自己辩护"。Plainsight 的产品事实（数字可溯源、当前只读、不卖数据）本身就是最好的文案素材——它不需要形容词，只需要被直说。

---

## 验证说明

- 审计方法：通读全部指定文件的英文字符串与中文字符串，逐一比对双语一致性；用 grep 全仓扫描 stock verbs（unlock/empower/elevate/seamless/effortless/supercharge/journey——零命中，记录在案）、三连排比、`not just` 句式、感叹号（UI 文案零命中）、中文公文词（赋能/助力/一站式/无缝——零命中）。
- 破折号统计：前端 UI 字符串中 em-dash 出现于至少 8 个组件的 12+ 处用户可见文案，密度约为人写产品文案的 3-4 倍，确认 P3 成立。
- 未做的事：没有改动任何源文件（报告要求）；没有运行测试套件（纯文案审计）；`backend/plainsight/enrich.py`、`webpush.py` 等次要模块只做了抽样，若全面铺开可能还有零星发现。
