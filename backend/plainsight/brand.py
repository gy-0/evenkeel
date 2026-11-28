"""The product's name and site, the same as frontend/src/brand.ts (test_architecture keeps the two equal).

A rename is this file, brand.ts and the static assets brand.ts lists. Two things keep the old name on purpose:
`auth.DEFAULT_NAME`, which is saved on accounts, and the token-sealing salt in vault.py (see AGENTS.md).
"""
BRAND = "Plainsight"
SITE = "https://plainsight.gaoyuan.work"
