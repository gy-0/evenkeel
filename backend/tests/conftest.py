"""Fixtures several test files share."""
from datetime import date

import pytest

from plainsight import households, overview


@pytest.fixture(scope="module")
def maya():
    """Maya's overview as of 2026-11-22, the date most Ask tests are written against."""
    h = households.build("maya", date(2026, 11, 22))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
