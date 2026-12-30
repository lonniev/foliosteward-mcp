import { useState } from "react";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { useLens } from "../lens.tsx";
import {
  acceptOfficeInvite,
  declineOfficeInvite,
  inviteOfficeMember,
  listOfficeMembers,
  listPendingOfficeInvites,
  removeOfficeMember,
  type OfficeMember,
  type PendingInvite,
} from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { canManageMembers, roleLabel, useOffice } from "../office.tsx";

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

  const members = useFolioLoad(session.signedIn && Boolean(officeId) && manage, `${officeId}:${offset}`, async () => {
    return listOfficeMembers(officeId, "active", offset);
  });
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

  async function remove(member: OfficeMember) {
    setNote("");
    try {
      const answer = await removeOfficeMember(officeId, member.member_npub);
      if (answer.status === "step_up_required" || answer.nonce) {
        setNote("Confirm the removal in the message, then remove again.");
        return;
      }
      members.retry();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "The member could not be removed.");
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
            <>
              <FolioNotice fault={members.fault} onRetry={members.retry} />
              <FolioGhost lens={lens} kind="people" />
            </>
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
                  <button type="button" className="chip" onClick={() => void remove(member)}>
                    Remove
                  </button>
                ) : null}
              </div>
              <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>
                {member.member_npub}
              </div>
            </article>
          ))}
          {members.data && members.data.total > members.data.limit ? (
            <div className="nav-row" style={{ marginTop: "0.7rem" }}>
              <button type="button" className="chip" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>
                Previous
              </button>
              <button
                type="button"
                className="chip"
                disabled={offset + members.data.limit >= members.data.total}
                onClick={() => setOffset(offset + 20)}
              >
                Next
              </button>
            </div>
          ) : null}
        </>
      )}
      {note ? (
        <p className="muted" role="status">
          {note}
        </p>
      ) : null}
    </section>
  );
}
