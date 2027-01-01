---
name: family-member-from-photo
description: Add a family member from a portrait, or update the one on file, with their name, Nostr alias, photo, and place in the family. Use it for the principal, a spouse, a child, or any other relative.
---

# Family Member from a Photo

The steward says who is in the photo. Never work out who someone is from their face, and never guess a name, an age, or a relation from it. If you have only a photo, ask for the name.

## Find them first

1. Call `foliosteward_list_family_offices` and keep the `office_id`.
2. Call `foliosteward_list_people` with `office_id`, and read every page. Look for the same npub, then the same alias, then the same name. Ask when a name is close but not the same. A name taken from a deed or a county record may be in capitals with the surname first.
   - A row with a `ref` is on file. The last part of the `ref` is their `entry_id`. Open it with `foliosteward_get_by_ref` to see what it holds.
   - A row with an npub and no `ref` is a seat in the office with no entry yet. The principal often looks like this. Save them as new, with that npub, and the two become one person.

## Save who they are

3. Call `foliosteward_save_person` with `office_id` and:
   - `entry_id` when they are on file. What you leave out stays as it is, so pass only what changes.
   - `name` as the steward gave it
   - `category` "family" for someone new. Leave it out for someone who already shows under Family, such as an "owner" from a parcel record.
   - `role` only when the steward says it, such as "Daughter". Leave it out for the principal, because the office already knows who that is.
   - `nip05` with their alias, such as `ada@ash.example`, and the same alias as `contact_npub`. FolioSteward looks the npub up from the alias. If you were also given an npub, compare it with the one that comes back, and tell the steward when they differ.
   - no `contact_npub` for someone without a Nostr key, such as a young child. They are still listed under Family, and cannot sign in.
4. If the alias cannot be looked up, save the rest with `nip05` and no `contact_npub`, and tell the steward. If the save is refused because someone holds that npub, update the entry it names.
5. Keep the `id` in the answer's `entry`.

## Add the photo

6. Use the photo as it was given. Do not crop, retouch, or generate one.
7. Call `foliosteward_save_document` with `office_id`, `filename`, `title` such as "Ada Ash photo", `category` "photo", `folder_path` such as "/People/Ada Ash", `mime_type`, `size_bytes`, `sha256`, and `subject_ref` `folio://office/<office_id>/person/<entry_id>`. It must be an image.
8. Call `foliosteward_request_vault_ticket` with `office_id`, the new `doc_id`, and `method` PUT. Send the file's bytes to the returned `url` with an HTTP PUT. A ticket lasts five minutes.
9. After the upload succeeds, call `foliosteward_save_person` with only `office_id`, `entry_id`, and the `doc_id` as `display_photo_document_id`. An older photo stays in the Vault. Ask before you delete it.

## What this does not do

10. An entry opens nothing. Being the principal comes from the office itself, never from `role` or `category`. If the steward calls someone the principal and the office names a different npub, say so and stop there.
11. A Family seat lets someone in, as far as the office's rules allow. Ask the steward before you give one with `foliosteward_set_person_team`: `office_id`, `member_npub`, and `team` "family". The principal needs none.

## Check

12. Call `foliosteward_list_people` with `team` "family". They should appear once, with the name, alias, and photo. Tell the steward what you saved and whether they can sign in.

Keep a person's photo, npub, and alias out of outside searches. If a fact has no field, tell the steward and call `foliosteward_report_issue`. Do not put it in `notes`.
