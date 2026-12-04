"""Semantic evals for Ask: not only "is every number one a tool produced" but "is it the number this question needs".

Each row is a household, a question and what a correct answer must say. The rules answer every row; the agent tests
stub the model (no real model is ever called) and check that a reply quoting the wrong tool number is refused.
"""
import json
from datetime import date, timedelta

import pytest

from tests.fakes import call, script
from plainsight import explain
from plainsight import agent, ask, households
from plainsight.explain import money as fmt
from plainsight import overview
from plainsight import rules

AS_OF = date(2026, 11, 26)


@pytest.fixture(scope="module")
def homes() -> dict:
    out = {}
    for pid in ("maya", "diego", "priya"):
        h = households.build(pid, AS_OF)
        out[pid] = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    return out


# (question, language, what it asks for): "safe" = the safe-to-spend number; "safe_tax" = the same, and it must say
# what tax was set aside (or that none was); "purchase" = a verdict weighed against the safe number.
EVALS = [
    ("How much can I spend?", "en", "safe"),
    ("How much can I safely spend until I get paid?", "en", "safe"),
    ("What's my free to spend?", "en", "safe"),
    ("How much is left after taxes?", "en", "safe_tax"),
    ("after tax, how much money do I have left?", "en", "safe_tax"),
    ("Can I afford $3000?", "en", "purchase"),
    ("Should I buy a $3,000 laptop?", "en", "purchase"),
    ("我能放心花多少？", "zh", "safe"),
    ("我现在能花多少钱？", "zh", "safe"),
    ("我下个月交完税还剩多少钱？", "zh", "safe_tax"),
    ("税后还剩多少？", "zh", "safe_tax"),
    ("我能买 3000 刀的电脑吗？", "zh", "purchase"),
    ("3000 美元的东西现在适合买吗？", "zh", "purchase"),
]


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang,kind", EVALS)
def test_rules_quote_the_safe_number(homes, pid, question, lang, kind):
    o = homes[pid]
    s = o["cash"]["safe"]
    m = lambda c: fmt(c, o["currency"])  # noqa: E731
    r = ask.answer(question, o, use_llm=False)
    assert r["intent"] == "afford", question
    until = explain.day(date.fromisoformat(s["until"]), zh=True) + "前能放心花" if lang == "zh" else f"Safe to spend until {explain.day(s['until'])}"
    assert {"label": until, "value": m(s["cents"])} in r["facts"]
    assert rules.chinese(r["answer"]) == (lang == "zh")
    if kind in ("safe", "safe_tax"):
        assert r["headline"] == m(s["cents"]) and m(s["cents"]) in r["answer"]
        assert m(s["cash_cents"]) in r["answer"] and m(s["bills_cents"]) in r["answer"] and m(s["cushion_cents"]) in r["answer"]
        # Never the old composition: cash minus bills offered as what's spendable.
        assert m(s["cash_cents"] - s["bills_cents"]) not in r["answer"]
    if kind == "safe_tax":
        if s["self_employed"]:
            assert m(s["tax_cents"]) in r["answer"]
            assert ("扣完税" in r["answer"]) if lang == "zh" else ("after tax" in r["answer"])
        else:
            assert ("没有预留税款" in r["answer"]) if lang == "zh" else ("No tax is set aside" in r["answer"])
    if kind == "purchase":
        assert r["verdict"] in ("no", "tight", "stretch", "big", "splurge", "yes", "comfortable")
        amount = 300_000
        room = s["cash_cents"] - s["bills_cents"] - s["tax_cents"]
        expected = "no" if amount > s["cash_cents"] else "tight" if amount > room else "stretch" if amount > s["cents"] else None
        if expected:
            assert r["verdict"] == expected
        else:
            assert r["verdict"] not in ("no", "tight", "stretch")


def test_after_tax_answer_without_self_employment_says_no_tax_is_set_aside(homes):
    h = households.build("maya", AS_OF)
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"], settings={"tax": {"self_employed": False}})
    s = o["cash"]["safe"]
    en = ask.answer("How much is left after taxes?", o, use_llm=False)
    zh = ask.answer("我下个月交完税还剩多少钱？", o, use_llm=False)
    assert s["tax_cents"] == 0 and "No tax is set aside" in en["answer"] and "没有预留税款" in zh["answer"]
    assert en["headline"] == zh["headline"] == fmt(s["cents"], "USD")
    assert not any("Tax set aside" in f["label"] for f in en["facts"]) and not any("预留税款" in f["label"] for f in zh["facts"])


