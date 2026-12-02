"""Merchant links drafted in bulk by the cheap model reach users only after they pass the same checks every time."""
import json

import httpx

from plainsight import adapt_merchants, merchants

GOOD = {"name": "Crunchyroll", "manage_url": "https://www.crunchyroll.com/account/membership", "label": "Manage membership"}


def test_a_fit_entry_passes():
    assert merchants.entry_problem("crunchyroll.com", GOOD) is None


def test_links_off_the_merchants_site_or_not_https_are_refused():
    assert merchants.entry_problem("crunchyroll.com", {**GOOD, "manage_url": "http://www.crunchyroll.com/account"})
    assert merchants.entry_problem("crunchyroll.com", {**GOOD, "manage_url": "https://crunchyroll.com.evil.io/x"})
    assert merchants.entry_problem("crunchyroll.com", {**GOOD, "manage_url": "https://example.com/crunchyroll"})


def test_labels_come_from_the_fixed_set_so_they_translate():
    assert merchants.entry_problem("crunchyroll.com", {**GOOD, "label": "Go manage your stuff"})
    assert all(merchants.entry_problem("crunchyroll.com", {**GOOD, "label": label}) is None for label in merchants.LABELS)


def test_the_hand_written_directory_wins_and_bad_rows_never_load(tmp_path, monkeypatch):
    path = tmp_path / "extra.json"
    path.write_text(json.dumps({
        "crunchyroll.com": GOOD,
        "netflix.com": {"name": "Netflix", "manage_url": "https://www.netflix.com/other", "label": "Manage account"},
        "bad.com": {"name": "Bad", "manage_url": "https://elsewhere.com/", "label": "Manage account"},
    }))
    monkeypatch.setattr(merchants, "EXTRA_PATH", path)
    extra = merchants._load_extra()
    assert set(extra) == {"crunchyroll.com"}
    monkeypatch.setattr(merchants, "EXTRA", extra)
    assert merchants.info("Crunchyroll", domain="crunchyroll.com")["manage_url"] == GOOD["manage_url"]
    assert merchants.info("Netflix", domain="netflix.com")["manage_url"] == "https://www.netflix.com/cancelplan"


def test_the_pipeline_keeps_only_drafts_whose_link_answers(monkeypatch):
    drafts = {"merchants": {
        "crunchyroll.com": GOOD,
        "dead.com": {"name": "Dead", "manage_url": "https://dead.com/account", "label": "Manage account"},
        "walled.com": {"name": "Walled", "manage_url": "https://walled.com/account", "label": "Manage account"},
        "unsure.com": {"name": "Unsure", "manage_url": None, "label": "Manage account"},
        "offsite.com": {"name": "Offsite", "manage_url": "https://other.com/", "label": "Manage account"},
    }}
    monkeypatch.setattr(adapt_merchants.ai, "chat_json", lambda *a, **k: drafts)
    status = {"www.crunchyroll.com": 200, "dead.com": 404, "walled.com": 403}
    client = httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(status[req.url.host])))
    kept, rejected = adapt_merchants.run(list(drafts["merchants"]), client, "2026-12-02")
    assert set(kept) == {"crunchyroll.com", "walled.com"}  # a sign-in wall still proves the page exists
    assert kept["crunchyroll.com"]["checked"] == "2026-12-02"
    assert "phone" not in kept["crunchyroll.com"]  # numbers never come from the model
    assert rejected == {"dead.com": "HTTP 404", "unsure.com": "model not confident",
                        "offsite.com": "link is not https on the merchant's own site"}
