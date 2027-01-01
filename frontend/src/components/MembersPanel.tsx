import { useState } from "react";
import { InfoTip, PageControls, useAppShell } from "@tollbooth-dpyc/web/react";
import { clampPage } from "@tollbooth-dpyc/web";
import { PAGE_CONTROLS, pageFromOffset } from "../lib/tableUi.ts";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { useLens } from "../lens.tsx";
import {
  acceptOfficeInvite,
  declineOfficeInvite,
  inviteOfficeMember,
  listOfficeMembers,
  listPendingOfficeInvites,
  type OfficeMember,
  type PendingInvite,
} from "../lib/mcp.ts";
import { everyPerson } from "../lib/personRecord.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { canManageMembers, roleLabel, useOffice } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";
import { PersonKeys } from "./PersonKeys.tsx";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { RemoveMemberDialog } from "./RemoveMemberDialog.tsx";

const INVITE_ROLES = ["steward", "staff", "advisor"] as const;

export function MembersPanel() {
  const { session } = useAppShell();
  const { lens } = useLens();
  const { scope, crossOffice, officeRole } = useOffice();
  const officeId = crossOffice ? "" : scope;
  const role = officeId ? officeRole(officeId) : "";
  const manage = canManageMembers(role);
  const [memberNpub, setMemberNpub] = useState("");
  const [inviteRole, setInviteRole] = useState<(typeof INVITE_ROLES)[number]>("steward");
  const [nonce, setNonce] = useState("");
  const [acceptOffice, setAcceptOffice] = useState("");
  const [offset, setOffset] = useState(0);
  const [note, setNote] = useState("");
  const [removing, setRemoving] = useState<OfficeMember | null>(null);

  const members = useFolioLoad(session.signedIn && Boolean(officeId) && manage, `${officeId}:${offset}`, async () => {
    return listOfficeMembers(officeId, "active", offset);
  });
  // Who each npub is, from the same list the People page keeps.
  const prices = usePriceSignals();
  const people = useFolioLoad(session.signedIn && Boolean(officeId) && manage && prices.mayAutoCall("list_people"), `people:${officeId}::every`, () => everyPerson(officeId));
  const known = new Map(people.data?.rows.map((person) => [person.npub, person]));
  const invites = useFolioLoad(session.signedIn, "pending-invites", async () => {
    return listPendingOfficeInvites(0);
  });

  async function invite() {
    setNote("");
    try {
      const sent = await inviteOfficeMember(officeId, memberNpub.trim(), inviteRole);
      setNote(sent.nonce ? "Invite sent. They accept with the phrase in the message." : "Invite sent.");
      setMemberNpub("");
      members.retry();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "The invite could not be sent.");
    }
  }

  async function accept(invite: PendingInvite) {
    setNote("");
    try {
      await acceptOfficeInvite(invite.group_id, nonce.trim());
      setNonce("");
      invites.retry();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "The invite could not be accepted.");
    }
  }

  async function decline(invite: PendingInvite) {
    setNote("");
    try {
      await declineOfficeInvite(invite.group_id);
      invites.retry();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "The invite could not be declined.");
    }
  }

  return (
    <section className="card members-panel" style={{ padding: "0.9rem" }}>
      <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
        Family Members
        <InfoTip label="About Family Members" text="The npubs that can open this family office, each with a role: principal, steward, staff, or advisor." />
      </h2>
      {invites.failed ? <FolioNotice fault={invites.fault} onRetry={invites.retry} /> : null}
      {invites.data && invites.data.rows.length > 0 ? (
        <div className="stack" style={{ marginBottom: "0.8rem" }}>
          <FolioSource kind="live" noun="office invites" />
          {invites.data.rows.map((invite) => (
            <article key={invite.group_id} className="advisor" style={{ padding: "0.75rem 0.85rem" }}>
              <div className="kicker">{roleLabel(invite.role)}</div>
              <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>
                {invite.group_id}
              </div>
              <label>
                Invite phrase
                <input className="field" value={acceptOffice === invite.group_id ? nonce : ""} onChange={(e) => {
                  setAcceptOffice(invite.group_id);
                  setNonce(e.target.value);
                }} />
              </label>
              <div className="nav-row">
                <button type="button" className="chip chip-accent" onClick={() => void accept(invite)}>
                  Accept
                </button>
                <button type="button" className="chip" onClick={() => void decline(invite)}>
                  Decline
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : invites.data ? (
        <p className="muted" style={{ marginTop: 0 }}>No office invites waiting.</p>
      ) : null}

      {!officeId ? (
        <p className="muted">Choose one family office to see its members.</p>
      ) : !manage ? (
        <p className="muted">Your role is {roleLabel(role) || "not set"}.</p>
      ) : (
        <>
          <FolioSource kind={folioKind(members.data != null, members.failed, members.loading, members.data?.members.length ?? 0)} noun="member list" />
          {members.failed ? (
            <FolioGhost lens={lens} kind="people" banner={<FolioNotice fault={members.fault} onRetry={members.retry} />} />
          ) : null}
          <div className="form-grid" style={{ marginBottom: "0.8rem" }}>
            <label>
              npub
              <input className="field mono" value={memberNpub} onChange={(e) => setMemberNpub(e.target.value)} />
            </label>
            <label>
              Role
              <select className="field" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as (typeof INVITE_ROLES)[number])}>
                {INVITE_ROLES.map((item) => (
                  <option key={item} value={item}>
                    {roleLabel(item)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="card-actions">
            <button type="button" className="chip chip-accent" onClick={() => void invite()} disabled={!memberNpub.trim()}>
              Invite
            </button>
          </div>
          {members.data && members.data.members.length === 0 ? (
            <EmptyState scene="manor" title="No other members in this office yet." />
          ) : null}
          {members.data?.members.map((member) => (
            <article key={member.member_npub} className="advisor" style={{ padding: "0.75rem 0.85rem", marginTop: "0.6rem" }}>
              <div className="meta-row">
                <div className="kicker">{roleLabel(member.role)}</div>
                {member.role !== "principal" ? (
                  <ActionButton action="delete" label="Remove" onClick={() => { setNote(""); setRemoving(member); }} />
                ) : null}
              </div>
              {known.get(member.member_npub)?.name ? <strong>{known.get(member.member_npub)?.name}</strong> : null}
              <PersonKeys nip05={known.get(member.member_npub)?.nip05} npub={member.member_npub} />
            </article>
          ))}
          {members.data && members.data.total > members.data.limit ? (
            <PageControls
              page={clampPage(pageFromOffset(offset, members.data.limit || 20), members.data.total, members.data.limit || 20)}
              pageSize={members.data.limit || 20}
              total={members.data.total}
              onPage={(next) => setOffset(next * (members.data?.limit || 20))}
              hideSinglePage
              classNames={PAGE_CONTROLS}
            />
          ) : null}
        </>
      )}
      {note ? (
        <p className="muted" role="status">
          {note}
        </p>
      ) : null}
      {removing ? (
        <RemoveMemberDialog
          officeId={officeId}
          member={removing}
          role={roleLabel(removing.role)}
          onRemoved={() => { setNote("Member removed."); members.retry(); }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </section>
  );
}
