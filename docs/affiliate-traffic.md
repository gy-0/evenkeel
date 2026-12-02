# 给联盟看的流量数据

联盟（信用卡推广网络）申请时通常会问：每月多少访客、多少页面浏览、多少人点了"去申请"。这些数现在都有了。

## 怎么拿

把 `<KEY>` 换成生产环境的 `PLAINSIGHT_OWNER_KEY`（在 Vercel 项目的 Environment Variables 里，只有你能看）：

```bash
curl -H "Authorization: Bearer <KEY>" "https://plainsight.gaoyuan.work/api/owner/traffic?month=2026-12"
```

```bash
curl -H "Authorization: Bearer <KEY>" -o traffic-2026-12.csv "https://plainsight.gaoyuan.work/api/owner/traffic.csv?month=2026-12"
```

CSV 每天一行，最后一行是合计。JSON 里还有：

| 字段 | 意思 |
| --- | --- |
| `visitor_days` | 每天的独立访客数加总（同一个人来两天算两次） |
| `page_views` | 首页 + 产品内页面打开次数 |
| `card_page_views` | 信用卡相关页面的浏览次数 |
| `apply_clicks` | 点"去申请"的次数 |
| `apply_clicks_by_card` / `_by_surface` | 按卡、按页面位置拆开 |
| `views_by_lang` | 英文和中文各多少 |

逐笔的点击记录（对账用）仍在 `/api/owner/referrals.csv`。

## 怎么数的（也写在隐私页和隐私政策里）

- 不用 cookie，不存 IP，不存浏览器信息。
- 独立访客：用"当天的随机盐 + IP + 浏览器"算一个 16 位短码，只存短码。第二天第一位访客来时，前一天的盐就删掉，短码再也追溯不到人。
- 浏览器开了"不跟踪"或"全球隐私控制"：访问不计数。申请点击照样记，因为佣金靠它结算。
- 从这次上线那天开始计数，之前没有独立访客数据。
