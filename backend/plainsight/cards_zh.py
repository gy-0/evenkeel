"""Simplified Chinese translations of the card catalogue's fine print.

The English originals live in `cards.CARD_DATA` as issuer-fact records; this module is their
parallel Chinese text, keyed by card id, following the same display-time pattern as
`reason_en`/`reason_zh`. Translation only — every number, cap, percentage, date and mechanism
is kept verbatim from the English source, and no catalogue fact lives here. Card, program and
brand names stay in their official Latin spelling; amounts keep the card's home-currency `$`.

Terms used consistently:
- `X 美分/点` — the per-point cash value (English "cpp")
- `上限` — a spending cap; `合并上限` when several categories share one
- `加成类别` — accelerated/bonus categories; `基础比例` — the base rate
- `开卡奖励` — the welcome offer; `首年年费返还` — first-year fee rebate/waiver
"""

# Per-card fine print (the "notes" field). Keyed by card id.
NOTES_ZH: dict[str, str] = {
    # ---- Canada --------------------------------------------------------------------------------------------
    "amex-cobalt-ca": "年费自 2025 年 11 月 5 日上调后为每月 $15.99（全年 $191.88）。加成的多倍积分仅限加拿大境内消费。2024 年 10 月起直接订旅行只有 1x。积分可按 1:1 转到 Aeroplan/Avios/Flying Blue。",
    "amex-gold-rewards-ca": "每年 $100 Amex Travel 报销。4 次 Plaza Premium 休息室。餐饮只有 1x——吃这方面比 Cobalt 弱不少。",
    "bmo-cashback-mastercard": "加拿大免年费现金卡里最高的非促销买菜返现。没有最低收入要求。",
    "bmo-cashback-world-elite-mastercard": "按月计算的上限让大额集中的消费很吃亏。收入要求 $80k/$150k。",
    "cibc-aeroplan-visa-infinite": "年费 2027 年 1 月 12 日从 $139 涨到 $159。本人加最多 8 位同行人可免费托运首件行李。Journie 加油每升省 10 分。",
    "cibc-dividend-visa": "满 $10 起随时可兑。家庭收入最低 $15k。另有学生版本。",
    "cibc-dividend-visa-infinite": "加成上限是双重触发：全年总消费 $50k 或加成类别消费 $20k，先到为准；每年 12 月账单后重置。收入要求 $60k/$100k。",
    "neo-world-mastercard": "2026 年 6 月改版：三个套餐同时只能启用一个，每 90 天可换一次。Neo 合作商户平均额外返 5%。收入要求 $50k/$80k。",
    "pc-financial-world-elite-mastercard": "积分只能在 Loblaw 体系门店按 $10 的整倍数兑换，永远兑不了现金。收入要求 $80k/$150k。",
    "rbc-avion-visa-platinum": "固定每 $1 积 1 分，没有加成类别。任何航空随时可订。70k 开卡奖励已于 2026 年 11 月 25 日截止——RBC 会轮换奖励。",
    "rogers-red-world-elite-mastercard": "2026 年 11 月 18 日关键变化：不再有等效 3% 的玩法，改为 Rogers 消费固定返 5%，积分按每点 1 美分兑换。同日取消旅行取消险；5 天 Roam Like Home 漫游在 2027 年 1 月 12 日改为每年 $75 漫游报销。收入要求 $80k/$150k。",
    "scotia-momentum-visa-infinite": "4% 档和 2% 档各有独立的 $25k 上限。返现每年 11 月以账单抵扣形式发放一次，不能随用随取。",
    "scotiabank-gold-amex": "免外币手续费，但加成比例只适用于加元消费——外币消费只有 1x。Scene+ 兑旅行/杂货严格每点 1 美分，兑账单抵扣只有每点 0.67 美分。附属卡每年 $29。",
    "scotiabank-passport-visa-infinite": "旗舰级免外币手续费 Visa。每年 6 次 DragonPass 休息室。年消费满 $40k 另送 10k 积分。注意：没有加油加成。",
    "simplii-cash-back-visa": "返现按年入账。家庭收入最低 $15k。",
    "tangerine-money-back-world-mastercard": "最多 3 个自选类别返 2%（返现存入 Tangerine 储蓄账户可解锁第三个），其余 0.5%，没有上限。收入要求个人 $50k/家庭 $80k。另有普通版 Money-Back：收入要求 $12k，返现规则相同。",
    "tangerine-rewards-world-elite": "2026 年 9 月左右推出——Tangerine 首张高端卡。Scene+ 严格按每点 1 美分兑换。年消费满 $30k 每年送 10,000 分（$100）；DragonPass 休息室；附属卡每张 $30。收入要求个人 $80k/家庭 $150k，或持有 $400k 资产。",
    "td-aeroplan-visa-infinite": "持卡人加最多 8 位同行人乘坐加航可免费托运首件行李。每 48 个月报销 $100 NEXUS 申请费。",
    "td-cash-back-visa-infinite": "每个奖励类别各有独立的 $15k 年度上限。满 $25 起随时可兑。收入要求 $60k/$100k。",
    "triangle-world-elite-mastercard": "CT Money 只能在 Canadian Tire 体系内使用——按商店卡看待。收入要求 $80k/$150k。",
    "wealthsimple-visa-infinite": "最关键的披露：这张卡本身每月收费 $20（每年 $240），只有在 Wealthsimple 资产满 $100k，或每月有 $4,000+ 工资直接存入 WS 支票账户的客户才自动免除。这里按 $0 建模（假设够格减免）——如果你不够格，实际价值比图上低 $240/年。已全面开放（不再是邀请制）；魁北克现在也可以申请。每年 6 次休息室，免外币手续费。资产满 $100k 是金属卡。",
    "mbna-rewards-world-elite": "魁北克居民不可申请。积分兑旅行每点 1 美分，兑现金只有约每点 0.83 美分——这里采用保守的现金估值，兑旅行的人实际能多好约 20%。每年生日奖励约为上年所获积分的 10%（上限 15k 分，约 $125），是模型看不到的真实持续加成。收入要求 $80k/$150k。",
    "national-bank-world-elite": "低调的尖子生：每年 $150 旅行报销（停车、选座、行李、休息室费用），旅行的人用它足可抵消 $150 年费——等效年费为零，但模型没有把报销从年费里扣掉，因为不旅行的人用不上。持卡人加一位客人可无限次使用蒙特利尔机场（YUL）的 National Bank 休息室。旅行保险最长 60 天——对长者来说是同类最佳。收入要求 $80k/$150k。",
    "desjardins-cash-back-world-elite": "目前完全没有开卡奖励（2026 年 11 月核对）——对一张 $100 年费的卡来说很少见。返的是真金白银，不是积分。保险扎实，含手机险。收入要求 $80k/$150k。",
    "brim-world-elite": "Brim 仍在加拿大发卡（2026 年 11 月确认在售）。本质上是打折的保险卡：$5M 紧急医疗、旅行取消/中断——$89 买到堪比 $150+ 卡片的保险包。返现已被砍到固定 1%，外币手续费 1.5%（旧宣传里的免外币手续费已过时）。广告里最高 $500 的首刷奖励是逐个合作商户的零碎优惠，结构上不可能拿满——未计入模型。收入要求 $80k/$150k。",
    "rbc-avion-visa-infinite": "Avion 积分：兑任意旅行保底每点 1 美分；按航空里程兑换表在中短途可到每点 2 美分以上——理想情况，未计入模型。任何航空、无 blackout 日期。可转 WestJet/BA Avios/Cathay。收入要求 $60k/$100k——比大多数高端卡门槛低。绑定 Petro-Canada：每升省 3 分，积分还多 20%。",
    "amex-platinum-ca": "签账卡（无预设额度），报销才是本体：每年 $200 餐饮 + $200 旅行报销，会用的人相当于把 $799 年费降到约 $399——未计入模型，因为用不上的报销一文不值。加拿大最强休息室权益：Centurion + Plaza Premium + Priority Pass。酒店会籍、Fine Hotels+Resorts。MR 积分在每点 1 美分保底之外还可 1:1 转 Aeroplan/Avios。",
    # ---- United States -------------------------------------------------------------------------------------
    "amex-blue-cash-everyday": "每年 $84 Disney 流媒体报销。",
    "amex-blue-cash-preferred": "每年 $120 Disney 流媒体报销（需登记）。",
    "amex-gold": "每年报销合计最高 $424：$120 Uber Cash、$120 餐饮报销、$100 Resy 报销、$84 Dunkin 报销（全部需要登记）。",
    "apple-card": "没有任何费用。2% 基础返现以 Apple Pay 支付为前提；刷实体卡只有 1%。实际上仅限 iPhone。发行方交接：Goldman Sachs 正把该计划移交给 Chase（2026 年 1 月 7 日宣布，预计 2027 年内完成交割）——目前账户仍在 Goldman 系统上运行，交接期间奖励和费用不变。",
    "bofa-travel-rewards": "有 Preferred Rewards 会强很多（BofA/Merrill 余额 $20k+ 加成 25-75%）。不可转航空酒店伙伴。",
    "capital-one-platinum-secured": "$0 年费、免外币手续费，向三大征信局报告，6 个月后有机会自动提额。",
    "capital-one-quicksilver-secured": "主流押金卡里回报最高；会自动审核升级为非押金卡。",
    "capital-one-quicksilverone": "$39 年费：按 1.5% 返现算，年消费约 $2,600 才能打平免年费卡。",
    "capital-one-savor": "$95 年费的旧版 Savor 已于 2024 年 7 月停止接受新申请；这是目前唯一可新办的 Savor。",
    "capital-one-venture-rewards": "里程兑旅行每点 1 美分，兑现金只有每点 0.5 美分。每 4 年 $120 Global Entry/TSA 报销。",
    "capital-one-ventureone": "罕见的免年费又免外币手续费卡。前 15 个月购物 0% 利率（introductory APR）。",
    "chase-freedom-flex": "2026 年新增：免外币手续费。忘记按季手动激活的话，轮换类别消费只有 1%。",
    "chase-freedom-unlimited": "积分兑现金严格每点 1 美分。外币手续费 3%。",
    "chase-sapphire-preferred": "每年 $100 Chase Travel 酒店报销。每 4 年最高 $120 Global Entry/TSA PreCheck/NEXUS 申请费报销（2026 年 6 月调整新增）。转点 Hyatt/United 可超过每点 1.25 美分。10% 周年积分奖励已在 2026 年 6 月调整中取消。",
    "chase-sapphire-reserve": "$795 年费只有当你自然而然用得上各项报销时才值：$300 旅行报销自动抵扣，其余都是优惠券式的零散报销。休息室是最核心的权益。附属卡每位 $195/年。",
    "citi-double-cash": "以 ThankYou Points 形式累积：消费时每 $1 积 1 分，还款时再积 1 分（合计 2%），可按 1:1 兑现金。1:1 即 1 分 = 1 美分。",
    "citi-strata-premier": "每年 $100 酒店权益（需经 Citi Travel 预订满 $500 的住宿）。",
    "discover-it-miles": "里程固定每点 1 美分——实际相当于 1.5% 返现卡（首年 3%）。虽然免外币手续费，境外接受度偏弱。",
    "discover-it-secured": "2026 年 10 月改版重发：押金 $49/$99/$200，额度至少 $200。",
    "discover-it-student-cash-back": "前 6 个月购物 0% 利率（introductory APR）。好学生奖励已于 2021 年取消。",
    "paypal-cashback-mastercard": "没有开卡奖励。获批门槛约 640 分。被拒不影响信用分。",
    "robinhood-gold": "annual_fee_cents 如实建模为每年 $50 的 Robinhood Gold 会员费——卡片本身不收年费，但必须持有年费套餐的 Gold 会员才能申请和保留（$5/月的套餐不符合；会员严格说不是卡费，但它是真实的入场成本，所以计入价格而不是让这张卡显得免费）。Gold 会员还附带其他价值：未投资现金 3.6% 年化利率、IRA 3% 匹配等——券商用户反正都会付。获取方式：2026 年末仍是邀请/等候名单制（先登记占位，再等邮件窗口）；另有一个 Credit Karma 独家版本不要求 Gold 会员，但无法通过 Robinhood 直接申请。外币手续费陷阱：2026 年 7 月 1 日或之后开户的账户收 3% 外币手续费——之前开户的账户保持 0%，网上大量过时评测仍声称免外币手续费。旅行权益：经 Robinhood 旅行渠道 5x、旅行中断保障、Visa Signature 权益。虚拟/一次性卡号；最多 5 位免年费附属卡（不限年龄）。不锈钢卡片（附属卡为塑料卡）。由 Coastal Community Bank 为 Robinhood Credit, Inc. 发行。",
    "us-bank-altitude-go": "连续用卡 11 个月后每年有 $15 流媒体报销；没有 US Bank 既有关系的话获批率较低。",
    "us-bank-cash-plus": "每季度需要手动激活——忘了就全部只有 1%。",
    "wells-fargo-active-cash": "真正无上限的固定 2% 返现。Visa Signature 附手机保障。",
    "wells-fargo-autograph": "可以说是最强的 $0 年费旅行积分卡：餐饮/旅行/加油/交通/流媒体无限 3x、免外币手续费、Visa。不可转航空酒店伙伴。",
    "zolve-classic": "非押金卡，无需押金。奖励为 ZPoints 积分：兑账单抵扣需攒满 1,000 分以上（约等于基础比例消费 $1,000），积分赚取后 12 个月过期。按 2026 年 9 月版持卡人协议，外币手续费 3%（境外处理的美元交易也收）。APR 约 35%。仍在开放的最后一张无 SSN 新移民卡——Deserve EDU 2025 年 8 月关闭、Firstcard 2026 年 2 月停办、Petal 并入 Tilt。2026 年有不少服务投诉（系统迁移后重复扣款、卡片被冻结）；不支持预借现金、余额转账，也不能办附属卡。它只是过渡卡：合约规定长期居住在美国境外属于违约。",
    "delta-skymiles-gold-amex": "核心价值没有按家庭建模：乘坐 Delta 航班时持卡人加最多 8 位同行人首件托运行李免费（单程约值 $40）；日历年消费满 $10k 送 $200 Delta Flight Credit；TakeOff 15。对一年哪怕只飞两次 Delta 的家庭，光行李费节省就远超模型数字。",
    "united-explorer": "年费在 2025 年调整中从 $95 涨到 $150。核心未建模价值：持卡人加一位同行人乘坐联航首件托运行李免费（单程约值 $40）、每年两张 United Club 休息室券。受 Chase 5/24 规则约束。",
    "southwest-rapid-rewards-plus": "年费 $99 从第一张账单起收。Southwest 开始对托运收费后的核心未建模权益：持卡人加同一订单最多 8 人首件托运行李免费（每件单程约 $35）。周年送 3,000 积分（约 $39）。2027 年起积分不再计入 Companion Pass 资格。",
    "hilton-honors-amex": "希尔顿积分价值只有约每点 0.5 美分，名义倍数换成现金要打对折——这里的比例已经折算过了。自动银卡会籍。最好的免年费酒店卡，而且作为一张 $0 卡，餐饮/买菜/加油上也真的有竞争力。",
    "marriott-bonvoy-boundless": "核心权益未计入模型：每年周年送一晚免房（最高 35k 积分，可补差价升级），通常值 $150-250——一年只要好好住一次，仅此一项就超过 $95 年费。每年送 15 个精英房晚。受 Chase 5/24 规则约束。",
    "ihg-one-rewards-premier": "IHG 积分价值只有约每点 0.5 美分。未建模价值：周年免房最高 40k 积分（通常值 $120-200+），覆盖了 $150 年费的大头；积分房晚住四免一；自动白金精英会籍。受 Chase 5/24 规则约束。",
    "bilt-blue": "Bilt 2.0（2026 年 1 月）：旧 Wells Fargo 版已成历史。房租从你绑定的银行账户 24 小时内扣款——不走信用额度——所以不收手续费。积分兑房租保底约每点 0.55 美分；转点伙伴（Hyatt、Aeroplan）可超过每点 1 美分，但不作保守估值。条款 2027 年 1 月 1 日再变。获批时送的 $100 Bilt Cash 未计入（会过期、不可转换）。",
    "bofa-customized-cash": "隐藏强者：Preferred Rewards 会员（BofA/Merrill 余额 $20k+）所有比例加 25-75%，自选类别最高 5.25%——未按此假设。自选类别每自然月可更换一次。",
    "capital-one-venture-x": "所有消费固定无限 2x 里程。诚实的年费账：每年 $300 旅行渠道报销 + 周年 10k 里程（约 $100），常用渠道预订的人能抵消 $395 年费的大部分——但两者都没有从年费里净扣，因为官网直订的人两者都用不上。休息室：Capital One + Priority Pass。需要极好信用。",
    "us-bank-altitude-connect": "$95 年费已于 2024 年 9 月永久取消——$0 不是促销。免外币手续费。积分兑旅行或现金每点 1 美分，不可转伙伴。Priority Pass 每年 4 次免费 + TSA/Global Entry 报销，对一张免年费卡是罕见的厚权益。整体算得上最好的免年费旅行卡之一。",
    "penfed-platinum-rewards": "积分不能兑现金——只能兑旅行、礼品卡和商品。保守按每点 0.85 美分保底（礼品卡/商品）；兑旅行约每点 0.87-0.93 美分。等效比例：5x=4.25%、3x=2.55%、基础 1x=0.85%——加成类别之外还不如一张普通的 1% 返现卡。开户前 60 天内的余额转账 0% 利率 12 个月（购物不适用）。免外币手续费。",
    "wells-autograph-journey": "每年 $50 账单报销（需至少 $50 的航空消费），一年飞一次的人等效年费降到 $45。积分兑现金或旅行每点 1 美分，可 1:1 转点伙伴（含 JetBlue TrueBlue、Choice Privileges）。与免年费的 Autograph 不同，没有加油/充电/流媒体加成。$95 年费档里保障罕见地强：$1M 公共交通意外险、$3k 行李丢失赔付、旅行取消/中断最高 $15k、手机保障最高 $1k（免赔额 $25）。发行方测算：$600 开卡奖励 + $50 报销 + $7.5k 旅行消费约 $270 奖励 - $95 年费 = $825 首年价值。",
    "wells-fargo-reflect": "市面上能拿到的最长 0% 窗口：购物和合格余额转账都 0% 利率 21 个月，免年费。不返任何奖励——这张卡的存在意义是消灭利息，不是赚返现。优惠期后 17.74%-28.49% 浮动利率。带手机保障。转账手续费 5%（最低 $5）——$5,000 的转账先付 $250，相比避免掉的约 $1,750 利息，仍然是明显的赢。",
    "citi-simplicity": "宽容型余额转账卡：永不收滞纳金、永不罚利率——在目标就是爬出债务这件事上独一无二。余额转账 0% 利率 21 个月（购物 12 个月）。设计上不返奖励。条款逐年微调；3% 优惠转账手续费的窗口值得在申请页再确认一次。",
    "mbna-true-line-mastercard": "加拿大应对卡债的标准答案：0% 利率 12 个月加 0 年费，之后购物利率 12.99%——只有普通卡的一半。优惠不适用于魁北克居民。不返奖励：存在意义就是止息。注意优惠可能退回 10 个月甚至完全消失；以申请页为准。",
}

