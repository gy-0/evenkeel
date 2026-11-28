from datetime import date

import pytest

from plainsight import ai, ask, households, money
from plainsight import overview
from plainsight import rules


@pytest.fixture(scope="module")
def maya():
    h = households.build("maya", date(2026, 11, 22))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    monkeypatch.delenv("PLAINSIGHT_LLM_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)


@pytest.mark.parametrize("q,intent", [
    ("How much did I spend on groceries this month?", "spending"),
    ("Can I afford $400 this week?", "afford"),
    ("What bills are due in the next 2 weeks?", "bills"),
    ("What am I paying for subscriptions?", "subscriptions"),
    ("Where is my money going?", "top_categories"),
    ("How much did I make last month?", "income"),
    ("what's my net worth", "net_worth"),
    ("tell me a joke", "help"),
])
def test_rules_route_common_questions(maya, q, intent):
    assert ask.answer(q, maya)["intent"] == intent


@pytest.mark.parametrize("q,intent", [
    ("did anything go up in price?", "subscriptions"),
    ("have any of my subscriptions gotten more expensive?", "subscriptions"),
    ("what went up in price recently?", "subscriptions"),
    ("when is my next payday?", "payday"),
    ("when do I get paid?", "payday"),
    ("有什么东西涨价了吗？", "subscriptions"),
    ("最近什么涨价了？", "subscriptions"),
])
def test_price_rise_and_paycheck_questions_route_to_the_evidence(maya, q, intent):
    assert ask.answer(q, maya)["intent"] == intent


def test_price_rise_answer_names_the_risen_subscription(maya):
    r = ask.answer("did anything go up in price?", maya)
    assert "Netflix" in str(r.get("items") or r.get("facts") or r.get("headline"))


@pytest.mark.parametrize("q", [
    "how much interest am I paying on my credit card?",
    "what is the APR on my card?",
    "what is my debt costing me in interest?",
    "我的信用卡利息多少？",
    "利率是多少？",
])
def test_interest_questions_route_to_interest(maya, q):
    assert ask.answer(q, maya)["intent"] == "interest"


def test_interest_answer_computes_the_cost_of_each_debt(maya):
    r = ask.answer("how much interest am I paying on my credit card?", maya)
    assert r["headline"] == "$929.67"
    labels = [f["label"] for f in r["facts"]]
    assert any("Blue Cash" in x for x in labels) and any("Direct Loan" in x for x in labels)
    assert r["method"]
    text = str(r["facts"]) + str(r["answer"]) + str(r["method"])
    assert "24.49" in text and "$148.67" in text and "$781" in text
    assert "simple estimate" in text.lower()


def test_interest_answer_mentions_savings_yield(maya):
    r = ask.answer("how much interest am I paying?", maya)
    assert "High Yield Savings" in str(r["answer"]) and "$699.20" in str(r["facts"])


def test_interest_answer_is_chinese_for_chinese_questions(maya):
    r = ask.answer("我的信用卡利息多少？", maya)
    assert "利息" in r["answer"] and "24.49" in str(r["facts"])


@pytest.mark.parametrize("q", [
    "what if I cancel Netflix?",
    "should I cancel Netflix?",
    "how much would I save if I cancelled netflix",
    "如果我取消 Netflix 会怎样？",
])
def test_cancel_questions_route_to_cancel(maya, q):
    assert ask.answer(q, maya)["intent"] == "cancel"


def test_cancel_answer_computes_the_saving(maya):
    r = ask.answer("what if I cancel Netflix?", maya)
    assert "$17.99" in str(r["facts"]) and "$215.88" in str(r["facts"])
    assert "Netflix" in r["answer"]
    assert r["method"]


def test_cancel_answer_points_to_the_manage_page(maya):
    r = ask.answer("what if I cancel Netflix?", maya)
    assert "netflix.com" in str(r.get("actions") or r["answer"])


def test_cancel_of_a_non_subscription_merchant_is_honest(maya):
    r = ask.answer("what if I cancel Trader Joe's?", maya)
    assert r["intent"] == "cancel" and "no recurring" in r["answer"].lower()


def test_cancel_answer_is_chinese_for_chinese_questions(maya):
    r = ask.answer("如果我取消 Netflix 会怎样？", maya)
    assert "取消" in r["answer"] and "$215.88" in str(r["facts"])


@pytest.fixture(scope="module")
def diego():
    h = households.build("diego", date(2026, 11, 22))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])