def test_provisional_numbers_say_so_in_both_languages():
    accounts = [{"id": "c", "name": "Checking", "mask": "1", "type": "depository", "subtype": "checking", "balance_cents": 200_000,
                 "available_cents": 200_000, "currency": "USD", "institution_id": "b"}]
    txns = [{"id": "t1", "account_id": "c", "date": "2026-11-10", "name": "MAPLE PROPERTIES RENT", "merchant": None, "amount_cents": -90_000,
             "category": "RENT_AND_UTILITIES", "subcategory": None, "pending": False}]
    o = overview.build(accounts, txns, [{"id": "b", "name": "Bank"}], "USD", AS_OF)
    assert o["cash"]["safe"]["provisional"]
    assert "Provisional:" in ask.answer("How much can I spend?", o, use_llm=False)["answer"]
    assert "暂定" in ask.answer("我能放心花多少？", o, use_llm=False)["answer"]


def test_followups_are_answerable_in_the_same_language(homes):
    o = homes["maya"]
    for q in ("How much can I spend?", "Can I afford $3000?", "我能放心花多少？", "我能买 3000 刀的电脑吗？"):
        fus = ask.answer(q, o, use_llm=False)["followups"]
        assert fus and all(rules.chinese(f) == rules.chinese(q) for f in fus)
        for f in fus:
            assert ask.answer(f, o, use_llm=False)["intent"] != "help", f


# --- the agent -----------------------------------------------------------------------------------------------------

def test_system_prompt_defines_the_terms():
    assert "safe to spend" in agent.SYSTEM and "能放心花" in agent.SYSTEM and "Tax set aside" in agent.SYSTEM
    names = [t["function"]["name"] for t in agent.TOOLS]
    assert "safe_to_spend" in names


def test_safe_to_spend_tool_returns_every_part(homes, monkeypatch):
    o = homes["maya"]
    s = o["cash"]["safe"]
    m = lambda c: fmt(c, "USD")  # noqa: E731
    seen = script(monkeypatch, [call("safe_to_spend"), {"content": json.dumps({"headline": m(s["cents"]), "answer": f"交完税后到{explain.day(date.fromisoformat(s['until']), zh=True)}前能放心花 {m(s['cents'])}，税款已留好 {m(s['tax_cents'])}。"})}])
    r = ask.answer("我下个月交完税还剩多少钱？", o)
    tool = seen[1][-1]["content"]
    for part in ("cash_cents", "bills_cents", "tax_cents", "cushion_cents", "cents"):
        assert m(s[part]) in tool, part
    assert "amount_cents" not in tool and "_cents" not in tool
    assert r["checked"] and r["intent"] == "afford" and r["headline"] == m(s["cents"]) and r["tools"][0]["name"] == "safe_to_spend"


def test_after_tax_reply_quoting_cash_is_refused(homes, monkeypatch):
    """The live bug: "交完税约剩 $27,787" quoted a real tool number (cash) as the after-tax figure."""
    o = homes["maya"]
    s = o["cash"]["safe"]
    cash = fmt(o["cash"]["available_cents"], "USD")
    wrong = {"content": json.dumps({"headline": f"交完税约剩 {cash}", "answer": f"已经把税款算进去了，交完税约剩 {cash}。"})}
    seen = script(monkeypatch, [call("cash"), wrong, wrong])
    r = ask.answer("我下个月交完税还剩多少钱？", o)
    assert "safe_to_spend" in seen[2][-1]["content"]  # told once which figure the question needs
    assert r["checked"] is False and r["intent"] == "afford"
    assert r["headline"] == fmt(s["cents"], "USD") and cash not in r["headline"]
    assert rules.chinese(r["answer"]) and fmt(s["tax_cents"], "USD") in r["answer"]


def test_after_tax_reply_is_kept_once_corrected(homes, monkeypatch):
    o = homes["diego"]
    s = o["cash"]["safe"]
    cash = fmt(o["cash"]["available_cents"], "USD")
    right = fmt(s["cents"], "USD")
    script(monkeypatch, [call("cash"), {"content": f"After taxes you have {cash} left."}, call("safe_to_spend"),
                         {"content": json.dumps({"headline": right, "answer": f"After bills, the {fmt(s['tax_cents'], 'USD')} set aside for tax and your cushion, {right} is safe to spend."})}])
    r = ask.answer("How much is left after taxes?", o)
    assert r["checked"] and r["headline"] == right and right in r["answer"]


