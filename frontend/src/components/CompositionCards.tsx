import { InfoTip } from "@tollbooth-dpyc/web/react";
import { EmptyState } from "./FolioNotice.tsx";
import { commissionForAssetHref, fundCrewMemberHref, type FolioKind } from "../lib/deepLinks.ts";

export interface CommissionTarget {
  officeId: string;
  kind: FolioKind;
  id: string;
  /** What the row is called on the folio. */
  name: string;
  /** The commission title CommissionMarket starts with. */
  title: string;
}

const listStyle = { listStyle: "none", margin: 0, padding: 0 } as const;
const rowStyle = { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.4rem", padding: "0.35rem 0" } as const;

/** The CommissionMarket card: one "Commission for this asset" link per asset, property, or work item. */
export function CommissionMarketCard({
  targets,
  loaded,
  hideHeading = false,
}: {
  targets: CommissionTarget[];
  loaded: boolean;
  hideHeading?: boolean;
}) {
  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-label="CommissionMarket">
      {hideHeading ? null : (
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.35rem" }}>
          CommissionMarket
          <InfoTip
            label="About commissioning"
            text="Opens a new CommissionMarket commission for this asset, property, or work item. It carries the folio record as its source, and you pick the CommissionMarket Project it is filed in."
          />
        </h2>
      )}
      <p className="muted" style={{ margin: "0 0 0.7rem" }}>
        Invite-only specialists. Lightning escrow milestones. No public directory.
        {hideHeading ? (
          <InfoTip
            label="About commissioning"
            text="Opens a new CommissionMarket commission for this asset, property, or work item. It carries the folio record as its source, and you pick the CommissionMarket Project it is filed in."
          />
        ) : null}
      </p>
      {targets.length === 0 ? (
        loaded ? <EmptyState scene="falconer" title="Nothing on this folio to commission yet." /> : null
      ) : (
        <ul style={listStyle}>
          {targets.map((target) => (
            <li key={`${target.kind}/${target.id}`} style={rowStyle}>
              <span>{target.name}</span>
              <a
                className="chip"
                href={commissionForAssetHref(target)}
                target="_blank"
                rel="noreferrer"
                aria-label={`Commission for this asset: ${target.name}`}
              >
                Commission for this asset
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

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