# Per-category earn notes: card id -> bucket -> Chinese note. Same facts as the English `earn[].note`.
EARN_NOTES_ZH: dict[str, dict[str, str]] = {
    "amex-cobalt-ca": {
        "groceries": ["5x 餐饮食品类别含超市杂货；与餐饮合计每月 $2,500 封顶"],
        "dining": ["加拿大境内餐厅/酒吧/外卖；共享月度上限"],
        "streaming": ["加拿大符合条件的流媒体"],
        "gas": ["加拿大符合条件的加油"],
        "transit": ["公共交通和网约车"],
    },
    "amex-gold-rewards-ca": {
        "travel": ["机票/酒店/租车/邮轮"],
        "groceries": ["加拿大境内超市杂货"],
        "gas": ["加拿大境内加油"],
        "drugstore": ["加拿大境内药妆店"],
    },
    "bmo-cashback-mastercard": {
        "groceries": ["每个账单周期 $500 封顶，之后 0.5%；不含便利店/综合百货"],
    },
    "bmo-cashback-world-elite-mastercard": {
        "groceries": ["每月 $500 封顶，之后 1%；加拿大最高的买菜返现比例"],
        "transit": ["网约车/出租车/公共交通；每月 $300 封顶"],
        "gas": ["加油+充电；每月 $300 封顶"],
        "streaming": ["周期性账单；每月 $500 封顶"],
    },
    "cibc-aeroplan-visa-infinite": {
        "groceries": ["每 $1 积 1.5 Aeroplan 分，按每点 1.4 美分计"],
        "gas": ["加油+充电每 $1 积 1.5 分"],
        "travel": ["仅限加航官网直订每 $1 积 1.5 分"],
    },
    "cibc-dividend-visa": {
        "groceries": ["以全年总消费 $80k 或加成类别消费 $20k 为限"],
        "gas": ["含充电"],
        "transit": ["本地公共交通"],
        "dining": ["餐厅"],
    },
    "cibc-dividend-visa-infinite": {
        "groceries": ["所有加成类别共享一个 $20k/年 上限"],
        "gas": ["加油+充电；共享上限"],
        "dining": ["共享上限"],
        "transit": ["共享上限"],
        "streaming": ["周期性账单/流媒体；共享上限"],
    },
    "neo-world-mastercard": {
        "groceries": ["每月 $1,000 上限（已折算为年度）"],
        "gas": ["含充电；月度上限"],
    },
    "pc-financial-world-elite-mastercard": {
        "groceries": ["仅限 Loblaw 体系门店"],
        "drugstore": ["仅限 Shoppers Drug Mart/Pharmaprix"],
        "gas": ["近似值：Esso/Mobil 每升 3 分"],
        "shopping": ["仅限 Joe Fresh"],
    },
    "rogers-red-world-elite-mastercard": {
        "other": ["仅限 Rogers/Fido/Shaw 客户 2%；其他用户 1.5%；年消费超过 $61k 后降为 1.5%；1.5x 兑换加成已于 2026 年 11 月 18 日取消"],
        "travel": ["美元消费 3%，扣除外币手续费后净约 0.5%"],
    },
    "scotia-momentum-visa-infinite": {
        "groceries": ["仅限 MCC 5411 商户；与周期性账单共享 $25k/年 加成上限"],
        "streaming": ["仅限符合条件的周期性付款"],
        "gas": ["加油+充电，2% 档有独立的 $25k 上限"],
        "transit": ["公共交通/网约车"],
    },
    "scotiabank-gold-amex": {
        "groceries": ["仅限 Empire 体系超市 6x；其他超市杂货 5x。所有加成类别共享 $50k/年 上限；仅限加元消费｜按 5x 建模，因为不是每个家庭都在 Empire 体系买菜"],
        "dining": ["餐厅/外卖/订餐订阅；共享上限"],
        "entertainment": ["电影/演出/门票；共享上限"],
        "gas": ["含网约车；共享上限"],
        "transit": ["共享上限"],
        "streaming": ["指定服务；共享上限"],
    },
    "scotiabank-passport-visa-infinite": {
        "groceries": ["仅限 Empire 体系超市 3x；其他超市杂货 2x；$50k/年 共享上限｜按 2x 建模（非 Empire 体系杂货）"],
        "dining": ["共享上限"],
        "entertainment": ["共享上限"],
        "transit": ["共享上限；加油只有 1x"],
    },
    "simplii-cash-back-visa": {
        "dining": ["餐厅/酒吧/咖啡，年消费超 $5k 后降为 0.5%"],
        "groceries": ["加油/杂货/药妆/周期性账单共享一个 $15k/年 上限"],
        "gas": ["共享合并上限"],
        "drugstore": ["共享合并上限"],
    },
    "tangerine-money-back-world-mastercard": {
        "groceries": ["仅当选进 2% 自选类别时"],
        "dining": ["仅当选进自选类别时"],
        "gas": ["仅当选进自选类别时"],
        "transit": ["仅当选进自选类别时"],
        "streaming": ["仅当选进自选类别时"],
        "drugstore": ["仅当选进自选类别时"],
    },
    "tangerine-rewards-world-elite": {
        "groceries": ["在最多 3 个自选加成类别中享 1.5x Scene+（共 13 类可选）；按最常见的几大类别建模"],
        "dining": ["仅当选进自选类别时"],
        "gas": ["仅当选进自选类别时"],
        "transit": ["仅当选进自选类别时"],
    },
    "td-aeroplan-visa-infinite": {
        "groceries": ["每 $1 积 1.5 Aeroplan 分，按每点 1.4 美分计"],
        "gas": ["加油+充电每 $1 积 1.5 分"],
        "travel": ["仅限加航官网直订每 $1 积 1.5 分；其他旅行 1x"],
    },
    "td-cash-back-visa-infinite": {
        "groceries": ["MCC 5411 商户；独立 $15k/年 上限"],
        "gas": ["加油+充电；独立上限"],
        "transit": ["公共交通；独立上限"],
        "streaming": ["周期性账单和流媒体共享一个上限"],
    },
    "triangle-world-elite-mastercard": {
        "shopping": ["仅限 Canadian Tire 体系门店"],
        "groceries": ["每年前 $12k；不含 Costco 和 Walmart"],
        "gas": ["近似值：仅限 Gas+/Petro-Canada，每升 5-7 分"],
    },
    "wealthsimple-visa-infinite": {
        "other": ["所有消费无限 2% 返现，无上限；每月存入 Wealthsimple 账户"],
    },
    "mbna-rewards-world-elite": {
        "groceries": ["5x；杂货+餐厅+流媒体+会员订阅+水电账单共享一个 $50,000/年 合并上限，之后 1x"],
        "dining": ["餐厅含外卖；共享 $50k/年 上限"],
        "streaming": ["数字媒体/流媒体；共享 $50k/年 上限"],
    },
    "national-bank-world-elite": {
        "groceries": ["5x；杂货+餐厅共享一个每月 $2,500 上限（=$30k/年），之后 1x"],
        "dining": ["共享月度上限"],
        "gas": ["加油和充电 2x"],
        "streaming": ["周期性账单 2x——归入流媒体建模"],
    },
    "desjardins-cash-back-world-elite": {
        "groceries": ["杂货每年前 $10,000 返 4%，之后 1%"],
        "dining": ["3%；$6,000/年 上限与娱乐和交通共享"],
        "entertainment": ["共享 $6k/年 上限"],
        "transit": ["公共交通/网约车；共享 $6k/年 上限"],
    },
    "brim-world-elite": {
        "other": ["所有消费固定 1%——宣传里的高比例是 Brim 特定合作商户的优惠，不是卡片本身的返现"],
    },
    "rbc-avion-visa-infinite": {
        "travel": ["旅行类商户（航空公司、酒店、旅行社、租车）1.25x；其他一切 1x"],
    },
    "amex-platinum-ca": {
        "dining": ["加拿大境内餐饮和外卖 2x"],
        "travel": ["符合条件的旅行 2x"],
    },
    "amex-blue-cash-everyday": {
        "groceries": ["美国超市 3%，每年限 $6,000 消费"],
        "shopping": ["美国线上零售 3%，每年限 $6,000 消费"],
        "gas": ["美国加油站 3%，每年限 $6,000 消费"],
    },
    "amex-blue-cash-preferred": {
        "groceries": ["美国超市 6%，每年限 $6,000 消费，之后 1%。Walmart、Target、Costco/Sam's、超级大卖场、仓储会员店、便利店和净菜配送一律不计"],
        "streaming": ["指定美国流媒体订阅 6%"],
        "gas": ["美国加油站 3%"],
        "transit": ["交通出行 3%，含出租车/网约车、停车、过路费"],
    },
    "amex-gold": {
        "dining": ["全球餐厅含外卖 4x，每年限 $50k，之后 1x"],
        "groceries": ["美国超市 4x，每年限 $25k，之后 1x"],
        "travel": ["官网直订机票或 AmexTravel 3x"],
    },
    "capital-one-platinum-secured": {
        "other": ["不返任何奖励；纯粹的攒信用工具"],
    },
    "capital-one-quicksilver-secured": {
        "other": ["无上限"],
    },
    "capital-one-quicksilverone": {
        "other": ["无上限"],
    },
    "capital-one-savor": {
        "dining": ["餐饮 3% 无上限"],
        "groceries": ["超市杂货店 3%；不含 Walmart/Target"],
        "entertainment": ["娱乐 3%"],
        "streaming": ["主流流媒体 3%"],
    },
    "chase-freedom-flex": {
        "dining": ["餐厅含外带和外卖"],
        "drugstore": ["药妆店消费"],
        "groceries": ["5% 轮换季度约有一半时间落在杂货上（2026 Q4、2027 Q1）；保守按等效 2% 建模——忘记手动激活就只有 1%"],
    },
    "chase-freedom-unlimited": {
        "dining": ["餐厅含外带和符合条件的外卖"],
        "drugstore": ["药妆店消费"],
    },
    "chase-sapphire-preferred": {
        "travel": ["其他旅行 2x", "Airbnb/VRBO 度假租房 3x（2026 年调整新增）"],
        "dining": ["餐饮含外卖 3x"],
        "gas": ["加油/充电 3x（2026 年调整新增）"],
        "groceries": ["仅限线上杂货 3x，不含 Target/Walmart/仓储店；实体店 1x"],
        "streaming": ["指定流媒体 3x"],
    },
    "chase-sapphire-reserve": {
        "travel": ["官网直订机票 4x", "官网直订酒店 4x；2025 年调整后其他直订旅行只有 1x"],
        "dining": ["全球餐饮 3x"],
    },
    "citi-strata-premier": {
        "dining": ["餐厅 3x，按每点 1 美分保底计"],
        "groceries": ["超市 3x，不含超级大卖场/仓储店"],
        "gas": ["加油/充电 3x"],
        "travel": ["机票和酒店任何渠道预订都是 3x；10x 仅限 Citi Travel 渠道"],
    },
    "discover-it-miles": {
        "other": ["固定 1.5x；Discover Match 首年全部里程翻倍 = 首年等效 3%"],
    },
    "discover-it-secured": {
        "groceries": ["5% 轮换季度约有一半时间落在杂货上（每季 $1,500 消费封顶，需手动激活）；保守按等效 2% 建模"],
        "dining": ["餐厅出现在 2026 年 Q2 和 Q4 两季轮换中；同样按保守方式建模"],
        "other": ["非类别消费"],
    },
    "discover-it-student-cash-back": {
        "other": ["其他所有消费"],
    },
    "robinhood-gold": {
        "other": ["所有消费每 $1 积 3 分，无上限无类别。积分只有兑入 Robinhood 券商账户、礼品卡或 Robinhood 旅行渠道时才值足 1 美分/点——兑账单抵扣价值更低。2026 年 1 月起，账单支付类交易（房租、税款）不再积分。"],
    },
    "us-bank-altitude-go": {
        "dining": ["餐饮 4x，每季前 $2k，之后 1x"],
        "groceries": ["杂货 2x，不含超级大卖场/仓储店"],
        "gas": ["加油/充电 2x"],
        "streaming": ["流媒体 2x"],
    },
    "us-bank-cash-plus": {
        "groceries": ["一个自选的 2% 日常类别（加油/充电、杂货或餐厅三选一）；按杂货建模——按你的消费结构选"],
    },
    "wells-fargo-autograph": {
        "dining": ["餐厅 3x 无上限"],
        "gas": ["加油/充电 3x"],
        "transit": ["交通出行 3x"],
        "streaming": ["流媒体 + 手机话费套餐 3x"],
        "travel": ["旅行 3x，含机票/酒店/租车/邮轮，任何渠道预订都算，不要求走旅行平台"],
    },
    "zolve-classic": {
        "other": ["每 $1 积 1 ZPoint；100 分 = $1"],
    },
    "delta-skymiles-gold-amex": {
        "travel": ["仅限 Delta 消费 2x——其他航空公司机票 1x；对混合旅行略有高估"],
        "dining": ["美国餐厅 2x，含外带/外卖"],
        "groceries": ["美国超市 2x；超级大卖场/仓储会员店除外"],
    },
    "united-explorer": {
        "travel": ["仅限联航消费 3x——官网直订酒店 2x，其他旅行 1x；对混合旅行略有高估"],
        "dining": ["餐饮含外卖 2x"],
    },
    "southwest-rapid-rewards-plus": {
        "travel": ["仅限 Southwest 消费 2x（按每点 1.3 美分计）——其他旅行 1x"],
        "groceries": ["2x（按每点 1.3 美分计）；与加油共享一个 $5,000/年 合并上限，之后 1x"],
        "gas": ["共享同一个 $5k/年 合并上限"],
    },
    "hilton-honors-amex": {
        "travel": ["仅限希尔顿酒店官网直订 7x（按每点 0.5 美分计）——其他旅行 3x；对非希尔顿旅行有高估"],
        "dining": ["美国餐厅 5x（按每点 0.5 美分计）"],
        "groceries": ["美国超市 5x（按每点 0.5 美分计）"],
        "gas": ["美国加油站 5x（按每点 0.5 美分计）"],
    },
    "marriott-bonvoy-boundless": {
        "travel": ["仅限万豪酒店 6x（按每点 0.7 美分计）——其他旅行 2x；对非万豪旅行有高估"],
        "groceries": ["3x（按每点 0.7 美分计）；与加油+餐饮共享一个 $6,000/年 合并上限，之后 2x"],
        "gas": ["共享合并上限"],
        "dining": ["共享合并上限"],
    },
    "ihg-one-rewards-premier": {
        "travel": ["官网直订机票和租车 5x（按每点 0.5 美分计）；IHG 酒店住宿 10x（按 5x 建模）——常旅客家庭被低估"],
        "dining": ["餐厅 5x（按每点 0.5 美分计）"],
        "gas": ["加油站 5x（按每点 0.5 美分计）"],
        "groceries": ["杂货店 5x（按每点 0.5 美分计），2026 年调整新增"],
    },
    "bilt-blue": {
        "rent": ["房租/房贷 1x（按每点 0.6 美分计）且不收交易手续费——独一份。建模偏慷慨：实际档位在 0.5-1.25x 之间，取决于每个账单周期内日常消费是否达到房租的 25-100%+；所有消费都用这张卡的家庭确实够得着 1x 档"],
    },
    "bofa-customized-cash": {
        "groceries": ["固定 2% 档（杂货 + 仓储会员店）；与自选 3% 类别共享一个每季度 $2,500 合并上限——此处已折算为年度"],
        "dining": ["仅当餐饮是自选类别时 3%（一次一个：默认加油，另有线上购物、餐饮、旅行、药妆、家装可选）；按餐饮建模——按你的消费结构选"],
    },
    "us-bank-altitude-connect": {
        "travel": ["官网直订旅行 4x，含公共交通/出租车；与加油共享一个每季度 $1,000 上限——此处已折算为年度"],
        "gas": ["加油+充电 4x，不含超级大卖场/仓储店；共享同一上限"],
        "groceries": ["不含超级大卖场/仓储会员店"],
        "dining": ["餐饮 2x"],
        "streaming": ["流媒体 2x"],
    },
    "penfed-platinum-rewards": {
        "gas": ["油枪自付加油和充电 5x，无上限——罕见的无封顶燃料比例。仓储会员店的油站可能不按燃料类别入账。"],
        "groceries": ["超市 3x；发行方注释称包含大多数 Target 和 Walmart 门店（异常宽泛）"],
        "dining": ["餐厅 3x，无上限"],
        "streaming": ["电视、广播、有线和流媒体服务 3x"],
    },
    "wells-autograph-journey": {
        "travel": ["酒店 5x（MCC 酒店/汽车旅馆），任何渠道预订，无上限", "航空公司 4x（MCC 航空承运），无上限", "其他旅行 3x：租车、邮轮、旅行社、分时度假"],
        "dining": ["餐厅/快餐/酒吧/外烩 3x，无上限"],
    },
}