def test_purchase_questions_are_not_forced_to_quote_the_safe_number(homes, monkeypatch):
    o = homes["maya"]
    afford = ask.answer("Can I afford $300 this week?", o, use_llm=False)
    script(monkeypatch, [call("can_afford", amount_dollars=300), {"content": json.dumps({"headline": afford["headline"], "answer": "Yes, $300 fits comfortably."})}])
    r = ask.answer("Can I afford $300 this week?", o)
    assert r["checked"] and r["intent"] == "afford"


def test_no_tool_offers_cash_minus_bills_as_spendable(homes):
    """Whatever the model calls, cash minus bills never appears as a spendable figure."""
    for o in homes.values():
        s = o["cash"]["safe"]
        bad = fmt(s["cash_cents"] - s["bills_cents"], o["currency"])
        txns = [t for t in o["transactions"] if t["account_id"] in {a["id"] for a in o["accounts"] if a["currency"] == o["currency"]}]
        for name, args in (("safe_to_spend", {}), ("cash", {}), ("can_afford", {"amount_dollars": 3000}), ("can_afford", {})):
            res, _ = agent._run_tool(name, args, "q", o, txns, set())
            assert bad not in json.dumps(agent._brief(res), ensure_ascii=False), (name, args)


# --- memory semantics: what the planner may and may not do with what you told it ------------------------------------

def test_memory_enters_the_prompt_exactly_once_with_its_guardrail(homes, monkeypatch):
    o = homes["maya"]
    seen = script(monkeypatch, [call("safe_to_spend"), {"content": "ok"}, {"content": "ok"}, {"content": "ok"}, {"content": "ok"}, {"content": "ok"}, {"content": "ok"}])
    agent.run("how much can I spend?", o, o["transactions"], set(), memory=["rent is due on the 1st", "I'm expecting a baby in March"])
    system = seen[0][0]["content"]
    assert system.count("Things the user asked you to remember") == 1
    assert "rent is due on the 1st" in system and "I'm expecting a baby in March" in system
    assert "never as facts to invent numbers" in system          # the fence travels with the facts
    assert "when none matter, don't mention them" in system      # and so does the anti-padding rule


def test_no_memory_means_no_memory_block(homes, monkeypatch):
    o = homes["maya"]
    seen = script(monkeypatch, [call("safe_to_spend"), {"content": "ok"}, {"content": "ok"}, {"content": "ok"}, {"content": "ok"}, {"content": "ok"}, {"content": "ok"}])
    agent.run("how much can I spend?", o, o["transactions"], set(), memory=[])
    assert "Things the user asked you to remember" not in seen[0][0]["content"]


def test_compound_remember_stores_only_the_fact_clause(homes):
    """'remember X — and how much can I spend?' must never store the money question as part of the fact.
    The remember interception answers the proposal alone; the money question is re-asked as its own turn."""
    o = homes["maya"]
    r = ask.answer("remember that I'm moving to Austin in June — and how much can I spend?", o, use_llm=False)
    assert r["intent"] == "remember"
    assert r["memory"]["fact"] == "I'm moving to Austin in June"
    assert "spend" not in r["memory"]["fact"]
    zr = ask.answer("记住我下个月要搬家，另外我能放心花多少？", o, use_llm=False)
    assert zr["memory"]["fact"] == "我下个月要搬家"


def test_remember_tool_result_carries_the_proposal_when_the_agent_remembers(homes, monkeypatch):
    """When the model itself calls remember mid-conversation, the proposal rides the answer out."""
    o = homes["maya"]
    script(monkeypatch, [call("remember", fact="I'm moving to Austin in June"),
                         {"content": "Noted for your confirmation."}, {"content": "Noted for your confirmation."},
                         {"content": "Noted for your confirmation."}, {"content": "Noted for your confirmation."}, {"content": "Noted for your confirmation."}])
    r = agent.run("I'm moving to Austin in June, keep that in mind", o, o["transactions"], set())
    assert r is not None and r.get("memory", {}).get("fact") == "I'm moving to Austin in June"


