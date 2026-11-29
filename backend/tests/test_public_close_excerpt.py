"""Keep the public pricing illustration on the same math as the monthly ZIP."""
import json
from datetime import date
from pathlib import Path

from plainsight import clock


def test_july_excerpt_is_the_public_maya_worksheet(client, monkeypatch):
    root = Path(__file__).resolve().parents[2]
    sample = json.loads((root / 'frontend/src/components/month-close-excerpt.json').read_text())
    monkeypatch.setattr(clock, 'today', lambda: date.fromisoformat(sample['as_of']))
    book = client.post('/api/month-close', json={k: sample[k] for k in ('persona_id', 'month')}).json()
    assert book['source'] == 'demo'
    sheet, = book['currencies']
    assert sheet['currency'] == sample['currency'] == 'USD'
    rows = book['rows']
    payment, refund = sample['rows']
    assert (payment['bucket'], refund['bucket']) == ('card_payment_in', 'other_in')
    assert 'PAYMENT' in payment['description'] and 'REFUND' in refund['description']
    for item in (payment, refund):
        assert any(all(r[k] == v for k, v in item.items()) for r in rows)
    for bucket in ('income', 'spend'):
        key = bucket + '_cents'
        assert sample[key] == sheet[key] == sum(abs(r['amount_cents']) for r in rows if r['bucket'] == bucket)
    assert sheet['posted_in_cents'] == sample['income_cents'] + payment['amount_cents'] + refund['amount_cents']