# Welcome-offer fine print: card id -> Chinese note. Mirrors `welcome.note`.
WELCOME_NOTES_ZH: dict[str, str] = {
    "amex-cobalt-ca": "每个账单月消费满 $750 得 1,250 MR 积分，第一年最多累计 15k",
    "amex-gold-rewards-ca": "每月消费满 $1,000 得 5k MR 积分，12 个月全部达标最多 60k",
    "bmo-cashback-mastercard": "前 3 个月所有消费返 5%，以 $2,000 消费封顶 = 最多 $100",
    "bmo-cashback-world-elite-mastercard": "消费满 $2,000 的月份每月返 $40，最多 12 个月（上限 $480）+ 首年年费返还",
    "cibc-aeroplan-visa-infinite": "首刷 10k + 6 个月满 $6k 再得 15k + 12 个月满 $12k 再得 25k；另含首年年费返还",
    "cibc-dividend-visa-infinite": "前 4 个账单周期内首 $2,500 消费返 10%（最多 $250）+ $50 预授权付款奖励 + 首年年费返还",
    "neo-world-mastercard": "前 3 个月消费满 $500 得 $50",
    "pc-financial-world-elite-mastercard": "2026 年 12 月 31 日前申请得 50,000 PC Optimum 积分（$50）",
    "scotia-momentum-visa-infinite": "前 3 个月首 $2,000 消费返 10%（最多 $200）+ 首年免年费",
    "scotiabank-gold-amex": "3 个月满 $2k 得 40k 分 + 12 个月累计满 $7.5k 再得 25k，合计 $650；仅限 2026 年 11 月 2 日至 2027 年 1 月 3 日期间开户；曾持卡者两年内不得重复参与",
    "scotiabank-passport-visa-infinite": "3 个月满 $3k 得 15k + 6 个月累计满 $10k 再得 20k，合计 $350",
    "simplii-cash-back-visa": "前 3 个月餐饮返现翻倍，合计最多 $80",
    "tangerine-money-back-world-mastercard": "$120 奖励：激活后 90 天内净消费满 $1,500；申请截止 2026 年 11 月 30 日（可能延长）",
    "tangerine-rewards-world-elite": "前 90 天净消费满 $5,000 得 50,000 Scene+ 积分（$500）；2027 年 1 月 31 日前申请",
    "td-aeroplan-visa-infinite": "首刷 10k + 90 天满 $3k 再得 15k + 年消费满 $12k 周年再得 25k。拿满 50k 需要年消费 $12k。含首年年费返还",
    "td-cash-back-visa-infinite": "前 3 个月奖励类别消费满 $3,500 以内返 10% = 最多 $350 + 首年年费返还",
    "wealthsimple-visa-infinite": "不是一次性奖励而是比例加成：开卡前 5 周所有消费返 5%，以 $10,000 消费封顶 = 最多 $300。需在 30 天内开立 Wealthsimple 储蓄账户。很少有家庭五周真能花掉 $10k——引擎如实地把它判为够不着，这本来就是对的",
    "mbna-rewards-world-elite": "90 天消费满 $2k 得 20k 分（现金价值约 $165）；改用电子账单再送 10k（未计入）。没有公布截止日期（2026 年 11 月核对）",
    "national-bank-world-elite": "奖励窗口 2026 年 11 月 5 日至 2027 年 3 月 31 日。模型只计入最干净的一段：3 个月消费满 $5k 得 5k 分（现金价值约 $41.50）。更大的几段需要购买付款保险（要花钱）、12 个月消费 $20k，或在 14 天内开立支票套餐——真实存在但未建模",
    "rbc-avion-visa-infinite": "获批即得 35k 分无需消费 + 6 个月消费满 $5k 再得 20k，按每点 1 美分保底合计 $550；第一年内还有 15k 周年奖励未计入。没有公布截止日期——RBC 会轮换这类奖励",
    "amex-platinum-ca": "3 个月消费满 $10k 得 70k MR——门槛很高，引擎如实检验。第 15-17 个月消费再得的 30k 属于第二年，正确地不计入。Amex 终身规则：同一产品一生只能拿一次开卡奖励",
    "amex-blue-cash-everyday": "6 个月消费满 $2,000 得“最高 $200”",
    "amex-blue-cash-preferred": "6 个月消费满 $3,000 得“最高 $300”——分档/因人而异。首年免 $95 年费",
    "amex-gold": "2026 年 11 月：Amex 采用“查看你的专属奖励”机制——6 个月消费满 $8,000 最高 100k MR；保守按 60k 保底",
    "bofa-travel-rewards": "90 天消费满 $1k 得 25k 分 = $250，以旅行/餐饮账单抵扣形式兑现",
    "capital-one-venture-rewards": "75k 里程（$750）+ 首年 $300 Capital One Travel 酒店报销",
    "capital-one-ventureone": "3 个月消费满 $500 得 20k 里程；兑旅行每点 1 美分，兑现金每点 0.5 美分",
    "capital-one-venture-x": "3 个月消费满 $4k 得 75k 里程，按旅行抵扣每点 1 美分保底计；直接兑现金只有一半",
    "chase-freedom-flex": "3 个月消费满 $500 得 $200 奖励",
    "chase-freedom-unlimited": "$200 奖励；受 24 个月间隔规则限制",
    "chase-sapphire-preferred": "3 个月消费满 $5k 得 75k 分；现金保底 $750，按每点 1.25 美分约值 $937.50",
    "chase-sapphire-reserve": "3 个月消费满 $6k 得 100k 分；现金保底 $1,000，按每点 1.25 美分约值 $1,250",
    "citi-double-cash": "以 20,000 ThankYou Points 形式发放，可兑 $200 返现",
    "citi-strata-premier": "60k ThankYou 积分，按每点 1 美分计值 $600",
    "us-bank-altitude-go": "90 天消费满 $1k 得 20k 分 = $200",
    "us-bank-cash-plus": "90 天消费满 $1,000 得 $200",
    "us-bank-altitude-connect": "90 天消费满 $1k 得 20k 分（$200）",
    "wells-fargo-active-cash": "奖励在 2026 年末降到了 $100",
    "wells-fargo-autograph": "3 个月消费满 $1k 得 20k 分 = $200",
    "delta-skymiles-gold-amex": "保守按 50k 里程基线（个性化奖励最高 80k）：6 个月消费满 $3k；首年免年费",
    "united-explorer": "3 个月消费满 $3k 得 70k 里程 + 首年免年费；加办一张免费附属卡再送 10k（未计入）",
    "southwest-rapid-rewards-plus": "仅需 3 个月消费满 $1k 即得 80k 分（按每点 1.3 美分约值 $1,040）；据报道奖励窗口 2026 年 12 月初截止",
    "hilton-honors-amex": "6 个月消费满 $2k 得 70k 分（按每点 0.5 美分计 $350）；外加一晚不限消费的免房奖励，价值 $150-300+，未计入——首年价值被低估",
    "marriott-bonvoy-boundless": "当前奖励是 3 张免房券（每张最高 50k 积分），需 3 个月消费满 $3k，保守按每张 30k 积分估值；航空账单抵扣未计入",
    "ihg-one-rewards-premier": "3 个月消费满 $3k 得 140k 分（按 2026 年 11 月估值、每点 0.5 美分计 $700）；更丰厚的 180k 版本已于 2026 年 11 月 18 日截止——波动大，需重新核实",
    "bofa-customized-cash": "90 天消费满 $1k 得 $200 线上申请奖励；当前活动第一年自选类别还额外返 6%——模型无法表达这个加成，所以首年价值被低估",
    "penfed-platinum-rewards": "前 90 天消费满 $1,500 得 15,000 分，按每点 0.85 美分的礼品卡保底估值（$127.50）；兑旅行可达约每点 0.93 美分",
    "wells-autograph-journey": "3 个月消费满 $4k 得 60k 分 = 按发行方口径 $600 现金兑换价值；积分在赚取后 60 天内到账",
}

