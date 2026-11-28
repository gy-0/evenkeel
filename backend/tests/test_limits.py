"""The one hourly cap (ADR-017): Plaid Link sessions and model calls both use it."""
from plainsight import limits
from plainsight.limits import HourlyLimit


def test_per_key_and_total_caps(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(limits.time, "time", lambda: now[0])
    cap = HourlyLimit(per_key=2, total=3)
    assert cap.allow("a") and cap.allow("a")
    assert not cap.allow("a")                      # this client is full
    assert cap.allow("b")                          # another client still has room...
    assert not cap.allow("c")                      # ...until the instance-wide total is reached
    assert cap.count() == 3                        # refused uses are not counted


def test_uses_expire_after_an_hour(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(limits.time, "time", lambda: now[0])
    cap = HourlyLimit(per_key=1, total=10)
    assert cap.allow("a") and not cap.allow("a")
    now[0] += limits.HOUR_S
    assert cap.allow("a") and cap.count() == 1
