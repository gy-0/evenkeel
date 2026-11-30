# 变现归因实施手册 —— 推荐链接为什么是错的,以及怎么变成对的钱

调研与撰写日期:2026-11-29。所有结论附来源 URL;部分落地页当日实测 HTTP 200。费率与条款随时变动,落地执行前以网络后台和发卡行条款原文为准。本文档只做研究与实施方案,不改动任何代码。

**这份文档回答老板的原话:"推荐链接不是我的推荐链接——用户通过它们注册,银行不会付钱给我。"** 先说结论:老板说对了,而且比说的更糟——目前 `backend/plainsight/cards.py` 里 16 张美国卡挂的"referral_url"其实是发卡行 refer-a-friend 计划的**公共落地页**(如 `https://creditcards.chase.com/refer-a-friend`),这些页面是给持卡人**登录生成自己链接**用的,本身不带任何归因。用户从 Plainsight 点过去,银行一分钱都不会付给我们;更隐蔽的害处是:用户点到这个落地页会看到一个"登录你的账户"页面,而不是办卡页,转化路径本身就是断的。加拿大 27 张卡连这个都没有。

---

## 0. TL;DR(先看这里)

1. **发卡行 refer-a-friend 是"C2C 亲友裂变",不是 publisher 收入渠道。** 机制上确实能拿到个性化链接(老板自己持卡就能生成),但:Amex 条款禁止公开传播(有 2019 年点数追回 + 封号记录);Chase 每月 10 人以上使用即触发酌情拒付;年度上限极低(Amex 2026-04 起每张卡每年只有 5 个推荐名额)。它只能是**过渡期的机会型小钱**,不是商业模式。唯一例外:**Discover 官方明确鼓励在社交媒体公开分享**——这是唯一可以合规地挂到公开产品里的 refer-a-friend 链接。
2. **真正的钱在 CPA 联盟网络**:获批一张卡 $50–$200+(美国)/ CA$99–$200(加拿大)。但顶级发卡行(Chase、Amex、Capital One)对小 publisher 基本关闭,入场路径是**子网络/聚合器**:美国走 Bankrate Credit Card Network(一次申请接入多家大行)和 FlexOffers 低端卡;加拿大走 **Milesopedia Network**(魁北克团队,已签好 Amex/CIBC/TD/National Bank/PC Financial/Capital One,零门槛、无合同、白标嵌入式)和 Fintel Connect(Scotiabank/RBC/BMO/Tangerine/Neo)。
3. **任何批准到来之前就能变现的东西**:Discover 公开分享链接(持卡人生成)、Wealthsimple super-referrer(加拿大,公开申请表)、KOHO 直营联盟(无最低门槛)、Credit Karma(Impact,$6–7/注册,低门槛)。以及最重要的——**现在每一次点击都在积累审批谈判用的转化证据**,但目前的基建有两个关键缺口(见 §7)。
4. **产品基建的真实缺口**:`/api/cards/go` 的 token 已经生成并入库,但**从未附加到目标 URL 上**(sub-ID 没有真正"骑上去");也没有任何导出/对账/状态管理的 owner 端点。这两个缺口补上之前,即使网络批了,我们也无法把网络的转化报告对回自己的点击账本。
5. **合规红线**:所有公开页面的 compensated 链接必须有清晰披露(美国 FTC、加拿大 Competition Bureau);refer-a-friend 链接的披露性质不同(那是老板个人收益,不是公司 CPA)——两类不能混。

---

## 1. 归因为什么断:现状的精确诊断

### 1.1 代码现状(2026-11-29 实测)

- `backend/plainsight/cards.py` 共 66 张卡(US 39、CA 27)。17 行 `referral_url`,全部是美国卡,且全部是**计划公共落地页**:
  - Chase 系 8 张:`https://creditcards.chase.com/refer-a-friend`(这是 Chase 给持卡人生成链接的入口页)
  - Amex 系 5 张:`https://www.americanexpress.com/en-us/referral`(同理)
  - Discover 系 3 张:`https://www.discover.com/credit-cards/exclusives/sharediscover/`(同理)
  - CA 27 张:**零** referral_url
- `/api/cards/go/{card_id}`(`backend/plainsight/app.py:423`)的设计是正确的行业标准做法:所有 apply 点击经过一个自有 302 跳转网关,生成 12 字符 token,写入 `ps_referral_clicks` 表(token/user_id/card_id/surface/day/state/commission_cents/rebate_cents/notes),然后重定向。**这个架构是专为将来接网络 sub-ID 准备的**——注释里写明了意图:"networks that support sub-IDs get it appended to the destination"(`backend/plainsight/store.py:203`)。
- **但实际代码只记录了 token,没有把它附加到 `dest` 上。** 也就是说归因链条断在最后一厘米:即使明天某网络批准了我们,网络后台报告的转化也无法对回我们的点击 token,只能人工按月按卡猜。
- `referral_update`/`referral_lookup`/`referral_stats` 三个函数存在,但**没有任何 API 端点调用它们**——老板没有地方看点击账本、没有地方录入"网络说这单批了"、没有 CSV 导出。状态机(clicked → approved → payable → paid / forfeited)已经在 schema 里设计好,只差操作面。

### 1.2 归因的三层,缺一不可

| 层 | 是什么 | Plainsight 现状 |
|---|---|---|
| 出站归因 | 用户点击时,我们的 token 跟随跳转发卡行/网络 | ⚠️ token 生成了但没附加到 URL |
| 网络侧归因 | 网络把转化记入我们的 publisher 账户,报告里带回 sub-ID | ❌ 无任何网络账户 |
| 对账归因 | 把网络报告与本地账本对上,算出 click→approval 率 | ❌ 无导出、无状态管理端点 |

---

## 2. 发卡行 refer-a-friend:机制、金额、条款、执法现实

### 2.1 机制(四家都一样)

持卡人登录账户 → 生成**与特定卡片绑定的个性化 URL** → 被推荐人必须通过该链接在线申请并**获批**,推荐人才拿奖励。四家门户(当日实测均可访问):

