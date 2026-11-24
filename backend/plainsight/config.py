"""Environment settings. PLAINSIGHT_* names win; the app's former EVENKEEL_* names still work."""
from __future__ import annotations

import os


def env(name: str, default: str | None = None) -> str | None:
    return os.environ.get(f"PLAINSIGHT_{name}") or os.environ.get(f"EVENKEEL_{name}") or default