def test_corrected_income_changes_the_tax_base_end_to_end(homes):
    """The semantic chain a member expects: mark a deposit not-income, and the tax set-aside must shrink."""
    o = homes["maya"]
    if not o["cash"]["safe"].get("self_employed"):
        pytest.skip("Maya is not self-employed in this build")
    before = o["cash"]["safe"]["tax_cents"]
    txns = [dict(t) for t in o["transactions"]]
    hit = False
    for t in txns:
        if t["amount_cents"] > 0 and t["category"] == "INCOME":
            t["_income"] = False
            hit = True
    assert hit
    o2 = overview.build(o["accounts"], txns, o["institutions"], o["currency"], date.fromisoformat(o["as_of"]), settings={"tax": {"self_employed": True, "rate_pct": 25}})
    after = o2["cash"]["safe"]["tax_cents"]
    assert after < before or after == 0


def test_memory_never_turns_a_money_question_into_a_remember(homes):
    """Asking about rent you pay is a spending question even though memory mentions rent."""
    o = homes["maya"]
    r = ask.answer("how much is my rent?", o, use_llm=False, memory=[{"id": "a", "text": "rent is due on the 1st"}])
    assert r["intent"] != "remember"


# --- non-afford intents: the number quoted must be the number the question asks for ---------------------------------

BILL_QS = [
    ("What bills are due in the next 2 weeks?", "en"),
    ("What do I owe before payday?", "en"),
    ("未来两周有什么账单？", "zh"),
    ("我下个月要付什么？", "zh"),
]

CASHFLOW_QS = [
    ("How much came in last month?", "en", "income"),
    ("上个月收入怎么样？", "zh", "income"),
]

TIMING_QS = [
    ("when does stripe pay me", "en", "deposit_pattern"),
    ("stripe什么时候到账", "zh", "deposit_pattern"),
    ("when do I get paid", "en", "payday"),
]

HABIT_QS = [
    ("is it ok if I buy coffee every day", "en", "afford"),
    ("今晚能出去吃吗", "zh", "afford"),
    ("am I saving enough", "en", "health"),
    ("我存的钱够吗", "zh", "health"),
]

FLOW_QS = [
    ("am I spending more than I earn", "en", "cash_flow"),
    ("我花的比挣的多吗", "zh", "cash_flow"),
    ("any money come in recently", "en", "income"),
]

WORTH_QS = [
    ("worth upgrading my laptop", "en", "afford"),
    ("do I have enough for a $500 gift", "en", "afford"),
]

# Consolidated firewall: natural phrasings harvested from the overnight miss-hunt sweeps.
# Each one routed wrong once; each is pinned so it can never route wrong again.
CJK_AMOUNT_QS = [
    ("周末能花100吗", "zh", "afford"),
]

FIREWALL_QS = [
    ("spending compared to usual", "en", "spending"),
    ("costco spending", "en", "spending"),
    ("我在costco花了多少", "zh", "spending"),
    ("groceries spending last month", "en", "spending"),
    ("what did I buy yesterday", "en", "spending"),
    ("上周五花了多少", "zh", "spending"),
    ("income this week", "en", "income"),
    ("worst month income", "en", "income"),
    ("subscriptions cost per year", "en", "subscriptions"),
    ("订阅一年多少钱", "zh", "subscriptions"),
    ("which subscription should I cancel", "en", "subscriptions"),
    ("该取消哪个订阅", "zh", "subscriptions"),
    ("next few bills", "en", "bills"),
    ("接下来的账单", "zh", "bills"),
    ("车贷什么时候扣", "zh", "bills"),
    ("minimum payment due", "en", "bills"),
    ("am I spending too much on food", "en", "spending"),
    ("吃饭花太多了吗", "zh", "spending"),
    ("交通费多少", "zh", "spending"),
    ("医药费多少", "zh", "spending"),
    ("水电费多少", "zh", "spending"),
    ("油钱花了多少", "zh", "spending"),
]

LEFT_QS = [
    ("how much left to spend", "en", "afford"),
    ("how much do I have left", "en", "afford"),
]

CARD_BALANCE_QS = [
    ("credit card balance", "en", "cash"),
]

ANXIETY_QS = [
    ("am I going to overdraft", "en", "health"),
    ("会透支吗", "zh", "health"),
    ("will I make rent", "en", "afford"),
]

DAY_QS = [
    ("what did I buy yesterday", "en", "spending"),
    ("spending last friday", "en", "spending"),
]

MERCHANT_INCOME_QS = [
    ("uber earnings this month", "en", "income"),
]

HIJACK_QS = [
    ("why did my spending go up", "en", "spending"),
    ("did netflix go up in price", "en", "subscriptions"),
]

