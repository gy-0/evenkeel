"""What Plainsight knows about a merchant beyond its name: its website, where to manage or cancel a subscription with
it, and its customer-service number when that is published and stable.

The table covers the subscriptions, utilities and insurers that show up most often. Links go to the page where a
signed-in customer manages or cancels their plan; nothing is automated and Plainsight never acts on the account.
Anything not in the table still gets its website (from the logo table) and a search for how to cancel.
"""
from __future__ import annotations

from urllib.parse import quote_plus

from . import logos

# domain -> (name, manage-or-cancel URL, label, phone or None, a one-line tip or None)
DIRECTORY: dict[str, tuple[str, str, str, str | None, str | None]] = {
    "netflix.com": ("Netflix", "https://www.netflix.com/cancelplan", "Cancel or change plan", "1-866-579-7172", "Cancelling keeps Netflix until the end of the billing period."),
    "spotify.com": ("Spotify", "https://www.spotify.com/account/subscription/", "Manage plan", None, "If you pay through Apple, cancel in your Apple subscriptions instead."),
    "youtube.com": ("YouTube Premium", "https://www.youtube.com/paid_memberships", "Manage memberships", None, None),
    "disneyplus.com": ("Disney+", "https://www.disneyplus.com/account/subscription", "Manage subscription", None, None),
    "hulu.com": ("Hulu", "https://secure.hulu.com/account", "Manage account", None, None),
    "max.com": ("Max", "https://auth.max.com/subscription", "Manage subscription", None, None),
    "crave.ca": ("Crave", "https://www.crave.ca/en/account", "Manage account", None, None),
    "apple.com": ("Apple", "https://apps.apple.com/account/subscriptions", "Manage Apple subscriptions", None, "Covers iCloud+, Apple Music, Apple TV+ and App Store subscriptions."),
    "google.com": ("Google", "https://one.google.com/settings", "Manage Google One", None, "Other Google subscriptions are at play.google.com/store/account/subscriptions."),
    "openai.com": ("ChatGPT", "https://chatgpt.com/#settings/Subscription", "Manage ChatGPT plan", None, None),
    "adobe.com": ("Adobe", "https://account.adobe.com/plans", "Manage Adobe plan", "1-800-833-6687", "Annual plans paid monthly can carry an early-cancellation fee."),
    "figma.com": ("Figma", "https://www.figma.com/settings", "Manage Figma plan", None, None),
    "notion.so": ("Notion", "https://www.notion.so/my-account", "Manage Notion plan", None, None),
    "github.com": ("GitHub", "https://github.com/settings/billing", "Manage billing", None, None),
    "dropbox.com": ("Dropbox", "https://www.dropbox.com/account/plan", "Manage plan", None, None),
    "microsoft.com": ("Microsoft", "https://account.microsoft.com/services", "Manage services", None, None),
    "amazon.com": ("Amazon", "https://www.amazon.com/mc", "Manage Prime and memberships", "1-888-280-4331", None),
    "audible.com": ("Audible", "https://www.audible.com/account/overview", "Manage membership", None, None),
    "planetfitness.com": ("Planet Fitness", "https://www.planetfitness.com/my-account", "Manage membership", None, "Some clubs still ask you to cancel in person or by letter; check your home club."),
    "goodlifefitness.com": ("GoodLife Fitness", "https://www.goodlifefitness.com/members", "Manage membership", None, None),
    "geico.com": ("GEICO", "https://www.geico.com/manage-your-policy/", "Manage policy", "1-800-207-7847", None),
    "progressive.com": ("Progressive", "https://www.progressive.com/manage-policy/", "Manage policy", "1-800-776-4737", None),
    "t-mobile.com": ("T-Mobile", "https://account.t-mobile.com/", "Manage account", "1-800-937-8997", None),
    "rogers.com": ("Rogers", "https://www.rogers.com/consumer/self-serve", "Manage account", None, None),
    "xfinity.com": ("Xfinity", "https://customer.xfinity.com/", "Manage account", None, None),
    "verizon.com": ("Verizon", "https://www.verizon.com/my-verizon/", "Manage account", None, None),
    "bell.ca": ("Bell", "https://www.bell.ca/mybell", "Manage account", None, None),
    "statefarm.com": ("State Farm", "https://www.statefarm.com/customer-care", "Customer care", None, None),
    "portlandgeneral.com": ("Portland General Electric", "https://portlandgeneral.com/auth/sign-in", "Sign in to PGE", "1-800-542-8818", None),
    "providencehealthplan.com": ("Providence Health Plan", "https://www.providencehealthplan.com/members", "Member portal", "1-800-878-4445", "The myProvidence portal handles premiums, benefits, claims and member services."),
    "duolingo.com": ("Duolingo", "https://www.duolingo.com/settings/super", "Manage Super", None, "If you subscribed through Apple or Google, manage it in that app store instead."),
    "linkedin.com": ("LinkedIn", "https://www.linkedin.com/psettings/premium", "Manage Premium", None, None),
    "onepeloton.com": ("Peloton", "https://www.onepeloton.com/membership", "Manage membership", None, None),
    "paramountplus.com": ("Paramount+", "https://www.paramountplus.com/account/", "Manage subscription", None, "If you subscribed through Apple, Google, Amazon or Roku, manage it there instead."),
    "peacocktv.com": ("Peacock", "https://www.peacocktv.com/account", "Manage subscription", None, "If you subscribed through Apple, Google, Amazon or Roku, manage it there instead."),
}


def info(name: str, logo: str | None = None, domain: str | None = None) -> dict:
    """Website, management link, phone and tip for one merchant name (as it appears on a transaction).

    The bank feed's own website for the merchant (`domain`, from Plaid) wins; then our table of names; then the
    domain behind a site-icon logo."""
    domain = (domain if domain and logos.valid_domain(domain) else None) or logos.merchant_domain(name) or logos.bank_domain(name)
    if not domain and logo and logo.startswith("/api/logo/"):
        cand = logo.rsplit("/", 1)[-1]
        if logos.valid_domain(cand):
            domain = cand
    out: dict = {"domain": domain, "website": f"https://{domain}" if domain else None, "manage_url": None, "manage_label": None,
                 "phone": None, "tip": None, "search_url": f"https://www.google.com/search?q={quote_plus(f'how to cancel {name.strip()[:60]} subscription')}"}
    hit = DIRECTORY.get(domain or "")
    if hit:
        display, url, label, phone, tip = hit
        out.update({"name": display, "manage_url": url, "manage_label": label, "phone": phone, "tip": tip})
    return out
