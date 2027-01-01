import { useRef } from "react";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { folioFailureMessage, removeOfficeMember, type OfficeMember } from "../lib/mcp.ts";

/**
 * Asks before a member loses their role. A session that does not sign its own requests must also
 * answer a message first, so the dialog keeps that message's nonce for the second press.
 */
export function RemoveMemberDialog({ officeId, member, role, onRemoved, onClose }: {
  officeId: string;
  member: OfficeMember;
  role: string;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const nonce = useRef("");
  return (
    <ConfirmDialog
      title="Remove this member?"
      confirmLabel="Remove member"
      onClose={onClose}
      onConfirm={async () => {
        const answer = await removeOfficeMember(officeId, member.member_npub, nonce.current).catch((err) => {
          nonce.current = "";
          throw new Error(folioFailureMessage(err, "The member could not be removed."));
        });
        if (answer.status === "step_up_required") {
          nonce.current = answer.nonce ?? "";
          throw new Error("We sent you a message to confirm this. Reply to it, then press Remove member again.");
        }
        if (answer.status === "pending") {
          throw new Error("Your reply has not arrived yet. Reply to the message, then press Remove member again.");
        }
        onRemoved();
      }}
    >
      <p>This takes away their {role.toLowerCase()} role in this family office. A seat on a team is separate and stays. You can invite them again later.</p>
      <p className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>{member.member_npub}</p>
    </ConfirmDialog>
  );
}