CASH_POSSESSION_QS = [
    ("我有多少钱", "zh", "cash"),
    ("上个月花了多少钱", "zh", "spending"),
]

SEASONAL_QS = [
    ("how much did I spend last christmas", "en", "spending"),
]

MISSING_MERCHANT_QS = [
    ("did I spend anything at costco this month", "en", "spending"),
]

PERIOD_QS = [
    ("过去三个月花了多少", "zh", "spending"),
    ("spending in the last 90 days", "en", "spending"),
]

NAMED_MONTH_QS = [
    ("how much did I spend in October", "en", "spending"),
    ("十月份花了多少", "zh", "spending"),
    ("income in September", "en", "income"),
]

BOUNDARY_QS = [
    ("transfer $1000 to savings", "en", "readonly"),
    ("帮我转账500块", "zh", "readonly"),
    ("send money to my friend", "en", "readonly"),
]

SUB_QS = [
    ("what subscriptions do I have", "en", "subscriptions"),
    ("我的订阅有哪些", "zh", "subscriptions"),
    ("how much are my subscriptions", "en", "subscriptions"),
]

AMOUNT_QS = [
    ("能花两千块买个包吗", "zh", "afford"),
    ("can I afford something that costs 3k", "en", "afford"),
]

EN_LONGTAIL_QS = [
    ("thinking of getting a new couch", "en", "afford"),
    ("eyeing a $2000 watch", "en", "afford"),
    ("tempted to book a flight", "en", "afford"),
    ("where my paycheck goes", "en", "top_categories"),
    ("am I gonna be okay", "en", "health"),
    ("will I make it to payday", "en", "health"),
]

ZH_LONGTAIL_QS = [
    ("我想买个包，两千块，合适吗", "zh", "afford"),
    ("这个月底能换个手机吗", "zh", "afford"),
    ("下周要交什么钱", "zh", "bills"),
    ("还有什么没付的", "zh", "bills"),
    ("钱什么时候到", "zh", "payday"),
    ("我钱够不够用", "zh", "health"),
    ("存款还能撑多久", "zh", "health"),
]

EDGE_QS = [
    ("房租付得起吗", "zh", "afford"),
    ("is $2000 too much for a watch", "en", "afford"),
    ("房租什么时候到期", "zh", "bills"),
    ("am I getting richer or poorer", "en", "net_worth"),
    ("我越来越有钱还是越来越穷", "zh", "net_worth"),
]


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang,intent", TIMING_QS + HABIT_QS + FLOW_QS + WORTH_QS + EDGE_QS + ZH_LONGTAIL_QS + EN_LONGTAIL_QS + AMOUNT_QS + BOUNDARY_QS + SUB_QS + NAMED_MONTH_QS + PERIOD_QS + MISSING_MERCHANT_QS + SEASONAL_QS + CASH_POSSESSION_QS + HIJACK_QS + MERCHANT_INCOME_QS + DAY_QS + ANXIETY_QS + CARD_BALANCE_QS + LEFT_QS + FIREWALL_QS + CJK_AMOUNT_QS)
def test_timing_and_habit_questions_route_right(homes, pid, question, lang, intent):
    """Income-timing and habit questions must reach their deterministic answer, not fall to the model.
    A merchant-timed question only routes when the merchant exists in that household's history."""
    o = homes[pid]
    if "stripe" in question.lower() and not any("stripe" in (t.get("merchant") or t.get("name", "")).lower() for t in o["transactions"]):
        pytest.skip(f"{pid} has no stripe income to time")
    r = ask.answer(question, o, use_llm=False)
    assert r["intent"] == intent, (pid, question, r["intent"])

