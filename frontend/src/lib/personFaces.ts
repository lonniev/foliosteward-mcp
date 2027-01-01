import { useEffect, useState } from "react";
import { avatarFor, defaultAvatar, hydrateAvatarFromNostr, isAvatarUrl } from "@tollbooth-dpyc/web";
import { folioRecordRef, type LivePerson } from "./mcp.ts";
import { loadVaultPhoto } from "./propertyPhoto.ts";

const asked = new Map<string, Promise<void>>();

/** Ask Nostr for an npub's own picture, once a visit. */
function readNostrPicture(npub: string): Promise<void> {
  const held = asked.get(npub) ?? hydrateAvatarFromNostr(npub).catch(() => undefined);
  asked.set(npub, held);
  return held;
}

/** The person's own photo, else their npub's picture, else nothing. */
async function pictureOf(person: LivePerson): Promise<string> {
  const ref = person.rolodex_id ? folioRecordRef(person.office_id, "person", person.rolodex_id) : "";
  const photo = await loadVaultPhoto(person.office_id, person.display_photo_document_id || "", ref);
  if (photo || !person.npub) return photo;
  await readNostrPicture(person.npub);
  const avatar = avatarFor(person.npub);
  return isAvatarUrl(avatar) ? avatar : "";
}

/** The avatar an npub wears everywhere else in the app when it has no picture. */
export function glyphOf(npub: string): string {
  const avatar = avatarFor(npub);
  return isAvatarUrl(avatar) ? defaultAvatar(npub) : avatar;
}

/** A picture for each person who has one, filled in as they arrive. */
export function usePersonPictures(people: LivePerson[]): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    for (const person of people) {
      void pictureOf(person).then((src) => {
        if (!cancelled) setPictures((now) => (now[person.id] === src ? now : { ...now, [person.id]: src }));
      });
    }
    return () => { cancelled = true; };
  }, [people]);
  return pictures;
}
