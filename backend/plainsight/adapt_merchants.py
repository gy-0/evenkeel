"""Draft merchant management links in bulk with the cheap model, keep only the ones that check out.

    cd backend && DEEPSEEK_API_KEY=... .venv/bin/python -m plainsight.adapt_merchants [--domains file.txt] [--limit 60]

Without --domains it drafts every merchant the logo table knows that the hand-written directory does not cover. Only
merchant domains go to the model, never anyone's transactions. Each draft must pass `merchants.entry_problem` (fixed
label, https on the merchant's own site) and the link must answer: a 2xx/3xx, or the 401/403/405/429 a sign-in wall or
bot guard gives. Phone numbers and tips are never taken from the model: a wrong number is worse than none.
Passing rows are merged into merchants_extra.json; rejected ones are printed with the reason.
"""
from __future__ import annotations

import argparse
import json
import httpx

from . import ai, clock, logos, merchants

BATCH = 20
OK_STATUS = {401, 403, 405, 429}
SYSTEM = (
    "You return JSON only. For each merchant domain, give the official https page on that same domain where a signed-in "
    "customer manages or cancels their subscription, membership, plan, policy or orders. Use the merchant's common "
    "display name. label must be exactly one of: " + ", ".join(merchants.LABELS) + ". If you are not confident the page "
    'exists, set manage_url to null. Shape: {"merchants": {"<domain>": {"name": str, "manage_url": str|null, "label": str}}}'
)


def candidates() -> list[str]:
    known = {d for _, d in logos.MERCHANTS}
    return sorted(known - set(merchants.DIRECTORY) - set(merchants.EXTRA))


def link_answers(url: str, client: httpx.Client) -> tuple[bool, str]:
    try:
        r = client.get(url)
    except httpx.HTTPError as exc:
        return False, type(exc).__name__
    final = (r.url.host or "").lower()
    if r.status_code < 400 or r.status_code in OK_STATUS:
        return True, f"{r.status_code} via {final}"
    return False, f"HTTP {r.status_code}"


def draft(domains: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for i in range(0, len(domains), BATCH):
        part = domains[i:i + BATCH]
        got = ai.chat_json(SYSTEM, json.dumps({"domains": part}), max_tokens=2400, timeout=90) or {}
        rows = got.get("merchants") if isinstance(got.get("merchants"), dict) else {}
        out.update({d: rows[d] for d in part if isinstance(rows.get(d), dict)})
    return out


def run(domains: list[str], client: httpx.Client, today: str) -> tuple[dict[str, dict], dict[str, str]]:
    kept: dict[str, dict] = {}
    rejected: dict[str, str] = {}
    for domain, row in draft(domains).items():
        if not row.get("manage_url"):
            rejected[domain] = "model not confident"
            continue
        problem = merchants.entry_problem(domain, row)
        if problem:
            rejected[domain] = problem
            continue
        ok, why = link_answers(row["manage_url"], client)
        if not ok:
            rejected[domain] = why
            continue
        kept[domain] = {"name": row["name"], "manage_url": row["manage_url"], "label": row["label"],
                        "checked": today, "check": why, "source": ai.model()}
    return kept, rejected


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--domains", help="file with one merchant domain per line")
    ap.add_argument("--limit", type=int, default=60)
    args = ap.parse_args()
    if not ai.enabled():
        raise SystemExit("Set DEEPSEEK_API_KEY (or PLAINSIGHT_LLM_API_KEY) first.")
    domains = ([ln.strip().lower() for ln in open(args.domains) if ln.strip()] if args.domains else candidates())[:args.limit]
    headers = {"User-Agent": "Mozilla/5.0 (compatible; link-check/1.0)"}
    with httpx.Client(follow_redirects=True, timeout=12, headers=headers) as client:
        kept, rejected = run(domains, client, clock.server_today().isoformat())
    current = json.loads(merchants.EXTRA_PATH.read_text() or "{}")
    current.update(kept)
    merchants.EXTRA_PATH.write_text(json.dumps(dict(sorted(current.items())), indent=1, ensure_ascii=False) + "\n")
    print(f"kept {len(kept)}, rejected {len(rejected)} of {len(domains)}")
    for d, why in sorted(rejected.items()):
        print(f"  - {d}: {why}")


if __name__ == "__main__":
    main()