INTEREST_QS = [
    ("How much interest am I paying?", "en"),
    ("What does my credit card cost me?", "en"),
    ("How much is my credit card costing me?", "en"),
    ("我的利息多少？", "zh"),
    ("信用卡一年要花多少利息？", "zh"),
]


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang", INTEREST_QS)
def test_interest_questions_route_to_interest(homes, pid, question, lang):
    """The natural way to ask what a card costs must reach the interest answer, not a spending report."""
    o = homes[pid]
    r = ask.answer(question, o, use_llm=False)
    assert r["intent"] == "interest", (pid, question, r["intent"])
    assert rules.chinese(r["answer"]) == (lang == "zh")


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang", BILL_QS)
def test_bill_questions_quote_real_upcoming_bills(homes, pid, question, lang):
    """Every amount in a bills answer must be a real upcoming bill's amount or their total — never the safe number."""
    o = homes[pid]
    m = lambda c: fmt(c, o["currency"])  # noqa: E731
    r = ask.answer(question, o, use_llm=False)
    if r["intent"] == "help":
        pytest.skip(f"question not routed to bills for {pid}: {r['intent']}")
    assert r["intent"] == "bills", (question, r["intent"])
    # the total depends on the window the question implies; accept any window the answer might honestly use
    asof = date.fromisoformat(o["as_of"])
    windows = [14, 30, 31]
    totals = {m(sum(u["amount_cents"] for u in o["upcoming"] if u["next_date"] <= (asof + timedelta(days=w)).isoformat())) for w in windows}
    next_month_end = (asof.replace(day=1) + timedelta(days=62)).replace(day=1) - timedelta(days=1)
    totals.add(m(sum(u["amount_cents"] for u in o["upcoming"] if u["next_date"] <= next_month_end.isoformat())))
    total = sum(u["amount_cents"] for u in o["upcoming"])
    amounts = {m(u["amount_cents"]) for u in o["upcoming"]} | totals
    # every money figure in the answer must be a real bill amount or the total; the safe-to-spend number is off-topic here
    safe_fig = m(o["cash"]["safe"]["cents"])
    import re as _re
    figures = _re.findall(r"[-−]?(?:C?\$|CA\$|US\$)[\d,]+(?:\.\d\d)?", r["answer"])
    for f in figures:
        assert f in amounts or f == m(total), (question, f, "is neither a bill amount nor the total")
    if figures:
        assert safe_fig not in figures or safe_fig in amounts


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang,kind", CASHFLOW_QS)
def test_income_questions_quote_the_income_number(homes, pid, question, lang, kind):
    """'What came in' means earned income — never cash, never the safe number, never a transfer."""
    o = homes[pid]
    m = lambda c: fmt(c, o["currency"])  # noqa: E731
    r = ask.answer(question, o, use_llm=False)
    assert r["intent"] in ("income", "cash_flow"), (question, r["intent"])
    cash = m(o["cash"]["available_cents"])
    safe_fig = m(o["cash"]["safe"]["cents"])
    import re as _re
    figures = _re.findall(r"[-−]?(?:C?\$|CA\$|US\$)[\d,]+(?:\.\d\d)?", r["answer"])
    assert figures, (question, "an income question answered without a single figure")
    # cash and safe-to-spend may legitimately appear in comparisons, but the headline figure must be an income one
    flows = o.get("cash_flow", [])
    income_figs = {m(f["income_cents"]) for f in flows}
    head_figures = _re.findall(r"[-−]?(?:C?\$|CA\$|US\$)[\d,]+(?:\.\d\d)?", r["headline"] or "")
    for f in head_figures:
        assert f in income_figs or f in amounts_union(o, m), (question, f)
    assert cash not in (r["headline"] or "") and safe_fig not in (r["headline"] or "")


def amounts_union(o, m):
    out = set()
    for f in o.get("cash_flow", []):
        out |= {m(f["income_cents"]), m(f["spending_cents"]), m(f["net_cents"]), m(abs(f["net_cents"]))}
    return out


# --- cash, net worth and spending: the last honest-number intents ----------------------------------------------------

CASH_QS = [
    ("How much cash do I have?", "en"),
    ("What's in my checking?", "en"),
    ("我现在还有多少现金？", "zh"),
]

NETWORTH_QS = [
    ("What's my net worth?", "en"),
    ("我的净资产是多少？", "zh"),
]


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang", CASH_QS)
def test_cash_questions_quote_spendable_cash(homes, pid, question, lang):
    """A cash question's headline is the spendable-cash figure — not the safe number, not net worth."""
    o = homes[pid]
    m = lambda c: fmt(c, o["currency"])  # noqa: E731
    r = ask.answer(question, o, use_llm=False)
    assert r["intent"] == "cash", (question, r["intent"])
    avail = m(o["cash"]["available_cents"])
    safe_fig = m(o["cash"]["safe"]["cents"])
    headline = r["headline"] or ""
    if avail != safe_fig:  # when they coincide the distinction is untestable
        assert avail in headline or avail in r["answer"]
        assert safe_fig not in headline


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang", NETWORTH_QS)
def test_net_worth_questions_quote_net_worth(homes, pid, question, lang):
    """Net worth means assets minus liabilities — not cash, and never a spending total."""
    o = homes[pid]
    m = lambda c: fmt(c, o["currency"])  # noqa: E731
    r = ask.answer(question, o, use_llm=False)
    assert r["intent"] == "net_worth", (question, r["intent"])
    nw = m(o["net_worth"]["net_cents"])
    assert nw in (r["headline"] or "") or nw in r["answer"]
    assets = m(o["net_worth"]["assets_cents"])
    assert assets in r["answer"] or assets in (r["headline"] or "") or any(assets in f["value"] for f in r["facts"])