| 发卡行 | 生成入口 | 链接形态 |
|---|---|---|
| Chase | https://www.chase.com/referafriend/catch-all(登录后输姓名/邮编/卡号后四位) | 每卡一个唯一 URL;复制错一位就无效([Chase 官方说明](https://www.chase.com/personal/credit-cards/education/basics/chase-refer-a-friend)) |
| Amex | https://www.americanexpress.com/en-us/referral(或 App 内) | 每卡一个链接,但**被推荐人可在链接内改选其他 Amex 卡**,推荐人照样计奖([TPG](https://thepointsguy.com/news/elevated-referral-bonuses-amex-platinum-gold)) |
| Discover | https://www.discover.com/credit-cards/exclusives/sharediscover/(登录后) | `refer.discover.com/s/xxxxx` 短链([Discover 官方](https://www.discover.com/credit-cards/exclusives/sharediscover)) |
| Capital One | https://www.capitalone.com/credit-cards/refer-a-friend(受邀持卡人,账户内 "Refer a Friend" 磁贴) | 每卡一个唯一链接;条款原文(2025-11-13 修订):https://www.capitalone.com/credit-cards/lp/referrals/terms-and-conditions/ |

### 2.2 奖励金额与年度上限(2026 年最新核实值)

按**获批**计费,不按申请、更不按点击:

| 发卡行/卡 | 每个获批推荐 | 年度上限 | 来源 |
|---|---|---|---|
| Chase Sapphire Preferred/Reserve | 15,000 UR 点 | 100,000 点/年(2024 年为 75k,后上调) | [TPG 2025-07](https://thepointsguy.com/credit-cards/chase-sapphire-preferred-referral/), [Doctor of Credit](https://www.doctorofcredit.com/chase-sapphire-preferred-reserve-referrer-annual-max-bonus-increased-to-100000) |
| Chase Freedom Flex/Unlimited | $50–100 | $500/年 | [AwardWallet 指南](https://awardwallet.com/credit-cards/chase-refer-a-friend/) |
| Chase Marriott / Ink | 40,000 点 | 200,000 点/年 | 同上 |
| Amex Platinum | 15,000 MR(浮动,targeted 可至 45k) | **2026-04-08 起:每张卡每年最多 5 个推荐**(此前为点数池上限) | [FrequentMiler](https://frequentmiler.com/american-express-changes-referral-limits-to-5-per-year-per-card), [Doctor of Credit](https://www.doctorofcredit.com/american-express-now-limits-you-to-5-referrals-per-year) |
| Amex Gold | 10,000 MR(targeted 可至 40k) | 同上,每卡 5 个 | [TPG](https://thepointsguy.com/news/elevated-referral-bonuses-amex-platinum-gold) |
| Amex Blue Cash Preferred | $75 | 每卡 5 个 | [WellTraveledMile](https://welltraveledmile.com/amex-refer-a-friend) |
| Discover it 全系 | $50 或 $100 账单抵扣(miles 卡给 5,000 miles) | **$500/年**($50 档=10 人,$100 档=5 人) | [travelwithgrant](https://travelwithgrant.boardingarea.com/2024/07/24/discover-it-credit-card-100-referral-offer-earn-up-to-500-year-referral-links-needed), [maximizingmoney](https://www.maximizingmoney.com/credit-card-offers/discover-refer-a-friend-program-50-bonuses-for-both-parties-with-discover-credit-cards) |
| Capital One Venture X | 25,000 miles | 100,000 miles/年 | [thepointsparty](https://thepointsparty.com/articles/capital-one-refer-a-friend) |
| Capital One Venture/VentureOne | 10,000–20,000 miles | 50,000 miles/年 | 同上 |
| Capital One Quicksilver | $150 | $500/年 | 同上 |

**规模感**:这些上限意味着 refer-a-friend 全家桶一年理论天花板也只有几千美元等价物。它是零花钱,不是生意。**但它的战略价值在别处(见 §6):被推荐人常常拿到比公开申请更好的 welcome offer**(例如 2026-06 Sapphire 推荐链接里出现了公开渠道没有的 100k offer,[dannydealguru](https://dannydealguru.com/chase-sapphire-referrals-back/))——这给了我们一句诚实的文案:"通过我们的链接申请,有时比官网直接申的 bonus 更高。"

**税务注意**:美国 referral 奖励属于应税收入,发卡行会发 1099-MISC(Capital One 条款明写;IRS 口径见[Economic Times 汇总](https://economictimes.indiatimes.com/news/international/us/irs-alert-your-credit-card-rewards-could-be-taxed-heres-the-hidden-rule-to-know/articleshow/129900908.cms))。老板个人名义收款意味着这是个人收入,记账时要与公司 CPA 收入分开。

### 2.3 条款:公开传播到底允不允许?(逐家分解)

**这是本手册最重要的合规事实**,四家完全不同:

| 发卡行 | 公开传播条款 | 原文/证据 |
|---|---|---|
| **Discover** | ✅ **明确鼓励**:"Text, email or share your personal link on social media" 写在官方页面上。条款限制的是资格(被推荐人不能是现有持卡人等),不限制公开张贴 | [Discover 官方页](https://www.discover.com/credit-cards/exclusives/sharediscover) |
| **Capital One** | ⚠️ 无明确禁止公开张贴的条文;条款禁止的是 spam、骚扰、虚假陈述、欺诈,要求遵守商业邮件/电销法律;保留"sole discretion"总兜底。社区共识:社媒分享"generally acceptable" | [条款原文(2025-11-13)](https://www.capitalone.com/credit-cards/lp/referrals/terms-and-conditions/), [UpgradedPoints](https://upgradedpoints.com/credit-cards/capital-one-refer-a-friend-program) |
| **Chase** | ⚠️ 没有"仅限亲友"字样,但有**量化触发器**:"If 10 or more of your friends use the referral URL within a month to apply, at Chase's discretion you may not receive any bonus points"(单月 10 人以上使用,Chase 可酌情全部拒付);自用链接申请明确禁止 | [Doctor of Credit 引述条款](https://www.doctorofcredit.com/chase-sapphire-reserve-preferred-referral-links) |
| **American Express** | ❌ **明确禁止**。Amex UK 条款原文:"You must not market or promote this offer through paid advertising channels or to the public at large (i.e., on public blog sites, search engines or in sponsored ads)";US 条款的转述一致:仅限你认识的人,不得向公共受众分发 | [Amex UK 条款原文](https://www.americanexpress.com/uk/legal/refer-a-friend/terms-and-conditions.html), [Forbes 转述 US 条款](https://www.forbes.com/advisor/credit-cards/amex-refer-a-friend) |

### 2.4 执法现实(不是理论)

- **Amex 2019 年点数追回潮**:大规模追回 self-referral 所得 MR 点数(有 30k 即被追回的 datapoint),部分人**被永久剥夺生成推荐链接的权限**,MR 账户被锁无法转出;追回邮件引用条款"abuse, misuse or gaming"全权条款([Doctor of Credit](https://www.doctorofcredit.com/american-express-claws-back-referral-bonuses-for-self-refer-usage), [TPG](https://thepointsguy.com/news/amex-clawing-back-points-self-referrals), [DoC 权限剥夺](https://www.doctorofcredit.com/american-express-removes-some-users-ability-to-refer-friends))。
- **Chase 发警告信**:因单卡推荐超标发出"misuse of rewards program"信,威胁继续就关户([Doctor of Credit](https://www.doctorofcredit.com/chase-sends-out-letter-about-misuse-of-rewards-program-will-close-accounts-if-it-continues-referral-related))。
- **2026 年全行业收紧**:WSJ/Independent 报道发卡行开始关闭过度利用奖励体系的博主和网红账户,Amex CEO 在财报电话会上公开谈论用 AI 识别 gaming([Independent 2026-10](https://www.independent.co.uk/us/money/credit-cards-influencers-money-reward-points-b3074983.html))。
- **对 Plainsight 的推论**:
  1. **老板的持卡账户是稀缺资产**——一张被关掉的 Amex/Chase 卡损失的不只是推荐收入,是信用历史和卡片本身。公开产品中挂 Amex 个人推荐链接 = 用老板的账户赌博。**不建议。**
  2. Chase 的"月 10 人"触发器意味着:产品流量稍一起来,Chase 个人链接就会触发酌情拒付——挂了也白挂,还暴露模式。
  3. **Discover 是唯一可以安全公开挂的**:官方鼓励社媒分享,$500/年上限明确,且 Discover 卡恰好是新手/学生/secured 场景最常见的推荐结果( catalogue 里有 3 张)。
  4. Capital One 居中:条款无明文禁止,但"sole discretion"兜底 + 邀请制,风险自负,量小可做。

---

## 3. 美国 publisher/联盟路径全景

### 3.1 市场结构: layered, not open

直接引用调研结论:"The market is layered rather than open."网络层加入容易(Rakuten 注册不审核、CJ/Impact/FlexOffers 免费开户),但**品牌层才是真正的筛子**——每个发卡行单独审批,顶级发卡行基本不向小 publisher 开放:

- **Chase**:封闭网络,"direct sign-ups are almost never approved",只通过 Bankrate/CardRatings 等 curated 伙伴分发([brandID](https://brandid.app/blog/best-credit-card-affiliate-programs/))
- **Amex**:人工审核(high manual vetting),审网站美学、编辑标准、合规历史;自己官网无任何公开联盟入口([affweekly](https://affweekly.com/credit-card-affiliate-programs), [advertiserreview](https://advertiserreview.com/affiliate/programs/credit-card))
- **Capital One**:**持卡人门槛**——加入其联盟计划的前提是你自己持有 Capital One 卡;且只通过 FlexOffers/Bankrate 等伙伴接入([brandandpartners](https://brandandpartners.com/capital-one-affiliate-program))
- 市场集中度警示:"When it comes to credit cards, there is really only two players left: Bankrate & Credit Karma"——大量小网络其实都归这两家([Doctor of Credit](https://www.doctorofcredit.com/credit-card-affiliate-networks/))

### 3.2 逐网络明细

#### Bankrate Credit Card Network(Red Ventures)—— 美国主战场,一次申请接入大行

- 是什么:信用卡垂直的子联盟网络,CPA 制,覆盖 Amex/Chase/Discover/Capital One/Citi;提供专属 account rep、月结、联名方案、数据 feeds([pushlapgrowth](https://www.pushlapgrowth.com/affiliate-programs/bankrate-credit-cards))
- **费率不公开**,必须与 rep 谈;第三方口径 $50–$200/获批,30 天 cookie,仅限美国 publisher([guideblogging](https://guideblogging.com/credit-card-affiliate-marketing-programs))
- 独有点:用户点了你的 Bankrate 链接后**申请任何卡(不是你主推的那张)也算你的佣金**(同上)
- 有合规团队主动审查 publisher 的营销方式(保护发卡行品牌)
- 申请入口:https://www.bankratecreditcards.com/(实测 200),"I'm a Publisher"。难度评级"moderate, single application"([affweekly](https://affweekly.com/credit-card-affiliate-programs))

#### FlexOffers —— 门槛最低的入口,但大卡少

- 12,000+ 商户的 aggregator;**审批 1–2 个工作日**([FlexOffers 官方 FAQ](https://supportbeta.flexoffers.com/knowledge/i-filled-out-the-publisher-application.-when-will-i-be-approved));免费、无流量门槛,但要求流量转化率 ≥1%,低转化会被停用([alidropship 分析](https://alidropship.com/is-flexoffers-a-scam))
- 信用卡目录现状:**偏向 credit-building/secured/金融科技卡**(First Progress、Reflex、Fit、Gemini、Concora、Surge、Total Visa、Destiny),CPA 如 Concora $30/获批;顶级发卡行(Chase/Amex/Capital One)不在目录前列([FlexOffers 目录](https://www.flexoffers.com/affiliate-programs/financial-services/credit-cards))
- Net-60 付款,直接存款 $25 起付
- 申请入口:https://www.flexoffers.com/publishers/(实测 200)

#### CJ Affiliate —— 金融最深的传统网络

- 携带:Amex(北美)、Discover、USAA、Ally、Barclays、BofA、Citi、Wells Fargo、OpenSky、Upgrade、Credit One([advertiserreview](https://advertiserreview.com/affiliate/programs/credit-card), [affweekly](https://affweekly.com/credit-card-affiliate-programs))
- Amex 经 CJ 的口径:up to $200/获批,7 天 cookie(注意:有来源说 CJ 的 Amex 项目只对加拿大 partner 开放,说法冲突,以后台为准)([referly](https://www.referly.so/affiliate-programs/american-express))
- Discover 经 CJ:CPA $8–$40+/获批,30 天 cookie,只收美国流量([referly/discover](https://www.referly.so/affiliate-programs/discover-financial))
- 两层审批:网络开户免费容易,**品牌各自审批**;很多顶级卡项目是 invite-only;有品牌要求月独立访客 50,000 才审([affililist](https://www.affililist.com/blog/cj-affiliate-program))
- 警告:开户后 6 个月无产出会被停用([smartblogger](https://smartblogger.com/cj-affiliate-commission-junction))
- 申请入口:https://signup.cj.com/member/signup/publisher/(实测 200)

#### impact.com —— 平台层友好,品牌层是筛子

- 携带:Amex(列表在册)、Capital One Shopping(浏览器插件,$10/安装)、Credit Karma($6/注册,30 天 cookie)、Wells Fargo/Barclays/OpenSky/Upgrade/Credit One 等([impact marketplace](https://impact.com/partners/publishers-media-groups-partners), [wecantrack/creditkarma](https://wecantrack.com/programs/credit-karma-affiliate-program))
- 无网络级流量门槛;品牌层显示 "Not eligible to apply" 如果达不到其标准;一次最多批量申请 10 个品牌([impact 官方帮助](https://help.impact.com/partner/what-would-you-like-to-learn-about/platform-features/working-with-brands/applying-to-brands/find-and-apply-to-brands))
- **Credit Karma $6–7/注册是新产品冷启动的最佳练手 offer**:免费产品、转化门槛低、审批难度评级"低"([affweekly](https://affweekly.com/credit-card-affiliate-programs))
- 申请入口:https://partners.impact.com/signup(实测 200)

#### Rakuten Advertising —— 注册零审核,金融体量大

- 自称"金融服务交易量全球第一的网络":累计 1,000 万张信用卡、11.5 万笔贷款([Rakuten 金融页](https://rakutenadvertising.com/financial-services))
- **注册时不审核 publisher**(事后 Network Quality 团队可复查并终止),要求提供网站 URL、月访客/浏览量、税务信息([Rakuten 官方要求](https://pubhelp.rakutenadvertising.com/hc/en-us/articles/360060314292-Requirements-for-New-Publishers))
- 卡类 offer 存在但品牌层同样各自审批;Amex 特定卡活动有时会走 Rakuten([uppromote](https://uppromote.com/affiliate-directory/american-express/))
- 入口:https://rakutenadvertising.com/en-uk/publishers/(实测 200)

#### Awin —— 补充选项

- 无公开流量门槛,$5 押金(可退),人工审核目标 24 小时,之后各品牌单独审([favly](https://favly.com/awin-affiliate-program), [codiroo](https://codiroo.com/blogs/awin-affiliate-program-guide));有工具商列出 Amex Canada 在 Awin 有项目([affiliate-toolkit](https://www.affiliate-toolkit.com/program/american-express-canada-credit-cards),未经 Awin 官方确认)

### 3.3 典型 CPA 区间(美国,第三方口径汇总)

| 层级 | 发卡行 | 每获批 CPA |
|---|---|---|
| 顶级 | Chase / Amex / Citi | Chase $50–350+;Amex $100–400+;Citi $70–200+ |
| 中端大众 | Capital One / Discover / BofA / Wells / Barclays | Capital One $25–200+;Discover $8–100+;其余 $50–175+ |
| 信用建设/次级 | Petal / OpenSky / Upgrade / Credit One / Applied | $20–100+ |
| 免费产品 lead | Credit Karma | $4–7/注册 |

来源:[advertiserreview 汇总](https://advertiserreview.com/affiliate/programs/credit-card),交叉验证 [guideblogging](https://guideblogging.com/credit-card-affiliate-marketing-programs)("多数项目 $50–150/获批,Luxury Card 高达 $405")、[mylead](https://mylead.global/en/blog/credit-card-affiliate-programs)($50–200,部分至 $300)。

### 3.4 审批要求与获批概率( pre-revenue 现实)

各家人工审核的共同清单([brandID 2026 指南](https://brandid.app/blog/best-credit-card-affiliate-programs/),与各家条款交叉印证):

1. 15–20 篇真实金融内容(长文对比/教程,不是 launch page)——**Plainsight 的 66 张卡详情页 + 11 组 best 页 + 17 组 versus 页 ×2 语言正好是这种资产,这是我们已经拥有的最大筹码**
2. 每个页面可见的 FTC affiliate disclosure
3. 如实申报流量(审核方会用 SimilarWeb/Ahrefs 交叉验证,吹牛直接拒)
4. 合规承诺:不误导、不承诺批卡、不用 "pre-approved" 话术(CFPB/FTC 雷区)

获批概率诚实评估(无数字化统计,以下有据可依):
- 顶级发卡行直签:**低**。Chase 直签"几乎从不批准";Amex 人工审;Capital One 要持卡人身份。
- 网络层开户:**高**(Rakuten 不审;FlexOffers 1–2 工作日;CJ/Impact 免费)。
- 品牌层(中端以下 offer):**中**——有真实产品 + 内容 + 披露,比空壳内容站强。
- **决定性约束是流量与内容质量,不是网络**:"无流量申请是被拒的首要原因"([Reddit r/Affiliatemarketing 共识](https://www.reddit.com/r/Affiliatemarketing/comments/1ow8y5v/starting_from_scratch_difficulty_getting_approved))。Plainsight 的差异化叙事:**不是内容站,是用户在做决策的瞬间点击的工具**——这句话要用转化数据撑起来。

---

## 4. 加拿大 publisher 路径全景

### 4.1 发卡行 × 网络地图(2026-11 核实)

| 发卡行 | 在哪里 | 卡类 CPA(CAD) | 备注 |
|---|---|---|---|
| **Scotiabank** | Fintel Connect | **$110–175/获批**(另有目录口径 $99) | 14 张卡在册,30 天 cookie([Fintel Scotiabank 页](https://www.fintelconnect.com/brands/directory/scotiabank-affiliate-program), [APDB](https://www.affiliateprogramdb.com/brands/scotiabank-affiliate-program)) |
| **RBC** | Fintel Connect | 未公开("competitive CPA") | 按获批计([Fintel RBC 页](https://www.fintelconnect.com/brands/directory/rbc-affiliate-program)) |
| **BMO** | Fintel Connect | 卡类暂无;银行户 $100、按揭 $220 | ([Fintel BMO 页](https://www.fintelconnect.com/brands/directory/bmo-affiliate-program)) |
| **Amex Canada** | CJ(第三方口径;另有工具商称也在 Awin) | ~$200/获批,7 天 cookie(一处冲突口径"up to $350") | Amex 官网无公开联盟入口([APDB/Amex](https://www.affiliateprogramdb.com/brands/american-express-affiliate-program)) |
| **TD / CIBC / National Bank / PC Financial / Capital One Canada** | **Milesopedia Network**(集中签约) | 未公开,按获批 CPA | ([milesopedia.network](https://milesopedia.network),实测 200) |
| **Tangerine / Neo / KOHO / Borrowell** | Fintel Connect | 费率签约后可见 | Tangerine 明示只对加拿大居民申请人结算([Fintel Tangerine 页](https://www.fintelconnect.com/brands/directory/tangerine-bank-affiliate-program/)) |

### 4.2 Milesopedia Network —— 本次调研最重要的新发现

- 是什么:蒙特利尔的信用卡比较媒体(月 50 万访客)把自己的发卡行直签关系开放成**白标子网络**:你把它的比较器(或精选卡片)嵌入自己产品,按获批 CPA 分钱;它负责银行关系、合规、数据更新([milesopedia.network](https://milesopedia.network),[Grenier 报道](https://www.grenier.qc.ca/actualites/47973/laffiliation-un-futur-prometteur-pour-les-medias-dici))
- **签约覆盖"100% 加拿大最大银行",明示包括创作者单独几乎不可能拿到的:American Express、CIBC、TD、National Bank、PC Financial、Capital One**
- 门槛原文:"You have no banking relationship to open, no contract to sign and no threshold to reach"——**这是全加拿大门槛最低的加拿大卡变现通道**
- 对 Plainsight 的适配性问题:它是白标嵌入 iframe/工具,不是"给我链接我自己渲染"。需要在商务沟通中问清楚:是否支持纯链接级(deep link)接入、sub-ID 传递、按卡 CPA 表。**即使最终不嵌入,它也是 negotiating benchmark 和备选方案。**
- 入口:https://milesopedia.network/en/(实测 200)

### 4.3 Fintel Connect —— 加拿大金融垂直主网络

- 温哥华,自称唯一金融服务垂直网络,6,000+ publisher;审核"vet every publisher for relevant financial content experience"——比通用网络严,但明示欢迎"a financial blogger just starting out"([Fintel publishers](https://www.fintelconnect.com/publishers),[条款](https://www.fintelconnect.com/terms-and-conditions))
- 追踪支持 Custom ID(publisher CID):静态值自助生成,动态值需联系 account manager 开通([Fintel custom ID 官方博客](https://www.fintelconnect.com/fr/blog/optimize-results-using-fintels-customid/))——**Plainsight 的 per-click token 需要动态 sub-ID,申请后第一件事就是找 AM 开这个**
- 入口:https://app.fintelconnect.com/register(实测 200)

### 4.4 入门即变现的加拿大选项(无需等待)

| 渠道 | 门槛 | 收益 | 入口(实测) |
|---|---|---|---|
| **Wealthsimple super-referrer** | 低:公开表单,面向创作者 | 标准 $25/人 + super referrer 再加 $50/人(被推荐人 30 天内入金 $100+) | https://www.wealthsimple.com/en-ca/get-in-touch/super-referrer(200);[条款](https://promotions.wealthsimple.com/hc/fr-ca/articles/34899675215515-Super-prime-suppl%C3%A9mentaire-de-recommandation) |
| **KOHO 直营联盟** | 低:公开联盟页,无最低提现 | ~$20/入金用户 CPA(第三方口径) | https://www.koho.ca/affiliate/(200) |
| **Ratehub publisher** | 中:免费加入,但卡/贷/保险类要单独申请;"有最低要求,受众规模计入条款" | 费率获批后可见 | https://www.ratehub.ca/affiliate-program(200) |
| **Neo Financial** | 低–中:走 Fintel;学生大使计划 $50/推荐 | CPA 面议 | 见 §6 行动序列 |

### 4.5 反面教材与参照系

- **Hardbacon**:纯 SEO 套利信用卡 affiliate,2024 年 Google 算法更新击垮流量 → 破产,资产被 Plutera 收购([BetaKit](https://betakit.com/hardbacon-to-file-for-bankruptcy-after-google-search-changes-crush-affiliate-business))。**教训:不能纯靠 SEO,Plainsight 的叙事必须是"真实产品 + 真实用户留存"。**
- **GCR / creditcardGenius 返现分成**:证明加拿大消费者心智里"申请卡拿返现"成立(GCR 单卡返现最高 $200,GeniusCash 已发出 $6.4M)——详见 `docs/plans/rebate-share-design.md`,该模式只有在 CPA 到手后才可开启。
- **creditcardGenius 本身不接受第三方 publisher**——它是参照物不是渠道([其披露页](https://creditcardgenius.ca/disclosure))。

---

## 5. 获批前能变现什么:诚实的过渡 playbook

按"今天就能做"到"需要数月"排序。**核心认知:这阶段的每一分钱都是小钱,真正的产出是(a) 不犯合规错误,(b) 积累转化证据,(c) 建好对账基建,让大钱到来时接得住。**

### Tier 0 —— 本周,零审批

1. **Discover 个人推荐链接**(老板或家人持有 Discover 卡前提下):唯一官方鼓励公开分享的 refer-a-friend。catalogue 里 3 张 Discover 卡(含 secured 和学生卡——恰好是新手最常被推荐的)可以立即换上真实个性化链接。上限 $500/年/人,诚实地说这是零花钱,但它是**端到端验证归因链条的第一个真实转化数据**。注意上限是按"生成链接的持卡人"计的——家庭里两位持卡人各有独立的 $500/年,这是合规的玩法(被推荐人必须是真实申请人本人,禁止 self-referral)。
2. **Wealthsimple super-referrer 申请**(加拿大,当天可提交):如果 Plainsight 有投资/闲置现金场景的内容,super-referrer $50+$25/人是加拿大 currently 公开渠道里单人收益最高的。
3. **KOHO 联盟申请**(加拿大,当天可提交,无最低门槛)。
4. **把"申请材料包"做出来**:导出 `/api/cards/go` 上线以来的点击数据(按卡、按 surface、按日),加上 66 张卡详情页/versus 页的清单,做成一页 PDF。这是所有人工审核场景的核心资产(详见 §7 基建缺口——现在还没有导出端点,需要先手动 SQL)。

### Tier 1 —— 1–4 周(免费开户,低门槛 offer 先跑)

5. FlexOffers 开户(1–2 工作日批),先跑 credit-building 类 offer(Concora $30 等)验证端到端:点击 → sub-ID → 网络报告 → 对账。**目的不是 $30,是把对账管道在真实金钱上跑通。**
6. impact.com 开户,申请 Credit Karma($6–7/注册,低门槛)——免费产品转化率高,快速积累"网络报告 ↔ 本地账本"对账经验。
7. Fintel Connect 注册 + 申请 Tangerine/Neo/Scotia(人工审,1–3 周);同时问 AM 开动态 Custom ID。
8. Milesopedia Network 联系(问清 deep link / sub-ID 支持)——如果支持纯链接接入,这是加拿大卡的 instant 全覆盖方案(Amex/CIBC/TD/NB/PC/Capital One 一次到位)。

### Tier 2 —— 1–3 个月(有转化记录后)

9. CJ 开户申请 Amex(北美)+ Discover。CJ 品牌层爱看既有转化证据。
10. Rakuten Advertising 开户(注册不审)扫一遍金融 offer 库存。
11. Bankrate Credit Card Network 申请——带上材料包 + Tier 1 的真实转化数据。**这是美国大卡的主入口,值得等弹药足了再打。**
12. Capital One 路径:老板若持有/申请了 Capital One 卡(如 secured 或 Quicksilver),既解锁 refer-a-friend,也满足其联盟计划的持卡人前提。

### Tier 3 —— 3–12 个月(规模阶段)

13. 有 20–50 个真实 approval 记录后,找 Scotiabank/Amex 谈直签或更高 CPA(加拿大银行的联盟经理最在意 approval rate,不是点击率)。
14. 评估返现分成模式(见 `docs/plans/rebate-share-design.md`):只有当 CPA > 返现额 + 运营成本时开启,且必须在网络申请时申报 cashback-sharing 模式,不能偷跑。
15. 美国流量起来后再回头补 Bankrate 谈判筹码,形成"Bankrate(美)+ Fintel/Milesopedia(加)"的双网络骨架。

### 时间梯的现实校准

- 网络层开户:1–2 工作日(FlexOffers)到即时(Rakuten)
- 品牌层审批:1–4 周常见,**拒绝通常不给理由**——所以材料包和披露合规必须在申请前就位,宁可晚一周
- 第一笔佣金到账:点击后 2–4 个月(approval → lock → NET-30/60 付款周期,见 `docs/plans/rebate-share-design.md` §2.1)
- **从申请到稳定月入的诚实预期:3–6 个月。任何更短的说法都是自欺欺人。**

---

## 6. 老板必须亲自做的事(任何代码都替代不了)

### 6.1 申请清单(按优先级,全部免费)

| # | 动作 | 入口 | 预期周期 |
|---|---|---|---|
| 1 | FlexOffers publisher 开户 | https://www.flexoffers.com/publishers/ | 1–2 工作日 |
| 2 | impact.com partner 开户 → 申请 Credit Karma | https://partners.impact.com/signup | 开户即时,品牌审 1–2 周 |
| 3 | Fintel Connect 开户 → 申请 Tangerine/Neo/Scotiabank/RBC | https://app.fintelconnect.com/register | 1–3 周人工 |
| 4 | Milesopedia Network 联系/申请 | https://milesopedia.network/en/ | 未知,直接问 |
| 5 | Wealthsimple super-referrer 表单 | https://www.wealthsimple.com/en-ca/get-in-touch/super-referrer | 数天 |
| 6 | KOHO 联盟 | https://www.koho.ca/affiliate/ | 数天 |
| 7 | CJ publisher 开户(备着,品牌层等有证据再申) | https://signup.cj.com/member/signup/publisher/ | 开户快;品牌层另计 |
| 8 | Rakuten Advertising 开户 | https://rakutenadvertising.com/en-uk/publishers/ | 注册不审 |
| 9 | Bankrate Credit Card Network(Tier 2 阶段再申) | https://www.bankratecreditcards.com/ | 需与 rep 谈,无公开 SLA |
| 10 | Ratehub(加拿大,备选) | https://www.ratehub.ca/affiliate-program | 卡类单独审批 |

### 6.2 申请话术的核心叙事(统一口径)

所有申请表"描述你的网站/推广方式"一栏,用同一个故事(按实际语言润色):

> Plainsight is a read-only personal finance app (live, production) whose users connect real bank accounts. Card recommendations are computed from each user's actual spending, and the apply click happens at the moment of decision — not while reading an article. We publish 66 per-card terms pages, 11 best-of comparisons and 17 head-to-head pages in two languages. We never promise approval, never use "pre-approved" language, rank purely by user math, and disclose compensation wherever links are compensated.

**绝不夸大流量**——审核方用 SimilarWeb 交叉验证,吹牛直接拒且留记录。

### 6.3 个人持卡策略(解锁 refer-a-friend,按居住地分支)

**如果老板在美国(或有 SSN/ITIN + 美国信用记录):**

| 优先级 | 卡 | 理由 |
|---|---|---|
| 1 | **Discover it Cash Back**(无年费) | 唯一能合规公开挂的推荐链接;secured/学生版是新手推荐常客 |
| 2 | Capital One Quicksilver 或 VentureOne(无年费) | 满足 C1 联盟计划的持卡人前提;refer-a-friend $150/Quicksilver 获批;条款未禁止公开分享(灰色,量小可控) |
| 3 | Chase Freedom Flex/Unlimited(无年费) | $50–100/获批,但月 10 人触发器 → 只在私域/小规模用,不建议挂公开页 |

**避免**:为了推荐链接去持有高年费卡(CSP $95、Amex Gold $325)——年上限 5 人 × 15k 点的收入覆盖不了年费,除非卡本身对老板有用。

**如果老板在加拿大:**

- 加拿大 refer-a-friend 基本是银行账户/投资账户裂变(Tangerine $50×6、Simplii $125/人、Wealthsimple $25+),**信用卡 C2C 推荐在加拿大几乎不存在**(Amex Canada 有,但同受公开传播限制)——加拿大侧变现**必须走网络**,个人持卡策略帮不上忙,优先级让给 §6.1。
- Amex Canada 有个例外渠道:**Partner Portal / Business Alliance Program**,商业卡推荐最高 $15,000/获批——门槛高,但如果 Plainsight 未来做小微商业场景值得知道([milesopedia 调研引用](https://www.americanexpress.com/canada/partenairespluscanada))。

**跨境彩蛋**:Nova Credit 让加拿大人可以凭加拿大信用记录申 Amex US 卡——如果老板有加拿大信用史但没有美国信用史,这是拿美国卡的现实路径(catalogue 的 newcomer_notes 已有此事实)。

### 6.4 生成个性化链接的标准操作(每张卡 5 分钟)

1. 登录发卡行账户 → Refer-a-Friend 入口(§2.1 表格)
2. 复制该卡专属链接,**自己先点开验证**:落地页应该显示该卡的申请页 + 当前的 welcome offer(截图存档——offer 会变)
3. 把链接交给开发侧贴入 catalogue(见 §7 的链接模型——不是直接覆盖 `referral_url` 字符串了事)
4. 在账本里记一行:哪张卡、哪天生效、年度已用名额(Amex 每卡 5 个、Chase 月 10 人、Discover $500)

### 6.5 税务与主体

- 美国网络付款前要 W-9(美国人/实体)或 W-8BEN(非美个人/实体);**referral 奖励进个人账户会收 1099-MISC**,CPA 进公司账户走公司收入——两者别混。
- HANDOFF 里早有的判断仍然成立:"no affiliate links until the owner has a company and program approvals"。公司主体(Dodo 注册同一批动作)是这一切的前置。

---

## 7. Plainsight 产品现在该实现什么(精确缺口清单)

**已存在且正确**:`/api/cards/go` 跳转网关;`ps_referral_clicks` 账本(token、user_id、card_id、surface、state、commission/rebate 字段);状态机设计(clicked → approved → payable → paid / forfeited);funnel 计数。**缺的是以下六块,按优先级排列。**

### P0-1. Sub-ID 注入:让 token 真正"骑"在链接上(目前最大的洞)

现状:`card_go()` 生成 token 后 302 到裸 `dest`,token 只留在了我们自己库里。改造:

```
1. catalogue 的链接从单一 referral_url 字符串升级为结构:
   link = {
     "template": "https://track.flexlinks.com/...?a=123",   # 网络给的原始链接
     "network": "flexoffers" | "cj" | "impact" | "awin" | "rakuten" | "fintel" | "milesopedia" | "referafriend" | "direct",
     "subid_param": "fobs" | "sid" | "subId1" | "clickref" | "u1" | "cid" | None,
     "subid_supported": true/false,     # refer-a-friend 链接 = false
   }
2. card_go() 重定向前:if link.subid_supported:dest = append_param(template, subid_param, token)
3. 无法注入的(refer-a-friend)记 token 照记——但报告层要标记"此类点击只能按月按卡汇总对账"
```

各网络 sub-ID 参数名(已核实):

| 网络 | 参数 | 来源 |
|---|---|---|
| impact.com | `subId1`/`subId2`/`subId3`(另有 sharedId,品牌可见) | [impact 官方帮助](https://help.impact.com/partner/what-would-you-like-to-learn-about/platform-features/tracking/tracking-links/link-parameters/sub-id-and-shared-id-parameters-explained-for-partners) |
| CJ | `sid`(自由文本 SubID,附加在链接尾;出现在 transaction detail 报告里) | [TUNE 的 CJ 集成文档](https://support.tune.com/hc/en-us/articles/33083663998871-Integrating-with-CJ-Affiliate), [enactsoft 的 CJ 标识符指南](https://www.enactsoft.com/resources/cj-affiliate-integration#19-toc-title) |
| FlexOffers | `fobs`,`fobs2`…`fobs5` | [FlexOffers 官方 FAQ](https://supportbeta.flexoffers.com/knowledge/how-do-i-modify-my-link-adding-campaign-ids-or-subids) |
| Awin | `clickref` | [Awin wiki](https://wiki.awin.com/index.php?title=Publisher_Click_Ref_DE&direction=next&oldid=46599&printable=yes) |
| Rakuten | `u1`(deep link 上) | [Rakuten 官方 deep link 文档](https://pubhelp.rakutenadvertising.com/hc/en-us/articles/360061672251-Deep-Links-Overview) |
| Fintel Connect | Custom ID / publisher CID(静态自助;**动态需 AM 开通**) | [Fintel 官方博客](https://www.fintelconnect.com/fr/blog/optimize-results-using-fintels-customid/) |
| Milesopedia | 未知——商务沟通第一件事就问这个 | — |

token 本身的格式已经合规:12 字符 urlsafe, alphanumeric 为主(Fintel 要求 <100 字符、无 `=,#&`;各家普遍要求无 PII——token 是随机的,天然无 PII,而 **user_id 绝不能进 sub-ID**,那是内部主键且可能构成 PII 传递)。

### P0-2. Owner 端对账与导出(现在什么都没有)

```
GET /api/referrals/report.csv?days=90     → token,day,card_id,surface,state,commission_cents(登录态限定 owner)
GET /api/referrals/stats                  → 已有的 referral_stats 暴露出来:按状态/按卡/按 surface 的漏斗
POST /api/referrals/{token}/state         → body {state, commission_cents, notes}:把网络月报人工录入
```

工作流(在 postback/API 自动化之前):每月网络出报告 → 按 sub-ID 匹配 token → 批量录入 state/commission → 导出对账表。这就是为什么 sub-id 必须逐点击唯一:**网络报告里每一行转化都直接给出我们的 token,对账是 lookup 不是猜**(store.py 注释原话)。
提醒:PSQL 里 `user_id` 字段仅供 owner 内部使用,导出 CSV 不应对外分享。

### P1-3. 申请证据包自动化

`/api/referrals/evidence`(owner-only):近 90 天卡片页浏览(funnel 已有)、apply 点击、按卡分布、按 surface 分布、国家分布的一页 JSON/HTML。这就是 §5 Tier 0-4 的材料包,手工做第一次,然后产品化。

### P1-4. 披露 UX(合规前置,获批前必须就位)

- 卡片详情页/比较页/匹配结果页的 apply 按钮旁,加可见披露(EN+ZH):"Compensated partner link" / "付费合作链接"——**第一笔 compensated 链接上线之日同步上线**;refer-a-friend 链接严格说也要披露利益关系("the owner of this site earns a referral bonus"),FTC 的 material-connection 逻辑不分 CPA 还是个人 bonus([FTC endorsement 指南](https://web.archive.org/web/20260101014024/https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking);加拿大侧见 [Ad Standards 披露指南](https://adstandards.ca/wp-content/uploads/Ad-Standards-Influencer-Marketing-Disclosure-Guidelines-2025-10-08.pdf))
- 排序可以**把佣金价值作为输入之一**,因为变现是生意本身;但必须同时讲清用户数学和这层商业关系。CFPB Circular 2024-01 把 comparison tool 的 steering 定性为 abusive,所以补偿权重、披露和用户价值都必须透明,不得暗箱或误导([CFPB](https://www.consumerfinance.gov/compliance/circulars/consumer-financial-protection-circular-2024-01-preferencing-and-steering-practices-by-digital-intermediaries-for-consumer-financial-products-or-services/))

### P2-5. 链接健康监控

refer-a-friend 链接会失效(offer 轮换、DoC 报道过 Discover 旧链接整体失效:[DoC PSA](https://www.doctorofcredit.com/psa-old-discover-referral-links-no-longer-work-share-new-referrals));网络链接会被品牌方下线。一个周级 cron:HEAD 请求 catalogue 里所有 compensated 链接,非 200 告警。`welcome.expires` 字段已有先例,链接也需要 `link_verified_at`。

### P2-6. 多链接槽位(过渡期特有需求)

同一张卡在过渡期可能同时有:个人 refer-a-friend 链接(上限低)+ 网络链接(未获批)。获批切换时应是**数据变更不是部署**(现架构已支持)。预留 `link_priority`/生效日期字段,避免手工改字符串出错。

---

## 8. 红线清单(违者丢的不只是钱)

1. **Amex 个人推荐链接永不挂公开页面**——账户关停 + 点数追回是有案可查的(§2.4)。
2. **Chase 个人链接有月 10 人隐形天花板**——公开产品流量稍大即触发,只适合私域。
3. **不用 "pre-approved"/承诺批卡的话术**(CFPB/FTC 雷区);不夸大流量(网络用 SimilarWeb 核验);不在申请时隐瞒 cashback-sharing 计划(网络条款禁止 incentivized clicks,除非申报为返现分成)。
4. **user_id 不进 sub-ID**(PII + 内部主键外泄);披露先行;排序永不售卖——卖了就是 LendEDU([FTC LendEDU 案](https://www.ftc.gov/news-events/news/press-releases/2020/05/ftc-finalizes-settlement-lendedu-case-related-deceptive-rankings-fake-reviews))。
5. **远离灰色 lead-gen**(参见 `docs/plans/affiliate-programs.md` 对 "Financeify" 的打假);邮件营销严守 CASL。
6. 发卡行 C2C referral 的收入进个人账户 vs 网络 CPA 进公司账户——记账分开,税务形式不同(1099-MISC vs 营业收入)。

---

## 9. 一张图记住全局

```
今天                          1-4周                        1-3月                       3-12月
│                             │                            │                           │
├─ Discover 个人链接(合规)   ├─ FlexOffers 低端卡跑通对账   ├─ CJ: Amex/Discover        ├─ 直签谈判(20-50 approvals 后)
├─ WS super-referrer 申请     ├─ Impact: Credit Karma      ├─ Rakuten 金融库存          ├─ 返现分成模式评估开启
├─ KOHO 联盟申请              ├─ Fintel: Tangerine/Neo/Scotiabank ├─ Bankrate CCN(美国主战场) ├─ Bankrate(美)+Fintel/Milesopedia(加)双骨架
├─ 材料包 v1(手工 SQL)       ├─ Milesopedia: Amex/CIBC/TD 加拿大全覆盖?│                    │
│                             │                            │                           │
产品侧(与上面并行,不依赖任何审批):
P0 sub-ID 注入 + 对账导出 → P1 证据包 + 披露 UX → P2 链接健康监控 + 多链接槽位
```

**归因修复的本质一句话**:我们已经有了"收费站"(`/api/cards/go`)和"账本"(`ps_referral_clicks`),现在要做的是把发票号(token)真正写到用户手里那张票上(sub-ID 注入),并给老板一个能对账的窗口(导出/状态端点)。这两件事不依赖任何人的批准,本周就该做完。