@pytest.mark.parametrize("q", [
    "when do I get paid?",
    "when is my next paycheck?",
    "when does my salary arrive?",
    "什么时候发工资？",
    "工资什么时候到账？",
])
def test_payday_questions_route_to_payday(maya, q):
    assert ask.answer(q, maya)["intent"] == "payday"


def test_payday_answer_names_the_next_payouts(diego):
    r = ask.answer("when do I get paid?", diego)
    assert "Nov 23" in str(r["facts"]) and "Nov 27" in str(r["facts"])
    assert "$569.93" in str(r["facts"]) and "$612.44" in str(r["facts"])
    assert r["method"]


def test_payday_answer_for_irregular_income_is_honest(maya):
    r = ask.answer("when is my next paycheck?", maya)
    assert r["intent"] == "payday"
    assert "steady rhythm" in r["answer"] or "irregular" in r["answer"].lower()
    assert "$" in r["answer"]  # still concrete: the monthly average


def test_payday_answer_is_chinese_for_chinese_questions(diego):
    r = ask.answer("什么时候发工资？", diego)
    assert "11月23日" in str(r["answer"] + str(r["facts"]))


def test_chinese_rent_question(maya):
    r = ask.answer("我的房租是多少？", maya)
    assert r["intent"] == "spending" and "房租" in r["answer"] and "$" in r["answer"]


def test_chinese_grocery_question(maya):
    r = ask.answer("这个月买菜花了多少钱？", maya)
    assert r["intent"] == "spending" and "餐饮" in r["answer"] or "杂货" in r["answer"] or "$" in r["answer"]


def test_chinese_transport_question(maya):
    r = ask.answer("我这个月交通花了多少？", maya)
    assert r["intent"] == "spending" and "交通" in r["answer"]


def test_biggest_purchases_list_transactions(maya):
    r = ask.answer("what are my biggest purchases this month?", maya)
    assert r["intent"] == "spending"
    assert "rent" in str(r["answer"]).lower() or "1,850" in str(r["answer"])
    assert r["transactions"] and r["transactions"][0]["amount_cents"] <= r["transactions"][-1]["amount_cents"]


def test_largest_expenses_zh(maya):
    r = ask.answer("我这个月最大笔的支出是什么？", maya)
    assert r["intent"] == "spending" and "1,850" in str(r["answer"])


def test_unknown_merchant_is_honest(maya):
    r = ask.answer("what did I spend at Target?", maya)
    ans = str(r["answer"]).lower()
    assert "target" in ans and ("don't see" in ans or "no transactions" in ans or "haven't" in ans)
    assert "everything" not in ans


def test_known_merchant_still_matches(maya):
    names = {t["merchant"] or t["name"] for t in maya["transactions"] if t["amount_cents"] < 0}
    r = ask.answer("what did I spend at Netflix?", maya)
    assert "netflix" in str(r["answer"]).lower() and "everything" not in str(r["answer"]).lower()


def test_more_than_usual_compares_the_pace(maya):
    r = ask.answer("am I spending more than usual?", maya)
    assert r["intent"] == "spending"
    ans = r["answer"].lower()
    assert "usual" in ans and ("above" in ans or "below" in ans or "about the same" in ans)
    assert "pace" in str(r["method"]).lower()


def test_less_than_usual_also_compares(maya):
    r = ask.answer("am I spending less than usual this month?", maya)
    assert "usual" in r["answer"].lower() and "$" in r["answer"]


def test_chinese_pace_comparison(maya):
    r = ask.answer("我这个月是不是比平时花得多？", maya)
    assert "平时" in r["answer"] or "通常" in r["answer"]


def test_spending_total_matches_the_listed_transactions(maya):
    r = ask.answer("How much did I spend on groceries this month?", maya)
    assert r["router"] == "rules"
    assert r["transactions"] and all(t["date"] >= "2026-11-01" for t in r["transactions"])
    assert r["headline"] == money_fmt(-sum(t["amount_cents"] for t in r["transactions"]))


def money_fmt(c):
    from plainsight.explain import money as fmt
    return fmt(c, "USD")


def test_afford_subtracts_bills_due_in_the_window(maya):
    r = ask.answer("Can I afford $400 this week?", maya)
    facts = {f["label"]: f["value"] for f in r["facts"]}
    assert r["verdict"] in ("yes", "big", "comfortable", "splurge") and facts["You asked about"] == "$400"
    # The purchase is weighed against the one safe-to-spend number, quoted as is.
    assert facts[f"Safe to spend until {rules._day(maya['cash']['safe']['until'])}"] == money_fmt(maya["cash"]["safe"]["cents"])
    big = ask.answer("Can I afford $1,000,000?", maya)
    assert big["verdict"] == "no"


