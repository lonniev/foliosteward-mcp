import { useMemo, useState } from "react";
import type { LivePerson, OfficeMember } from "../lib/mcp.ts";
import { truncateNpub } from "../lib/documentSign.ts";
import { roleLabel } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";

export interface AudiencePerson {
  npub: string;
  name: string;
  role: string;
}

export function audiencePeople(members: OfficeMember[], people: LivePerson[]): AudiencePerson[] {
  const names = new Map(people.filter((person) => person.npub).map((person) => [person.npub, person]));
  const found: AudiencePerson[] = [];
  const seen = new Set<string>();
  for (const member of members) {
    const npub = member.member_npub;
    if (!npub || seen.has(npub)) continue;
    seen.add(npub);
    const person = names.get(npub);
    found.push({
      npub,
      name: person?.name || roleLabel(member.role) || "Member",
      role: member.role || person?.role || "",
    });
  }
  for (const person of people) {
    if (!person.npub || seen.has(person.npub)) continue;
    seen.add(person.npub);
    found.push({ npub: person.npub, name: person.name, role: person.role });
  }
  return found;
}

export function VisibilityPicker({
  visibility,
  allowed,
  people,
  onVisibility,
  onAllowed,
}: {
  visibility: "office" | "selected";
  allowed: string[];
  people: AudiencePerson[];
  onVisibility: (next: "office" | "selected") => void;
  onAllowed: (next: string[]) => void;
}) {
  const [paste, setPaste] = useState("");
  const selected = useMemo(() => new Set(allowed), [allowed]);

  function toggle(npub: string) {
    if (selected.has(npub)) onAllowed(allowed.filter((item) => item !== npub));
    else onAllowed([...allowed, npub]);
  }

  function addPaste() {
    const npub = paste.trim();
    if (!npub.startsWith("npub1")) return;
    if (!selected.has(npub)) onAllowed([...allowed, npub]);
    setPaste("");
  }

  return (
    <div className="vault-visibility" aria-label="Who can open this file">
      <div className="kicker">Who can open this</div>
      <div className="nav-row wrap-row" role="group" aria-label="Visibility">
        <button
          type="button"
          className={visibility === "office" ? "chip chip-on" : "chip"}
          onClick={() => onVisibility("office")}
        >
          Whole office
        </button>
        <button
          type="button"
          className={visibility === "selected" ? "chip chip-on" : "chip"}
          onClick={() => onVisibility("selected")}
        >
          Selected people
        </button>
      </div>
      {visibility === "selected" ? (
        <div className="vault-audience">
          {people.map((person) => (
            <label key={person.npub} className="vault-person">
              <input
                type="checkbox"
                checked={selected.has(person.npub)}
                onChange={() => toggle(person.npub)}
              />
              <span>
                <strong>{person.name}</strong>
                <span className="muted">
                  {person.role ? ` · ${roleLabel(person.role)}` : ""} · {truncateNpub(person.npub)}
                </span>
              </span>
            </label>
          ))}
          <div className="nav-row wrap-row">
            <input
              className="field"
              value={paste}
              onChange={(event) => setPaste(event.target.value)}
              placeholder="npub1…"
              aria-label="Add a person by npub"
            />
            <ActionButton action="add" onClick={addPaste}>
              Add
            </ActionButton>
          </div>
          {allowed.filter((npub) => !people.some((person) => person.npub === npub)).map((npub) => (
            <button key={npub} type="button" className="chip" onClick={() => toggle(npub)}>
              {truncateNpub(npub)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
