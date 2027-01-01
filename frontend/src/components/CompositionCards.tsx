import { InfoTip } from "@tollbooth-dpyc/web/react";
import { EmptyState } from "./FolioNotice.tsx";
import { fundCrewMemberHref } from "../lib/deepLinks.ts";

const listStyle = { listStyle: "none", margin: 0, padding: 0 } as const;
const rowStyle = { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.4rem", padding: "0.35rem 0" } as const;

export interface CrewMember {
  id: string;
  name: string;
  npub: string;
}

const NO_NPUB_TIP = "Purser funds a person by their npub. Add this crew member's npub to fund them in Purser.";

/** The Purser card: one "Fund this crew member" link per crew member, disabled when they have no npub. */
export function PurserCard({ crew, loaded, hideHeading = false }: { crew: CrewMember[]; loaded: boolean; hideHeading?: boolean }) {
  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-label="Purser">
      {hideHeading ? null : (
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.35rem" }}>
          Purser
          <InfoTip
            label="About funding crew"
            text="Purser sponsors a person's Tollbooth tool use: it pays for their MCP calls. It does not run payroll."
          />
        </h2>
      )}
      <p className="muted" style={{ margin: "0 0 0.7rem" }}>
        Sponsor a crew member's Tollbooth tool use, so Purser pays for their MCP calls.
        {hideHeading ? (
          <InfoTip
            label="About funding crew"
            text="Purser sponsors a person's Tollbooth tool use: it pays for their MCP calls. It does not run payroll."
          />
        ) : null}
      </p>
      {crew.length === 0 ? (
        loaded ? <EmptyState scene="coach" title="No crew on this folio to fund yet." /> : null
      ) : (
        <ul style={listStyle}>
          {crew.map((member) => {
            const npub = member.npub.trim();
            return (
              <li key={member.id} style={rowStyle}>
                <span>{member.name}</span>
                {npub ? (
                  <a
                    className="chip"
                    href={fundCrewMemberHref(npub)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Fund this crew member: ${member.name}`}
                  >
                    Fund this crew member
                  </a>
                ) : (
                  <span className="tab-with-tip">
                    <button type="button" className="chip" disabled aria-label={`Fund this crew member: ${member.name}`}>
                      Fund this crew member
                    </button>
                    <InfoTip label={`Why ${member.name} cannot be funded yet`} text={NO_NPUB_TIP} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