def test_periods_and_amounts_are_not_confused():
    assert rules.parse_amount("bills in the next 14 days") is None
    assert rules.parse_amount("can I afford $1,250.50") == 125_050
    assert rules.parse_period("what's due in the next 3 weeks")[1] == 21
    assert rules.parse_period("spending last month")[0] == "last_month"
    assert rules.parse_amount("未来14天要付什么账单") is None
    assert rules.parse_amount("我适合买1200美元的相机吗？") == 120_000
    assert rules.parse_amount("可以买800元的耳机吗？") == 80_000
    assert rules.parse_period("上个月吃饭花了多少")[0] == "last_month"
    assert rules.parse_period("过去90天收入怎么样")[0] == "last_90"
    assert rules.parse_period("未来两周有什么账单")[1] == 14


def test_rules_route_common_chinese_questions(maya):
    assert ask.answer("我每个月订阅多少钱？", maya)["intent"] == "subscriptions"
    assert ask.answer("未来两周有什么账单？", maya)["intent"] == "bills"
    assert ask.answer("我的净资产是多少？", maya)["intent"] == "net_worth"
    assert ask.answer("上个月外出吃饭花了多少？", maya)["intent"] == "spending"
    r = ask.answer("这周花 200 刀吃顿晚饭，你建议吗？", maya)
    assert r["intent"] == "afford"
    assert r["facts"][1]["label"] == rules.zh_day(date.fromisoformat(maya["cash"]["safe"]["until"])) + "前能放心花"
    assert ask.answer("我看上了 1,199 刀的 iPhone，现在适合买吗？", maya)["intent"] == "afford"
    r = ask.answer("我适合买1200美元的相机吗？", maya, use_llm=False)
    assert r["intent"] == "afford" and r["verdict"]
    assert any(f["label"] == "你想花的钱" and f["value"] == "$1,200" for f in r["facts"])
    assert "每月通常结余" in r["answer"] or "购物" in r["answer"]


def test_chinese_rule_answers_are_chinese_and_followups_move_forward(maya):
    r = ask.answer("上个月外出吃饭花了多少？", maya, use_llm=False)
    assert "上个月" in r["answer"] and "笔交易" in r["answer"]
    assert r["followups"][0] == "这个月外出吃饭花了多少？"
    assert any(f["label"] == "花费" for f in r["facts"])
    help_res = ask.answer("给我讲个笑话", maya, use_llm=False)
    assert help_res["intent"] == "help" and "真实交易" in help_res["answer"]
    assert help_res["suggestions"] == rules.ZH_SUGGESTIONS


def test_chinese_afford_fallback_is_chinese_and_numeric(maya):
    r = ask.answer("这周花 200 刀吃顿晚饭，你建议吗？", maya, use_llm=False)
    assert r["verdict"] in ("yes", "comfortable", "splurge", "big", "stretch", "tight", "no")
    assert "每月通常结余" in r["answer"] or "外出吃饭" in r["answer"]
    assert any(f["label"] == "你想花的钱" and f["value"] == "$200" for f in r["facts"])
    assert "Compared" not in " ".join(r["method"])

    h = ask.answer("我现在的财务状况怎么样？", maya, use_llm=False)
    assert "现金可以覆盖" in h["answer"]
    assert any(f["label"] == "月均支出" for f in h["facts"])
    assert "Averaged" not in " ".join(h["method"])


def test_chinese_fallbacks_cover_the_core_money_intents(maya):
    bills = ask.answer("未来两周有什么账单？", maya, use_llm=False)
    assert "笔定期付款" in bills["answer"] and "合计" in {f["label"] for f in bills["facts"]}
    assert "Recurring payments" not in " ".join(bills["method"])

    subs = ask.answer("我每个月订阅多少钱？", maya, use_llm=False)
    assert "项订阅" in subs["answer"] and "一年约" in subs["answer"]
    assert any(f["label"] == "每月" for f in subs["facts"])

    worth = ask.answer("我的净资产是多少？", maya, use_llm=False)
    assert "资产" in worth["answer"] and "负债" in worth["answer"]
    assert any(f["label"] == "比上月变化" for f in worth["facts"])

    cash = ask.answer("现在还有多少现金？", maya, use_llm=False)
    assert "可动用现金" in cash["answer"] and any(f["label"] == "未来30天账单" for f in cash["facts"])

    top = ask.answer("这个月钱都花在哪里了？", maya, use_llm=False)
    assert "本月至今" in top["answer"] or "本月还没有" in top["answer"]

    # the most natural way to ask "how am I doing" in Chinese must not fall through to a fallback
    for q in ("我这个月财务怎么样？", "我的财务状况如何？", "我现在的财务状况怎么样？"):
        h = ask.answer(q, maya, use_llm=False)
        assert h["intent"] == "health", q
        assert "I can answer" not in h["answer"]

    income = ask.answer("上个月收入怎么样？", maya, use_llm=False)
    assert "入账" in income["answer"] and any(f["label"] == "月均收入" for f in income["facts"])

    flow = ask.answer("上个月结余多少？", maya, use_llm=False)
    assert "入账" in flow["answer"] and "支出" in flow["answer"]


