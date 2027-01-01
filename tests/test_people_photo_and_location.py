"""A person's photo, and the last position they chose to share."""

from __future__ import annotations

import pytest

from foliosteward_mcp import people, vault
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import _PROPERTY_COLUMNS
from tests.test_property_display_photo import _call, _join, _office, _person, groups, operator_key  # noqa: F401


async def _row(caller: str, office_id: str, npub: str) -> dict:
    page = await _call("list_people", npub=caller, office_id=office_id)
    return next(row for row in page["rows"] if row.get("npub") == npub)


def test_an_existing_directory_gains_the_photo_column():
    assert any("foliosteward_rolodex" in stmt and "display_photo_document_id" in stmt for stmt in _PROPERTY_COLUMNS)


async def test_a_person_keeps_their_photo_until_it_is_cleared(store, groups):  # noqa: F811
    _, owner = _person()
    _, ada = _person()
    office_id = await _office(store, owner)
    entry = (await _call("save_person", npub=owner, office_id=office_id, name="Ada", contact_npub=ada))["entry"]
    ref = format_ref("person", office_id, entry["id"])

    async def file(subject: str, mime: str = "image/jpeg") -> str:
        saved = await vault.save_document(
            store, owner, office_id=office_id, title="Ada", filename="ada", category="photo",
            mime_type=mime, subject_ref=subject, caller=owner, roles=["principal"],
        )
        return saved["document"]["id"]

    photo = await file(ref)
    fields = {"npub": owner, "office_id": office_id, "name": "Ada", "contact_npub": ada, "entry_id": entry["id"]}
    await _call("save_person", **fields, display_photo_document_id=photo)
    await _call("save_person", **fields, role="Counsel")
    await _call("save_rolodex", npub=owner, office_id=office_id, category="lawyer", name="Ada", contact_npub=ada, entry_id=entry["id"])
    assert (await _row(owner, office_id, ada))["display_photo_document_id"] == photo

    other = (await _call("save_person", npub=owner, office_id=office_id, name="Bea"))["entry"]
    for wrong in (await file(ref, "application/pdf"), await file(format_ref("person", office_id, other["id"]))):
        with pytest.raises(FolioError, match="display photo"):
            await _call("save_person", **fields, display_photo_document_id=wrong)

    await _call("save_person", **fields, display_photo_document_id="")
    assert "display_photo_document_id" not in await _row(owner, office_id, ada)


async def test_people_lists_carry_what_a_card_shows(store, groups):  # noqa: F811
    _, owner = _person()
    _, ada = _person()
    office_id = await _office(store, owner)
    await _call(
        "save_person", npub=owner, office_id=office_id, name="Ada", contact_npub=ada,
        custom_fields='[{"key": "email", "value": "ada@example.test"}]',
    )
    row = await _row(owner, office_id, ada)
    assert row["email"] == "ada@example.test"
    assert row["ref"] == format_ref("person", office_id, row["rolodex_id"])

    # The owner holds a team seat and no directory entry, and is listed all the same.
    seated = await _row(owner, office_id, owner)
    assert "family" in seated["teams"]
    assert "ref" not in seated


async def test_only_the_caller_is_placed_and_only_the_last_place_is_kept(store, groups):  # noqa: F811
    _, owner = _person()
    _, hand = _person()
    _, counsel = _person()
    office_id = await _office(store, owner)
    await _join(owner, hand, office_id, "staff")
    await _join(owner, counsel, office_id, "advisor")
    for name, key in (("Hand", hand), ("Counsel", counsel)):
        await _call("save_person", npub=owner, office_id=office_id, name=name, contact_npub=key)

    await _call("share_my_location", npub=hand, office_id=office_id, lat=44.1, lon=-73.3)
    await _call("share_my_location", npub=hand, office_id=office_id, lat=44.2, lon=-73.2, accuracy_m=12.4)
    place = (await _row(owner, office_id, hand))["location"]
    assert (place["lat"], place["lon"], place["accuracy_m"]) == (44.2, -73.2, 12)
    assert place["located_at"]
    assert len(store.tables["person_locations"]) == 1
    assert "location" not in await _row(owner, office_id, counsel)

    # An advisor reads the directory, and not where the others are.
    assert "location" not in await _row(counsel, office_id, hand)
    everywhere = await _call("list_people", npub=counsel, office_id="all")
    assert all("location" not in row for row in everywhere["rows"])
    await _call("share_my_location", npub=counsel, office_id=office_id, lat=1, lon=2)
    assert (await _row(counsel, office_id, counsel))["location"]["lat"] == 1

    await _call("share_my_location", npub=hand, office_id=office_id, share=False)
    assert "location" not in await _row(owner, office_id, hand)


async def test_a_stranger_or_an_impossible_place_is_refused(store, groups):  # noqa: F811
    _, owner = _person()
    _, stranger = _person()
    office_id = await _office(store, owner)
    with pytest.raises(FolioError):
        await _call("share_my_location", npub=stranger, office_id=office_id, lat=1, lon=2)
    for lat, lon in ((91, 0), (0, 181), (float("nan"), 0), (None, None)):
        with pytest.raises(FolioError, match="lat must be"):
            await people.share_location(store, owner, office_id, owner, lat=lat, lon=lon)


async def test_an_update_keeps_what_it_leaves_out_and_a_blank_clears_it(store, groups):  # noqa: F811
    _, owner = _person()
    _, ada = _person()
    office_id = await _office(store, owner)
    made = (await _call(
        "save_person", npub=owner, office_id=office_id, name="Ada Ash", category="family", role="Daughter",
        contact_npub=ada, nip05="ada@ash.example", notes="Rides", custom_fields='{"email": "ada@ash.example"}',
    ))["entry"]
    photo = (await vault.save_document(
        store, owner, office_id=office_id, title="Ada", filename="ada.png", category="photo", mime_type="image/png",
        subject_ref=format_ref("person", office_id, made["id"]), caller=owner, roles=["principal"],
    ))["document"]["id"]

    saved = await _call("save_person", npub=owner, office_id=office_id, entry_id=made["id"], display_photo_document_id=photo)
    assert saved["sign_in"] is True
    same = ("name", "category", "role", "npub", "nip05", "notes", "custom_fields")
    assert {key: saved["entry"][key] for key in same} == {key: made[key] for key in same}
    assert saved["entry"]["display_photo_document_id"] == photo

    kept = (await _call(
        "save_rolodex", npub=owner, office_id=office_id, entry_id=made["id"], category="family", name="Ada Ash", contact_npub=ada,
    ))["entry"]
    assert (kept["role"], kept["nip05"], kept["notes"]) == ("Daughter", "ada@ash.example", "Rides")

    bare = await _call("save_person", npub=owner, office_id=office_id, entry_id=made["id"], contact_npub="", role="", custom_fields="")
    assert (bare["entry"]["npub"], bare["entry"]["role"], bare["entry"]["custom_fields"], bare["sign_in"]) == ("", "", [], False)
    assert bare["entry"]["nip05"] == "ada@ash.example"


async def test_a_new_person_needs_a_name_and_is_a_vendor_unless_said(store, groups):  # noqa: F811
    _, owner = _person()
    office_id = await _office(store, owner)
    with pytest.raises(FolioError, match="name"):
        await _call("save_person", npub=owner, office_id=office_id, category="family")
    assert (await _call("save_person", npub=owner, office_id=office_id, name="Bea"))["entry"]["category"] == "vendor"


async def test_an_alias_names_the_npub_and_one_npub_is_one_person(store, groups, monkeypatch):  # noqa: F811
    _, owner = _person()
    _, ada = _person()
    office_id = await _office(store, owner)
    monkeypatch.setattr("tollbooth.nip05.resolve_nip05", lambda alias: {"ada@ash.example": ada}[alias])
    who = {"npub": owner, "office_id": office_id, "category": "family", "contact_npub": "ada@ash.example", "nip05": "ada@ash.example"}
    made = (await _call("save_person", name="Ada Ash", **who))["entry"]
    assert (made["npub"], made["nip05"]) == (ada, "ada@ash.example")

    with pytest.raises(FolioError, match=made["id"]):
        await _call("save_person", name="Ada A.", **who)
    assert (await _call("save_person", name="Ada A.", entry_id=made["id"], **who))["entry"]["id"] == made["id"]
