"""Settings for the FolioSteward service.

With nsec-only bootstrap, Settings contains only the operator's Nostr
identity and tuning parameters with sensible defaults.  All secrets
(BTCPay, etc.) are delivered via Secure Courier credential templates.
"""

from __future__ import annotations

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Environment-driven configuration.

    Only one env var is required to boot: TOLLBOOTH_NOSTR_OPERATOR_NSEC.
    Everything else has sensible defaults or is delivered via Secure Courier.
    """

    tollbooth_nostr_operator_nsec: str | None = None
    seed_balance_sats: int = 25
    credit_ttl_seconds: int = 604800
    constraints_enabled: bool = False
    constraints_config: str | None = None
    tollbooth_nostr_relays: str | None = None
    vault_signing_secret: str | None = None
    vault_public_url: str = "https://foliosteward.tollbooth-dpyc.com"

    model_config = {"env_prefix": "", "env_file": ".env"}


_settings: Settings | None = None


def get_settings() -> Settings:
    """Return the cached Settings singleton."""
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings
