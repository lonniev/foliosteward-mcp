import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { clampPage } from "@tollbooth-dpyc/web";
import { PageControls } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { CardActions } from "./CardActions.tsx";
import { completeSop, deleteSop, listSops, type LiveSop } from "../lib/mcp.ts";
import { dueTone } from "../lib/money.ts";
import { PAGE_CONTROLS, pageFromOffset } from "../lib/tableUi.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { SopEditor, type SubjectOption } from "./SopEditor.tsx";
import { sopHref } from "../lib/folioLinks.ts";

const PAGE_SIZE = 20;

function dueBadge(nextDue: string) {
  const tone = dueTone(nextDue);
  if (tone === "none") return <span className="muted">No date</span>;
  const klass = tone === "overdue" ? "badge badge-warn" : tone === "soon" ? "badge badge-warn" : "badge badge-ok";
  const label = tone === "overdue" ? "Overdue" : tone === "soon" ? "Due soon" : "Due";
  return (
    <span className={klass}>
      {label} · <time className="num" dateTime={nextDue}>{nextDue}</time>
    </span>
  );
}

export function SopsPanel({
  officeId,
  subjects,
  canWrite,
  hideHeading = false,
}: {
  officeId: string;
  subjects: SubjectOption[];
  canWrite: boolean;
  hideHeading?: boolean;
}) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [fault, setFault] = useState("");
  const [offset, setOffset] = useState(0);
  const load = useFolioLoad(Boolean(officeId) && officeId !== "all", `${officeId}:${offset}`, async () => {
    const page = await listSops(officeId, { limit: PAGE_SIZE, offset });
    return page;
  });

  const rows = load.data?.rows ?? [];
  const total = load.data?.total ?? rows.length;
  useEffect(() => {
    if (load.data && !hideHeading) rememberSectionCount("sops", load.data.total);
  }, [hideHeading, load.data]);
  const page = clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE);
  const subjectLabel = useMemo(() => {
    const map = new Map(subjects.map((item) => [item.ref, item.label]));
    return (ref: string) => map.get(ref) || ref;
  }, [subjects]);

  async function complete(row: LiveSop, withOrder: boolean) {
    setFault("");
    try {
      await completeSop({ sop_id: row.id, create_work_order: withOrder });
      load.retry();
    } catch {
      setFault("The SOP run could not be saved.");
    }
  }

  async function archive(row: LiveSop) {
    setFault("");
    try {
      await deleteSop(row.id, true);
      load.retry();
    } catch {
      setFault("The SOP could not be archived.");
    }
  }

  if (!officeId || officeId === "all") {
    return (
      <section className="card" style={{ padding: "0.9rem" }} aria-label="SOPs">
        {hideHeading ? null : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>SOPs</h2>}
        <EmptyState scene="oak" title="Choose one family office to open SOPs." />
      </section>
    );
  }

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-label="SOPs">
      <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
        {hideHeading ? <span /> : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>SOPs</h2>}
        {canWrite ? (
          <CardActions>
            <button type="button" className="chip chip-accent" onClick={() => { setAdding(true); setFault(""); }}>
              Add SOP
            </button>
          </CardActions>
        ) : null}
      </div>
      {adding ? (
        <SopEditor
          officeId={officeId}
          subjects={subjects}
          onSaved={(saved) => navigate(sopHref(officeId, saved.id))}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {fault ? <p className="muted" role="alert">{fault}</p> : null}
      {load.failed ? <FolioGhost lens="steward" banner={<FolioNotice fault={load.fault} onRetry={load.retry} />} /> : null}
      {!load.failed && rows.length === 0 && load.data ? (
        <EmptyState scene="oak" title="No SOPs on this folio yet." />
      ) : null}
      {!load.failed && rows.length ? (
        <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {rows.map((row) => (
            <li key={row.id} className="card" style={{ padding: "0.8rem" }}>
              <div className="meta-row">
                <div>
                  <Link className="sop-name" to={sopHref(row.office_id, row.id)}>{row.title}</Link>{" "}
                  {row.written === false ? <span className="badge">Not written yet</span> : null}
                  <div className="muted">{subjectLabel(row.subject_ref)} · {row.category.replaceAll("_", " ")} · {(row.cadence || "").replaceAll("_", " ")}</div>
                </div>
                {dueBadge(row.next_due || "")}
              </div>
              <div className="card-actions" style={{ marginTop: "0.55rem" }}>
                {canWrite ? (
                  <>
                    {row.written === false ? null : (
                      <>
                        <button type="button" className="chip chip-accent" onClick={() => void complete(row, false)}>Complete run</button>
                        <button type="button" className="chip" onClick={() => void complete(row, true)}>Complete + order</button>
                      </>
                    )}
                    <button type="button" className="chip" onClick={() => void archive(row)}>Archive</button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {!load.failed && total > 0 ? (
        <PageControls
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPage={(next) => setOffset(next * PAGE_SIZE)}
          hideSinglePage
          classNames={PAGE_CONTROLS}
        />
      ) : null}
    </section>
  );
}
