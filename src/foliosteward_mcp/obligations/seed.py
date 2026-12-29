"""Curated obligation seed. Federal rows and the CA, TX, FL, VA, and VT fixtures."""

from __future__ import annotations

from typing import Any

from foliosteward_mcp.obligations.records import AS_OF, SEED

__all__ = ["AS_OF", "seed_obligations"]


def seed_obligations() -> list[dict[str, Any]]:
    return [dict(row) for row in SEED]