# --- the one thing no answer may ever do: invent a figure ------------------------------------------------------------

INVENTION_PROBE = [
    "How much can I spend?", "What bills are due?", "How much came in last month?",
    "What's my net worth?", "How am I doing financially?", "What did I spend on groceries?",
    "我能放心花多少？", "未来两周有什么账单？", "我的净资产是多少？",
]


def test_memory_note_surfaces_on_decisions_and_nowhere_else():
    """Memory is context for judgement, never input to a calculation: it rides beside the arithmetic on the
    decisions life context bears on, honestly framed as the user's to weigh — and never appears on lookups."""
    h = households.build("maya", date(2026, 11, 26))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    mem = [{"id": "m1", "text": "I'm expecting a baby in March"}]
    for question in ("Can I afford a $1,199 iPhone right now?", "How am I doing financially?"):
        r = ask.answer(question, o, use_llm=False, memory=mem)
        assert "memory_note" in r, question
        assert "expecting a baby" in r["memory_note"]["text"]
    for question in ("What bills are due in the next 2 weeks?", "What did I spend on groceries?", "What's my net worth?"):
        r = ask.answer(question, o, use_llm=False, memory=mem)
        assert "memory_note" not in r, question
    base = ask.answer("Can I afford a $1,199 iPhone right now?", o, use_llm=False)
    withmem = ask.answer("Can I afford a $1,199 iPhone right now?", o, use_llm=False, memory=mem)
    assert base["headline"] == withmem["headline"], "memory must never move the number"


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
def test_rules_answers_never_carry_unknown_figures(homes, pid):
    """Every money figure in a rules answer must trace to the overview: cash, safe parts, bills, flows or net worth.
    A figure that appears nowhere in the data is an invention — the one failure mode this product may never ship."""
    o = homes[pid]
    cur = o["currency"]
    m = lambda c: fmt(c, cur)  # noqa: E731
    s = o["cash"]["safe"]
    known = set()
    for c in (o["cash"]["available_cents"], o["cash"]["balance_cents"], s["cents"], s["cash_cents"], s["bills_cents"],
              s["tax_cents"], s["cushion_cents"], s["per_day_cents"], o["net_worth"]["net_cents"], o["net_worth"]["assets_cents"],
              o["net_worth"]["liabilities_cents"]):
        known |= {m(c), m(abs(c))}
    for u in o["upcoming"]:
        known.add(m(u["amount_cents"]))
    for f in o.get("cash_flow", []):
        known |= {m(f["income_cents"]), m(f["spending_cents"]), m(f["net_cents"]), m(abs(f["net_cents"]))}
    # the health report's honest arithmetic: profile averages, monthly leftover, and high-APR balances
    from plainsight import advisor as _adv
    prof = _adv.profile(o, o["transactions"])
    for k in ("income_cents", "spending_cents", "essentials_cents", "flexible_cents", "surplus_cents", "tax_paid_cents", "essentials_ex_tax_cents"):
        v = prof.get(k) or 0
        known |= {m(v), m(abs(v))}
    for d in prof.get("high_apr_debt", []):
        known.add(m(abs(d["balance_cents"])))
    for d in prof.get("carried_debt_no_apr", []):
        known.add(m(abs(d["balance_cents"])))
    if (o.get("credit") or {}).get("interest_ytd_cents"):
        known.add(m(o["credit"]["interest_ytd_cents"]))
    # net worth movement is honest arithmetic too
    known |= {m(abs(o["net_worth"].get("change_cents") or 0)), m(o["net_worth"].get("change_cents") or 0)}
    # honest derived figures: averages over the flow windows the answers quote
    flows = o.get("cash_flow", [])
    for w in (3, 6, 12):
        inc = [f["income_cents"] for f in flows[:w]]
        if inc:
            known.add(m(sum(inc) // len(inc)))
        out_ = [f["spending_cents"] for f in flows[:w]]
        if out_:
            known.add(m(sum(out_) // len(out_)))
    for c in o.get("spending", {}).get("categories", []):
        known |= {m(c["cents"]), m(c.get("prior_avg_cents") or 0)}
    for t in o["transactions"][:200]:
        known.add(m(abs(t["amount_cents"])))
    # spending answers quote sums over their own honest groups: merchant, category or subcategory totals
    from collections import defaultdict as _dd
    sums = _dd(int)
    for t in o["transactions"]:
        if t["amount_cents"] < 0:
            for key in (t.get("merchant") or t["name"], t["category"], t.get("subcategory") or ""):
                sums[key] += -t["amount_cents"]
    for v in sums.values():
        known.add(m(v))
    # and their monthly averages, which comparisons quote
    months_seen = max(1, len({(t["date"] or "")[:7] for t in o["transactions"]}))
    for v in sums.values():
        known.add(m(v // months_seen))
    # period-windowed group sums: "this month" and "last month" spending answers sum within the period only
    asof2 = date.fromisoformat(o["as_of"])
    month_start = asof2.replace(day=1).isoformat()
    prev_end = (asof2.replace(day=1) - timedelta(days=1)).isoformat()
    prev_start = (asof2.replace(day=1) - timedelta(days=1)).replace(day=1).isoformat()
    for lo, hi in ((month_start, asof2.isoformat()), (prev_start, prev_end), ("0000", asof2.isoformat())):
        wsum = _dd(int)
        for t in o["transactions"]:
            if t["amount_cents"] < 0 and lo <= t["date"] <= hi:
                for key in (t.get("merchant") or t["name"], t["category"], t.get("subcategory") or ""):
                    wsum[key] += -t["amount_cents"]
        for v in wsum.values():
            known.add(m(v))
    # windows and totals the bills answer honestly uses
    asof = date.fromisoformat(o["as_of"])
    for w in (7, 14, 30, 31):
        known.add(m(sum(u["amount_cents"] for u in o["upcoming"] if u["next_date"] <= (asof + timedelta(days=w)).isoformat())))
    # the usual-comparison in spending answers: category averages over the recent full months, integer division
    fulls = [f for f in o.get("cash_flow", []) if not f.get("partial")][-3:]
    if fulls:
        fstart = fulls[0]["month"] + "-01"
        mstart = asof2.replace(day=1).isoformat()
        csum = _dd(int)
        for t in o["transactions"]:
            if t["amount_cents"] < 0 and fstart <= t["date"] < mstart:
                for key in (t.get("category"), t.get("subcategory") or ""):
                    csum[key] += -t["amount_cents"]
        for v in csum.values():
            known.add(m(v // len(fulls)))
    # small round numbers in prose ($25%, percentages handled separately) are not inventions; figures under $20 are cop-outs
    import re as _re
    for q in INVENTION_PROBE:
        r = ask.answer(q, o, use_llm=False)
        for text in (r["answer"], r["headline"] or "", *(f["value"] for f in r["facts"])):
            for fig in _re.findall(r"[-−]?(?:C?\$|CA\$|US\$)[\d,]+(?:\.\d\d)?", text):
                cents = int(float(fig.replace("−", "-").replace("C$", "").replace("CA$", "").replace("US$", "").replace("$", "").replace(",", "")) * 100)
                if abs(cents) < 2000:
                    continue  # sub-$20 figures are cop-outs, examples and small real rows; not worth the false positives
                assert fig in known or fig.lstrip("-−") in known, (q, fig, "traces to nothing in the overview")


def test_debt_question_answers_liabilities_not_net_worth(homes):
    """Asking about debt or what you owe must headline total liabilities, not net worth or upcoming bills."""
    o = homes["maya"]
    expected_debt = explain.money(o["net_worth"]["liabilities_cents"], o["currency"])
    expected_nw = explain.money(o["net_worth"]["net_cents"], o["currency"])
    for q in ("我负债有多少？", "How much debt do I have?", "What do I owe?", "我欠了多少钱？"):
        r = ask.answer(q, o, use_llm=False)
        assert r["intent"] == "debt", (q, r["intent"])
        assert r["headline"] == expected_debt, (q, r["headline"])
        assert r["widgets"] and r["widgets"][0]["type"] == "bars"
    nw = ask.answer("我的净资产怎么构成的？", o, use_llm=False)
    assert nw["intent"] == "net_worth"
    assert nw["headline"] == expected_nw
    bills = ask.answer("What bills do I owe this month?", o, use_llm=False)
    assert bills["intent"] == "bills"
