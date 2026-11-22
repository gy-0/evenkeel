"""Vercel entrypoint: the FastAPI app lives in backend/plainsight."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "backend"))

from plainsight.app import app  # noqa: E402,F401