# Balance-transfer fine print: card id -> Chinese note. Mirrors `bt_offer.note`.
BT_NOTES_ZH: dict[str, str] = {
    "wells-fargo-reflect": "开户 120 天内办理的转账享 introductory 优惠利率",
    "citi-simplicity": "前 4 个月内的转账手续费 3%（最低 $5），之后 5%",
    "mbna-true-line-mastercard": "开户 90 天内的转账享 0% 优惠利率 12 个月；转账手续费 3%；魁北克不适用",
}

# The exclusion text shown with "Watch out". No catalogue card carries `exclusions` today;
# the key shape exists so a future entry lands translated the day it is written.
EXCLUSIONS_ZH: dict[str, str] = {
}

# Newcomer eligibility notes, Chinese. Mirrors `newcomer_notes` — including the entries
# that already shipped (moved here verbatim from cards.py).
NEWCOMER_NOTES_ZH: dict[str, str] = {
    "amex-cobalt-ca": "不适合新移民：要求已有加拿大信用记录",
    "amex-gold-rewards-ca": "不适合新移民：要求已有加拿大信用记录",
    "bmo-cashback-mastercard": "无收入要求；可走 BMO 新移民项目",
    "cibc-aeroplan-visa-infinite": "CIBC 新移民项目无需押金/信用记录、额度最高 $15k，但主推的是 Dividend Platinum/Adapta；这张卡有收入要求",
    "cibc-dividend-visa": "CIBC 新移民项目；家庭收入门槛只有 $15k",
    "rbc-avion-visa-platinum": "关键的新移民旅行卡：RBC Newcomer Advantage 无需加拿大信用记录、额度最高 $15k；无最低收入要求",
    "simplii-cash-back-visa": "Simplii 的 New to Canada 项目为符合条件的新移民提供最高 $10,000 额度",
    "td-aeroplan-visa-infinite": "TD 新移民额度最高 $15k，但主推的新移民卡是更低档位；这张卡有 $60k/$100k 收入要求",
    "capital-one-platinum-secured": "押金卡：$49/$99/$200 押金起，按时还款可升回普通卡并退押金。无年费，无需美国信用记录以外的额外条件——是建立信用最稳的第一步。",
    "capital-one-quicksilver-secured": "押金卡但消费有 1.5% 返现，押金 $200 起。攒信用同时还能拿点回报。",
    "discover-it-secured": "押金 $49/$99/$200 起，所有消费至少 1% 返现，第一年返现翻倍。2026 年 10 月起由 Capital One 发行。",
    "zolve-classic": "唯一不需要 SSN 的卡：护照 + 签证 + I-20 就能办，专门服务赴美留学生和工作者。",
    "scotiabank-gold-amex": "StartRight 新移民项目（0-5 年永久居民、留学生、工签）：无需加拿大信用记录，额度最高 $15,000，可用 Nova Credit 翻译母国信用——但注意这张卡不在 StartRight 主推列表里。",
    "scotiabank-passport-visa-infinite": "StartRight 项目主推卡之一：新移民无需加拿大信用记录可申请，免外币手续费。",
    "scotia-momentum-visa-infinite": "有 StartRight 通道但一般需要已有加拿大信用记录。",
    "amex-blue-cash-everyday": "Amex 接受 ITIN 申请，也接受 Nova Credit",
    "amex-blue-cash-preferred": "Amex 接受 ITIN 申请；赴美新移民可用 Nova Credit",
    "amex-gold": "Amex 接受 ITIN 申请，也接受 Nova Credit",
    "capital-one-quicksilverone": "接受 ITIN。非押金卡，面向一般信用（约 580-669）。",
    "capital-one-savor": "Capital One 接受用 ITIN 代替 SSN",
    "chase-freedom-flex": "可用 Nova Credit 转换英国/加拿大的信用记录。",
    "chase-freedom-unlimited": "可用 Nova Credit 转换英国/加拿大信用记录；Chase 申请表上有无 SSN 选项。",
    "discover-it-student-cash-back": "申请表接受 ITIN，但有 SSN 获批容易得多；国际学生最好先通过校内工作拿到 SSN。",
    "rbc-avion-visa-infinite": "RBC 新移民项目覆盖其 Visa 系列——符合条件的新移民无需加拿大信用记录（需到分行办理）。",
    "amex-platinum-ca": "不适合新移民：要求已有加拿大信用记录。",
    "penfed-platinum-rewards": "需要 PenFed 会员资格，但 2019 年起向所有达到法定年龄的人开放——无需军方背景，存 $5 开储蓄账户即可加入。要求良好信用（约 690-700+），不适合信用记录较薄的人。",
}
