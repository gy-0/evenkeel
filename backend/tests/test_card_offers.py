import json
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from plainsight import card_offers as offers, cards, store
from plainsight.app import app

CARD = 'amex-gold'
BASE = 'https://links.example.test/offers/a%2Fb?campaign=X%2BY&tag=1&tag=2#terms'


@pytest.fixture
def manifest(tmp_path, monkeypatch):
    path = tmp_path / 'offers.json'
    monkeypatch.setattr(offers, 'MANIFEST', path)
    monkeypatch.setattr(offers, 'APPROVED_HOSTS', {'links.example.test'})
    offers.active.cache_clear()
    yield path
    offers.active.cache_clear()


def write(path, url=BASE, param='subId1'):
    path.write_text(json.dumps({CARD: {'url': url, 'sub_id': param}}))


def test_reviewed_hop_preserves_link_and_records_exact_token(manifest):
    write(manifest)
    client = TestClient(app)
    r = client.get('/api/cards/go/amex-gold?surface=detail&url=https://other.example&subId1=provided', follow_redirects=False)
    assert r.status_code == 302 and r.headers['cache-control'] == 'no-store'
    loc = r.headers['location']
    token, = parse_qs(urlsplit(loc).query)['subId1']
    assert token != 'provided' and loc == BASE.replace('#', '&subId1=' + token + '#')
    row = store.referral_lookup(token)
    assert row['card_id'] == CARD and row['surface'] == 'detail' and row['state'] == 'clicked'
    assert BASE not in client.get('/api/cards/terms/' + CARD).text
    other = client.get('/api/cards/go/chase-sapphire-preferred?url=' + BASE, follow_redirects=False)
    assert 'example.test' not in other.headers['location'] and 'sid=' in other.headers['location']
    assert client.get('/api/cards/go/not-a-card', follow_redirects=False).status_code == 404


@pytest.mark.parametrize('url,param', [
    ('http://links.example.test/a', None), ('https://links.example.test.evil.test/a', None),
    ('https://u:p@links.example.test/a', None), ('https://links.example.test:443/a', None),
    ('https://links.example.test/', None), (BASE + '\n', None), (BASE, 'unexpected'),
    ('https://links.example.test/a?%73ubId1=', 'subId1'),
])
def test_invalid_offer_rejected_as_a_unit(manifest, url, param):
    write(manifest, url, param)
    with pytest.raises(ValueError):
        offers.load(manifest)
    assert offers.active() == {}


@pytest.mark.parametrize('bad', ['[]', 'not json', '{"unknown": {}}', '{"amex-gold": {}, "amex-gold": {}}'])
def test_cli_rejects_invalid_proposals(manifest, bad):
    manifest.write_text(bad)
    assert offers.main([str(manifest)]) == 1


def test_no_subid_and_audit_without_urls(manifest, capsys):
    write(manifest, param=None)
    assert offers.tracked_url(offers.active()[CARD], 'not-forwarded') == BASE
    assert offers.main([str(manifest)]) == 0
    report = capsys.readouterr().out
    assert f'{CARD}\tconfigured offer' in report and f'{len(cards.CARDS)-1} issuer fallbacks' in report
    assert BASE not in report


def test_commission_is_optional_whole_cents(manifest):
    write(manifest)
    assert offers.active()[CARD].commission_cents == 0 and offers.commission_cents(CARD) == 0
    manifest.write_text(json.dumps({CARD: {'url': BASE, 'sub_id': 'subId1', 'commission_cents': 15000}}))
    offers.active.cache_clear()
    assert offers.commission_cents(CARD) == 15000
    assert offers.commission_cents('chase-sapphire-preferred') == 0


@pytest.mark.parametrize('bad', [-1, 1.5, '15000', True, None, 10_000_001])
def test_commission_rejects_anything_but_whole_cents(manifest, bad):
    manifest.write_text(json.dumps({CARD: {'url': BASE, 'sub_id': 'subId1', 'commission_cents': bad}}))
    with pytest.raises(ValueError):
        offers.load(manifest)


def test_shipped_mapping_valid():
    offers.load(offers.MANIFEST)
