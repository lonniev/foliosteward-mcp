import { useState } from "react";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "./FolioNotice.tsx";
import { FundMember } from "./FundMember.tsx";
import { listTeamMembers, listTeams, type LiveTeam, type LiveTeamMember } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { canManageMembers, useOffice } from "../office.tsx";

const LABELS = ["crew", "family", "craftsmen", "advisors"] as const;
const LABEL_COPY: Record<(typeof LABELS)[number], string> = {
  crew: "Crew",
  family: "Family",
  craftsmen: "Craftsmen",
  advisors: "Advisors",
};

export function TeamsPanel() {
  const { session } = useAppShell();
  const { scope, crossOffice, officeRole } = useOffice();
  const officeId = crossOffice ? "" : scope;
  const [label, setLabel] = useState<(typeof LABELS)[number]>("family");
  const teams = useFolioLoad(session.signedIn && Boolean(officeId), officeId, () => listTeams(officeId));
  const members = useFolioLoad(session.signedIn && Boolean(officeId), `${officeId}:${label}`, () => listTeamMembers(officeId, label));
  const rows = members.data?.rows ?? members.data?.members ?? [];
  const teamRows: LiveTeam[] = teams.data?.rows ?? [];

  return (
    <section className="card members-panel" style={{ padding: "0.9rem" }} aria-label="Teams">
      <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
        Teams
        <InfoTip label="About teams" text="A crew is a team, a family is a team, and commissioned craftsmen form a time-boxed team. Advisors sit on their own team." />
      </h2>
      {!officeId ? (
        <p className="muted">Choose one family office to see its teams.</p>
      ) : (
        <>
          <FolioSource kind={folioKind(teams.data != null, teams.failed, teams.loading, teamRows.length)} noun="team list" />
          {teams.failed ? <FolioNotice fault={teams.fault} onRetry={teams.retry} /> : null}
          <div className="nav-row" role="tablist" aria-label="Team labels" style={{ marginBottom: "0.7rem" }}>
            {LABELS.map((item) => (
              <button key={item} type="button" role="tab" aria-selected={label === item} className={label === item ? "chip chip-on" : "chip"} onClick={() => setLabel(item)}>
                {LABEL_COPY[item]}
                <span className="num" style={{ marginLeft: "0.35rem" }}>
                  {teamRows.find((team) => team.label === item)?.member_count ?? 0}
                </span>
              </button>
            ))}
          </div>
          {members.failed ? <FolioNotice fault={members.fault} onRetry={members.retry} /> : null}
          {members.data && rows.length === 0 ? (
            <EmptyState scene="manor" scale="panel" title={`No ${LABEL_COPY[label].toLowerCase()} on this team yet.`} />
          ) : null}
          {rows.map((member: LiveTeamMember) => (
            <article key={member.member_npub} className="advisor" style={{ padding: "0.75rem 0.85rem", marginTop: "0.6rem" }}>
              <div className="meta-row">
                <div className="kicker">{member.role}</div>
                <span className="muted">{(member.capabilities ?? []).join(" · ")}</span>
              </div>
              <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>
                {member.member_npub}
              </div>
              {member.expires_at ? (
                <div className="muted">
                  Until <span className="num">{new Date(member.expires_at * 1000).toISOString().slice(0, 10)}</span>
                </div>
              ) : null}
              {canManageMembers(officeRole(officeId)) ? <FundMember npub={member.member_npub} name={member.member_npub.slice(0, 12)} /> : null}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
