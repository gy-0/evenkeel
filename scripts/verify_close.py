"""Read-only release smoke. No credentials, bank linking, payment or telemetry. Example:
python3 scripts/verify_close.py https://plainsight.gaoyuan.work
"""
import argparse
import csv
from datetime import datetime, timedelta
from io import BytesIO, StringIO
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo
from zipfile import ZipFile


def verify(origin):
    today = datetime.now(ZoneInfo('America/Los_Angeles')).date()
    period = (today.replace(day=1) - timedelta(days=1)).strftime('%Y-%m')
    origin = origin.rstrip('/')

    def get(path, body=None):
        req = Request(origin + path, data=None if body is None else json.dumps(body).encode(),
                      headers={'Content-Type': 'application/json', 'X-Client-Date': today.isoformat(), 'DNT':'1'})
        return urlopen(req, timeout=45)

    for route in ['/api/me/month-close', '/api/me/month-close/export']:
        try:
            with get(route + '?month=' + period):
                raise RuntimeError('Member route served an anonymous request')
        except HTTPError as e:
            if e.code != 401: raise

    for persona, currency in [('maya', 'USD'), ('priya', 'CAD')]:
        body = {'persona_id': persona, 'month': period}
        with get('/api/month-close', body) as r: view = json.load(r)
        assert view['source'] == 'demo' and view['month'] == period and view['as_of'] == today.isoformat()
        assert view['period_state'] == 'past'
        assert view['rows'] and currency in {g['currency'] for g in view['currencies']}
        with get('/api/month-close/export', body) as r:
            assert r.headers.get_content_type() == 'application/zip' and 'no-store' in r.headers['Cache-Control']
            with ZipFile(BytesIO(r.read())) as z:
                assert z.testzip() is None and {'summary.html','README.txt','account-activity.csv','statement-summary.csv','ledger.csv'} <= set(z.namelist())
                rows = list(csv.DictReader(StringIO(z.read('ledger.csv').decode('utf-8-sig'))))
                assert len(rows) == len(view['rows']) and all(r['source'] == 'synthetic demo sample' for r in rows)
                for g in view['currencies']:
                    posted = [int(r['amount_cents']) for r in rows if r['currency'] == g['currency'] and r['bucket'] not in ('pending','excluded')]
                    assert sum(n for n in posted if n > 0) == g['posted_in_cents']
                    assert -sum(n for n in posted if n < 0) == g['posted_out_cents']
        print(f'{persona}: {period}, synthetic {currency} close matched the exported ledger')
    current = {'persona_id': 'maya', 'month': today.strftime('%Y-%m')}
    with get('/api/month-close', current) as r:
        assert json.load(r)['period_state'] == 'month_to_date'
    with get('/api/month-close/export', current) as r, ZipFile(BytesIO(r.read())) as z:
        assert b'Month to date.' in z.read('summary.html')
        assert all(row['period_state'] == 'month_to_date' for row in csv.DictReader(StringIO(z.read('ledger.csv').decode('utf-8-sig'))))
    print('Current month marked unfinished in the screen data and archive.')
    print('Private routes rejected anonymous access. No real bank or purchase was used.')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('origin')
    verify(p.parse_args().origin)
