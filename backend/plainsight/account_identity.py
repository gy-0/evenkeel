"""Select one feed per proven account identity, within a SINGLE member's cached items.

Plaid account_id is an opaque account identifier. Across different Items it can
change: a bank-supplied persistent_account_id, where available, is stronger
than a display label. Scope that secondary identity to the Plaid institution.
Never use balances, owner names, transaction amounts or last-four as proof.
"""
from dataclasses import dataclass, field


@dataclass
class Selection:
    excluded: set[str] = field(default_factory=set)
    duplicate: bool = False
    possible_overlap: bool = False


def stored_selections(items):
    """Return decisions parallel to input. Prefer healthy over syncing/stale feeds,
    then the first item in stable creation order. Does not mutate or persist items."""
    results = [Selection() for _ in items]
    observations = []
    for i, item in enumerate(items):
        inst = item['institution']
        for a in (item.get('accounts') or {}).get('accounts') or []:
            if a.get('account_id'):
                observations.append((i, inst.get('plaid_id'), inst.get('name'), a))

    # Union exact ids before choosing owners so a later record carrying BOTH
    # forms of identity can connect earlier records regardless of input order.
    parent = list(range(len(observations)))
    def root(n):
        while parent[n] != n:
            parent[n] = parent[parent[n]]
            n = parent[n]
        return n
    seen = {}
    for n, (_, bank, _, a) in enumerate(observations):
        keys = [('account', a['account_id'])]
        if bank and a.get('persistent_account_id'):
            keys.append(('persistent', bank, a['persistent_account_id']))
        for key in keys:
            parent[root(n)] = root(seen.setdefault(key, n))

    priority = {'ok': 0, 'syncing': 1, 'error': 2}
    owners = {}
    for n, (i, _, _, _) in enumerate(observations):
        score = (priority.get(items[i].get('status'), 1), i)
        key = root(n)
        owners[key] = min(score, owners.get(key, score))

    kept = []
    for n, (i, bank, name, a) in enumerate(observations):
        if owners[root(n)][1] != i:
            results[i].excluded.add(a['account_id'])
            continue
        for j, other_bank, other_name, b in kept:
            if i == j or (bank != other_bank if bank and other_bank else name != other_name):
                continue
            if bank and bank == other_bank and a.get('persistent_account_id') and b.get('persistent_account_id'):
                continue  # distinct persistent identities at this bank
            if a.get('mask') and b.get('mask') and a['mask'] != b['mask']:
                continue
            if a.get('type') and b.get('type') and a['type'] != b['type']:
                continue
            # Same mask/type, or insufficient metadata to distinguish accounts:
            # keep both and disclose. Changing a nickname must not remove the warning.
            results[i].possible_overlap = results[j].possible_overlap = True
        kept.append((i, bank, name, a))
    for item, result in zip(items, results):
        accounts = (item.get('accounts') or {}).get('accounts') or []
        result.duplicate = bool(accounts) and all(a.get('account_id') in result.excluded for a in accounts)
    return results