def test_llm_routes_but_cannot_invent_an_amount(maya, monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", lambda *a, **k: None)  # the agent is unavailable, so the model only routes
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: {"intent": "afford", "category": None, "subcategory": None, "merchant": None,
                                                          "period": "this_month", "days": 7, "amount": 99999})
    r = ask.answer("is a new couch a good idea this week?", maya)
    assert r["router"] == "llm" and r["intent"] == "afford"
    assert "verdict" not in r  # no amount in the question, so the model's number is ignored


def test_bad_llm_output_falls_back_to_rules(maya, monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", lambda *a, **k: None)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: {"intent": "transfer_all_my_money"})
    r = ask.answer("What am I paying for subscriptions?", maya)
    assert r["router"] == "rules" and r["intent"] == "subscriptions"


def test_ask_endpoint(monkeypatch):
    from fastapi.testclient import TestClient
    from plainsight.app import app
    c = TestClient(app)
    r = c.post("/api/ask", json={"source": "demo", "persona_id": "diego", "question": "What bills are due this week?"})
    assert r.status_code == 200 and r.json()["intent"] == "bills"
    assert c.post("/api/ask", json={"source": "demo", "persona_id": "nobody", "question": "hi"}).status_code == 400
    assert c.post("/api/ask", json={"source": "demo", "persona_id": "diego", "question": ""}).status_code == 422


def test_llm_client_speaks_openai_compatible_json(monkeypatch):
    seen = {}

    class Resp:
        def raise_for_status(self): pass
        def json(self): return {"choices": [{"message": {"content": '```json\n{"intent": "bills"}\n```'}}]}

    def fake_post(url, json, headers, timeout):
        seen.update(url=url, body=json, auth=headers["Authorization"])
        return Resp()

    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-test")
    monkeypatch.setattr(ai.httpx, "post", fake_post)
    assert ai.chat_json("Reply in JSON.", "q") == {"intent": "bills"}
    assert seen["url"] == "https://api.deepseek.com/chat/completions" and seen["auth"] == "Bearer sk-test"
    assert seen["body"]["model"] == "deepseek-chat" and seen["body"]["response_format"] == {"type": "json_object"}


@pytest.mark.parametrize("persona", ["maya", "diego", "priya"])
def test_every_follow_up_is_answerable(persona):
    h = households.build(persona, date(2026, 11, 22))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    seen, queue = set(), list(rules.SUGGESTIONS)
    while queue and len(seen) < 60:
        q = queue.pop(0)
        if q in seen:
            continue
        seen.add(q)
        r = ask.answer(q, o)
        assert r["intent"] != "help", q
        assert r["answer"], q
        queue += r["followups"]
    assert len(seen) > len(rules.SUGGESTIONS)


def test_merchant_follow_up_keeps_the_merchant(maya):
    r = ask.answer("How much did I spend at netflix this year?", maya)
    assert "How much did I spend at netflix last month?" in r["followups"]


def test_a_purchase_is_weighed_against_habits_not_just_the_balance(maya):
    dinner = ask.answer("Should I spend $200 on dinner this week?", maya, use_llm=False)
    assert dinner["verdict"] == "splurge" and "typical meal out" in dinner["answer"]
    phone = ask.answer("Can I afford a $1,199 iPhone?", maya, use_llm=False)
    assert phone["verdict"] in ("big", "stretch") and "months of what you usually have left" in phone["answer"]
    assert "×" not in phone["answer"]  # a phone is not compared with a typical shopping trip


def test_how_am_i_doing(maya):
    r = ask.answer("How am I doing financially?", maya, use_llm=False)
    labels = {f["label"] for f in r["facts"]}
    assert r["intent"] == "health" and "Savings rate" in labels and "Cash covers essentials for" in labels
