"""Shared fixtures for foliosteward-mcp."""

from __future__ import annotations

import pytest
from pynostr.key import PrivateKey

from foliosteward_mcp.courier import MemoryCourier, configure_courier, reset_courier
from foliosteward_mcp.fielddata import MemoryFieldData
from foliosteward_mcp.geocode import configure_get_json
from foliosteward_mcp.goodearth import MemoryGoodEarth
from foliosteward_mcp.homedata import MemoryHomeData, reset_status_cache
from foliosteward_mcp.purser import MemoryPurser
from foliosteward_mcp.server import (
    configure_fielddata,
    configure_goodearth,
    configure_homedata,
    configure_purser,
    configure_taskbooth,
)
from foliosteward_mcp.services import configure_agent_lookup, resolve_npub
from foliosteward_mcp.store import MemoryStore, configure_store, reset_store
from foliosteward_mcp.taskbooth import MemoryTaskBooth, reset_team_cache


@pytest.fixture(autouse=True)
def _stub_agent_lookup():
    async def lookup(identity: str) -> dict:
        text = (identity or "").strip()
        npub = await resolve_npub(text, field="homedata_agent") if text else ""
        return {
            "npub": npub, "alias": "" if text.lower().startswith("npub1") else text.lower(),
            "registry_npub": npub, "mismatch": False, "relays": [], "error": "",
        }

    configure_agent_lookup(lookup)
    yield
    configure_agent_lookup(None)


@pytest.fixture
def steward() -> tuple[PrivateKey, str]:
    key = PrivateKey()
    return key, key.public_key.bech32()


@pytest.fixture
def store() -> MemoryStore:
    reset_store()
    memory = MemoryStore()
    configure_store(memory)
    yield memory
    reset_store()


@pytest.fixture
def courier() -> MemoryCourier:
    reset_courier()
    memory = MemoryCourier()
    configure_courier(memory)
    yield memory
    reset_courier()


@pytest.fixture
def fielddata() -> MemoryFieldData:
    memory = MemoryFieldData()
    configure_fielddata(memory)
    yield memory
    configure_fielddata(None)


@pytest.fixture
def goodearth() -> MemoryGoodEarth:
    memory = MemoryGoodEarth()
    configure_goodearth(memory)
    yield memory
    configure_goodearth(None)


@pytest.fixture
def homedata() -> MemoryHomeData:
    reset_status_cache()
    memory = MemoryHomeData()
    configure_homedata(memory)
    yield memory
    configure_homedata(None)
    reset_status_cache()


@pytest.fixture
def purser() -> MemoryPurser:
    memory = MemoryPurser()
    configure_purser(memory)
    yield memory
    configure_purser(None)


@pytest.fixture
def taskbooth() -> MemoryTaskBooth:
    reset_team_cache()
    memory = MemoryTaskBooth()
    configure_taskbooth(memory)
    yield memory
    configure_taskbooth(None)
    reset_team_cache()


@pytest.fixture(autouse=True)
def _reset_parcel_http():
    configure_get_json(None)
    yield
    configure_get_json(None)
