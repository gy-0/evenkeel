/**
 * The product's name and public contact, in one place. A rename is this file, backend/plainsight/brand.py (tests keep
 * the two equal), index.html, the web manifest, llms.txt and og.png. The build rejects the name written anywhere else.
 * Two things keep the old name on purpose: DEFAULT_MEMBER_NAME below and the token-sealing salt (see AGENTS.md).
 */
export const BRAND = "Plainsight";
export const SUPPORT_EMAIL = "support@gaoyuan.work";
export const SITE = "https://plainsight.gaoyuan.work";

/**
 * The name the server stores for a member who gives none (backend auth.DEFAULT_NAME). It is saved on accounts, so it
 * stays as written through a rename: screens treat it as "no name given".
 */
export const DEFAULT_MEMBER_NAME = "Plainsight member";
