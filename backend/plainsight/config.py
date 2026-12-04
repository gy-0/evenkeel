"""Every setting Plainsight reads from the environment, in one list, and the only place that reads the environment.

`get(NAME)` returns the value or the default; a name not in SETTINGS raises, so a typo fails the first test that
touches it instead of silently reading nothing. Never log or return a value (AGENTS.md): this module only hands
values to the code that uses them.
"""
from __future__ import annotations

import os

SETTINGS: dict[str, str] = {
    # Plaid (bank data)
    "PLAID_CLIENT_ID": "Plaid client id; with PLAID_SECRET it turns on real bank linking",
    "PLAID_SECRET": "Plaid secret. Never change in production: saved connections are sealed with a key derived from it",
    "PLAID_ENV": "sandbox (default) or production",
    "PLAID_REDIRECT_URI": "OAuth redirect for banks that need it",
    "PLAID_WEBHOOK_URL": "where Plaid sends 'new transactions' webhooks",
    "PLAINSIGHT_SEAL_KEY": "key for sealing tokens; derived from PLAID_SECRET when unset. Never change in production",
    # Language model (Ask)
    "PLAINSIGHT_LLM_API_KEY": "key for an OpenAI-compatible chat API; turns on the agent behind Ask",
    "DEEPSEEK_API_KEY": "same as PLAINSIGHT_LLM_API_KEY, for the default provider",
    "PLAINSIGHT_LLM_BASE_URL": "chat API base URL (default: the DeepSeek API)",
    "PLAINSIGHT_LLM_MODEL": "chat model name",
    "PLAINSIGHT_ASK_PERSONA": "optional extra persona text for Ask's agent",
    # Accounts and storage
    "PLAINSIGHT_DATABASE_URL": "database URL (wins over the ones below)",
    "DATABASE_URL": "database URL (Vercel/Neon)",
    "POSTGRES_URL": "database URL (Vercel Postgres)",
    "PLAINSIGHT_ALLOW_SQLITE": "allow accounts on SQLite in a serverless deployment (tests, previews)",
    "VERCEL": "set by Vercel; without a real database, accounts stay off there",
    "PLAINSIGHT_PLUS_USERS": "comma-separated user ids treated as Plus (or * for everyone)",
    "PLAINSIGHT_OPERATOR_IDS": "comma-separated exact member IDs permitted to read the aggregate product funnel; default none",
    "GOOGLE_CLIENT_ID": "Google OAuth client id for Sign in with Google",
    "GOOGLE_CLIENT_SECRET": "Google OAuth client secret for Sign in with Google",
    "APPLE_CLIENT_ID": "Apple OAuth client id for Sign in with Apple",
    "APPLE_CLIENT_SECRET": "Apple OAuth client secret for Sign in with Apple",
    # Billing
    "PLAINSIGHT_OWNER_KEY": "bearer key for the owner-only referral ledger endpoints (/api/owner/*); unset means the surface does not exist",
    "DODO_PAYMENTS_API_KEY": "Dodo Payments key (Plus checkout)",
    "DODO_PAYMENTS_ENV": "live (default) or test",
    "DODO_PAYMENTS_WEBHOOK_KEY": "verifies Dodo webhooks",
    "DODO_PRODUCT_MONTHLY": "Dodo product id for monthly Plus",
    "DODO_PRODUCT_YEARLY": "Dodo product id for yearly Plus",
    # Jobs and push
    "CRON_SECRET": "protects /api/cron/daily (Vercel Cron sends it)",
    "PLAINSIGHT_VAPID_PRIVATE": "web push signing key",
    "PLAINSIGHT_VAPID_SUBJECT": "contact for web push (mailto: or https:)",
    # Serving and demo
    "PLAINSIGHT_STATIC": "directory of the built frontend (default: frontend/dist)",
    "PLAINSIGHT_API_DOCS": "turn on /api/docs",
    "PLAINSIGHT_DEMO_HISTORY_DAYS": "limit demo history (days), for testing thin data",
}


def get(name: str, default: str | None = None) -> str | None:
    if name not in SETTINGS:
        raise KeyError(f"unknown setting {name}: add it to config.SETTINGS with what it does")
    return os.environ.get(name) or default


def environ_items() -> list[tuple[str, str]]:
    """Every variable, for the one place that has to search by shape (the Neon integration names its database
    variable after a user-chosen prefix, see store.url)."""
    return sorted(os.environ.items())
