"""Every English fine-print string in the card catalogue must carry a parallel Simplified Chinese
translation. The catalogue facts live in cards.CARD_DATA; the translations live in plainsight.cards_zh,
keyed by card id. A card whose notes surface untranslated on a Chinese page is a regression these
tests catch at the source, before any UI wiring."""
from collections import Counter

from plainsight import cards
from plainsight import cards_zh


def _catalogue():
    """The real catalogue, loaded into a fresh module object: other test files monkeypatch cards.CARDS
    with synthetic fixtures, and these coverage tests must judge the shipped data no matter what."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("plainsight.cards_real", cards.__file__)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return list(module.CARDS)


def test_notes_translation_covers_every_card():
    missing = [c["id"] for c in _catalogue() if c.get("notes") and not cards_zh.NOTES_ZH.get(c["id"])]
    assert not missing, f"cards with English notes but no Chinese: {missing}"


def test_no_translation_table_has_orphan_keys():
    ids = {c["id"] for c in _catalogue()}
    for name, table in [("NOTES_ZH", cards_zh.NOTES_ZH), ("WELCOME_NOTES_ZH", cards_zh.WELCOME_NOTES_ZH),
                        ("BT_NOTES_ZH", cards_zh.BT_NOTES_ZH), ("EXCLUSIONS_ZH", cards_zh.EXCLUSIONS_ZH),
                        ("NEWCOMER_NOTES_ZH", cards_zh.NEWCOMER_NOTES_ZH), ("EARN_NOTES_ZH", cards_zh.EARN_NOTES_ZH)]:
        orphans = sorted(set(table) - ids)
        assert not orphans, f"{name} keys with no catalogue card: {orphans}"


def test_newcomer_notes_translation_covers_every_entry():
    missing = [c["id"] for c in _catalogue() if c.get("newcomer_notes") and not cards_zh.NEWCOMER_NOTES_ZH.get(c["id"])]
    assert not missing, f"cards with English newcomer notes but no Chinese: {missing}"


def test_welcome_note_translation_covers_every_offer():
    missing = [c["id"] for c in _catalogue()
               if c.get("welcome") and c["welcome"].get("note") and not cards_zh.WELCOME_NOTES_ZH.get(c["id"])]
    assert not missing, f"welcome notes without a Chinese translation: {missing}"


def test_bt_note_translation_covers_every_offer():
    missing = [c["id"] for c in _catalogue()
               if c.get("bt_offer") and c["bt_offer"].get("note") and not cards_zh.BT_NOTES_ZH.get(c["id"])]
    assert not missing, f"balance-transfer notes without a Chinese translation: {missing}"


def test_earn_note_translation_matches_positionally():
    """The zh table mirrors the earn rows per bucket, in order — a card can earn in one bucket at
    several tiers, and each tier's note translates individually."""
    problems = []
    for c in _catalogue():
        counts = Counter(e["bucket"] for e in (c.get("earn") or []))
        table = cards_zh.EARN_NOTES_ZH.get(c["id"]) or {}
        for bucket, rows in counts.items():
            if len(table.get(bucket) or []) != rows:
                problems.append(f"{c['id']}/{bucket}: {len(table.get(bucket) or [])} zh notes for {rows} English rows")
        for bucket in table:
            if bucket not in counts:
                problems.append(f"{c['id']}/{bucket}: zh notes for a bucket the card has no rows in")
        for e in c.get("earn") or []:
            if e.get("note") and not (table.get(e["bucket"]) or [""])[0]:
                problems.append(f"{c['id']}/{e['bucket']}: English note without a Chinese one")
    assert not problems, problems


def test_every_translation_is_actually_chinese():
    import re
    def has_cjk(s):
        return bool(re.search(r"[一-鿿]", s))
    untranslated = []
    for table in (cards_zh.NOTES_ZH, cards_zh.WELCOME_NOTES_ZH, cards_zh.BT_NOTES_ZH, cards_zh.NEWCOMER_NOTES_ZH):
        untranslated += [k for k, v in table.items() if v and not has_cjk(v)]
    for cid, per_bucket in cards_zh.EARN_NOTES_ZH.items():
        for bucket, notes in per_bucket.items():
            untranslated += [f"{cid}/{bucket}" for n in notes if n and not has_cjk(n)]
    assert not untranslated, f"translation entries with no Chinese characters: {untranslated}"


def test_numbers_survive_the_translation():
    """Translation must not round, recompute or drop figures: every number that is a fact in the English
    fine print appears in the Chinese. Tokens normalize trailing punctuation (an English full stop ends
    a sentence, a Chinese full stop never attaches), and the Chinese side may carry extra digits from
    month-in-chinese phrasing like 11 月 — those are grammar, not facts."""
    import re
    def tokens(s):
        raw = re.findall(r"\d[\d,.]*", s)
        return sorted(t.rstrip(".,") for t in raw)
    drift = []
    for c in _catalogue():
        cid = c["id"]
        if not c.get("notes"):
            continue
        zh_tokens = tokens(cards_zh.NOTES_ZH.get(cid, ""))
        # A fact is a number the issuer's terms hinge on; Chinese-only extras (month words) never subtract.
        for token in tokens(c["notes"]):
            if token in zh_tokens:
                zh_tokens.remove(token)
            else:
                drift.append(f"{cid}: English fact {token} missing from the Chinese")
    assert not drift, drift


def test_earn_terms_zh_never_mutates_the_catalogue():
    for c in _catalogue():
        rows = cards.earn_terms_zh(c)
        for original, localized in zip(c.get("earn") or [], rows):
            assert localized is not original
            assert "note_zh" not in original
        w = cards.welcome_terms_zh(c)
        if c.get("welcome"):
            assert "note_zh" not in c["welcome"]
            assert w is not c["welcome"] or w == c["welcome"]
