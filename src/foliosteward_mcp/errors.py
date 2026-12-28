"""Domain errors. Raised so a paid tool refunds a call that did nothing."""

from __future__ import annotations


class FolioError(ValueError):
    """The request cannot be honoured as asked."""


class NotFound(FolioError):
    """No row of this steward answers to that identifier."""


class GuardrailError(FolioError):
    """The request asked for a secret this service never returns."""
