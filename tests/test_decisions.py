"""A decision from first draft to signed answer, and the ways it refuses to change."""

from __future__ import annotations

import pytest
from pynostr.key import PrivateKey

from foliosteward_mcp import domain
from foliosteward_mcp.courier import _plain_choice
from foliosteward_mcp.errors import FolioError, NotFound
from tests.helpers import signed_decision_answer, signed_decision_reply

CHOICES = ["Approve", "Decline", "Defer"]


async def _office(store, npub: str) -> str:
    saved = await domain.save_office(store, npub, name="Hill House", short="Hill", principal="Sample", place="Vermont")
    return saved["office"]["id"]


async def _draft(store, npub: str, **fields):
    office = fields.pop("office_id", None) or await _office(store, npub)
    args = {"title": "Roof", "question": "Mend the roof?", "decider_npub": npub, **fields}
    return (await domain.save_decision(store, npub, office_id=office, **args))["decision"]


async def test_a_new_decision_is_a_draft_with_no_dates(store, steward):
    _, npub = steward
    row = await _draft(store, npub)
    # Postgres refuses "" in a timestamp column.
    assert row["requested_at"] is None and row["responded_at"] is None
    assert row["status"] == "pending" and row["options"] == CHOICES


async def test_an_update_keeps_what_it_leaves_out(store, steward):
    _, npub = steward
    row = await _draft(store, npub, matter="Repairs", due="2027-02-01", urgency="high", options="Oak bid, Elm bid")
    other = PrivateKey().public_key.bech32()
    saved = (await domain.save_decision(
        store, npub, office_id=row["office_id"], decision_id=row["id"], title="Roof repair", due="", requested_by=other,
    ))["decision"]
    assert saved["title"] == "Roof repair" and saved["due"] == ""
    assert {k: saved[k] for k in ("question", "matter", "urgency", "options", "requested_by", "decider_npub")} == {
        "question": "Mend the roof?", "matter": "Repairs", "urgency": "high", "options": ["Oak bid", "Elm bid"],
        "requested_by": npub, "decider_npub": npub,
    }


async def test_the_decider_can_be_named_by_their_record(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    asked = PrivateKey().public_key.bech32()
    person = (await domain.save_rolodex(store, npub, office_id=office, category="family", name="Pat", contact_npub=asked))["entry"]
    silent = (await domain.save_rolodex(store, npub, office_id=office, category="family", name="Robin"))["entry"]
    row = await _draft(store, npub, office_id=office, decider_npub="", decider_id=person["id"])
    assert (row["decider_id"], row["decider_npub"]) == (person["id"], asked)
    with pytest.raises(FolioError, match="Robin has no npub yet"):
        await _draft(store, npub, office_id=office, decider_npub="", decider_id=silent["id"])
    with pytest.raises(FolioError, match="does not name a person"):
        await _draft(store, npub, office_id=office, decider_npub="", decider_id="rol-none")
    with pytest.raises(FolioError, match="say who decides"):
        await _draft(store, npub, office_id=office, decider_npub="")


async def test_the_question_stays_once_it_was_asked(store, courier, steward):
    _, npub = steward
    row = await _draft(store, npub)
    asked = (await domain.request_decision(store, courier, npub, row["id"]))["decision"]
    assert asked["requested_at"]
    for change in ({"title": "New"}, {"question": "New?"}, {"options": "A, B"}, {"decider_npub": PrivateKey().public_key.bech32()}):
        with pytest.raises(FolioError, match="already asked"):
            await domain.save_decision(store, npub, office_id=row["office_id"], decision_id=row["id"], **change)
    saved = (await domain.save_decision(store, npub, office_id=row["office_id"], decision_id=row["id"], due="2027-03-01"))["decision"]
    assert saved["due"] == "2027-03-01" and saved["requested_at"] == asked["requested_at"]
    again = (await domain.request_decision(store, courier, npub, row["id"]))["decision"]
    assert again["requested_at"] == asked["requested_at"] and len(courier.sent) == 2


async def test_a_failed_send_leaves_a_draft(store, courier, steward):
    _, npub = steward
    row = await _draft(store, npub)
    courier.fail_dispatch = True
    with pytest.raises(FolioError):
        await domain.request_decision(store, courier, npub, row["id"])
    assert (await store.get_row("decisions", npub, row["id"]))["requested_at"] is None


async def test_the_decider_answers_in_the_page_with_a_signed_event(store, courier, steward):
    key, npub = steward
    row = await _draft(store, npub, options="Oak bid, Elm bid")
    event = signed_decision_answer(key, row, "elm bid", "Cheaper.")
    done = await domain.collect_decision(store, courier, npub, row["id"], event)
    assert done["status"] == "answered"
    assert (done["decision"]["response_choice"], done["decision"]["response_note"]) == ("Elm bid", "Cheaper.")
    assert done["decision"]["signed_event_id"] == event["id"]
    with pytest.raises(FolioError, match="closed"):
        await domain.collect_decision(store, courier, npub, row["id"], event)
    with pytest.raises(FolioError, match="closed"):
        await domain.save_decision(store, npub, office_id=row["office_id"], decision_id=row["id"], title="New")


async def test_a_signed_answer_must_be_the_deciders_to_this_question(store, courier, steward):
    key, npub = steward
    row = await _draft(store, npub)
    good = signed_decision_answer(key, row, "Approve")
    bad = {
        "not signed by the asked": signed_decision_answer(PrivateKey(), row, "Approve"),
        "another question": signed_decision_answer(key, row, "Approve", question="Sell the house?"),
        "for another": signed_decision_answer(key, row, "Approve", request_id="dec-other"),
        "does not verify": {**good, "content": good["content"].replace("Approve", "Decline")},
        "not a signed decision": {**good, "kind": 24243},
        "must be one of: Approve, Decline, Defer": signed_decision_answer(key, row, "Maybe"),
    }
    for reason, event in bad.items():
        with pytest.raises(FolioError, match=reason):
            await domain.collect_decision(store, courier, npub, row["id"], event)
    assert (await store.get_row("decisions", npub, row["id"]))["status"] == "pending"


async def test_an_option_of_the_offices_own_is_an_answer_by_courier_too(store, courier, steward):
    key, npub = steward
    row = await _draft(store, npub, options="Oak bid, Elm bid")
    courier.put_reply(npub, row["id"], signed_decision_reply(key, row["id"], "Oak bid"))
    assert (await domain.collect_decision(store, courier, npub, row["id"]))["status"] == "answered"


def test_a_typed_reply_needs_the_code_and_an_option():
    assert _plain_choice("Approve dec-1", "dec-1", CHOICES) == {"request_id": "dec-1", "choice": "Approve", "note": ""}
    assert _plain_choice("Code: dec-1\napproved.\nBefore spring.", "dec-1", CHOICES)["choice"] == "approved"
    assert _plain_choice("Approve", "dec-1", CHOICES) is None
    assert _plain_choice("What is dec-1?", "dec-1", CHOICES) is None


async def test_delete_removes_an_answered_decision(store, courier, steward):
    key, npub = steward
    row = await _draft(store, npub)
    await domain.collect_decision(store, courier, npub, row["id"], signed_decision_answer(key, row, "Approve"))
    assert await domain.delete_decision(store, npub, row["id"]) == {"success": True, "decision_id": row["id"]}
    with pytest.raises(NotFound):
        await domain.delete_decision(store, npub, row["id"])
