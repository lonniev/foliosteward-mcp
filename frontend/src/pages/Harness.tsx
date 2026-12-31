import { useEffect, useState } from "react";
import { MarkdownText } from "@tollbooth-dpyc/web/markdown";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { DEMO_PLAYBOOKS } from "../data/demoPlaybooks.ts";
import type { Playbook } from "../data/folio.ts";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { listPlaybooks } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

const HARNESSES = ["Claude", "Cursor", "ChatGPT", "Custom agent"] as const;

export function playbookMarkdown(playbook: Playbook): string {
  if (playbook.body?.trim()) return playbook.body;
  const steps = playbook.steps.map((step, index) => `${index + 1}. ${step}`).join("\n");
  return [`# ${playbook.title}`, "", playbook.summary, "", steps].filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n");
}

export default function Harness() {
  const { session } = useAppShell();
  const [harness, setHarness] = useState<(typeof HARNESSES)[number]>("Claude");
  const [playbookId, setPlaybookId] = useState("");
  const folio = useFolioLoad(session.signedIn, "playbooks", async () => {
    const page = await listPlaybooks();
    return page.rows.map((row) => ({
      id: row.id,
      title: row.title,
      summary: row.summary,
      steps: row.steps,
      body: row.body,
    }));
  });
  const playbooks = session.signedIn ? (folio.data ?? []) : DEMO_PLAYBOOKS;
  const playbook = playbooks.find((p) => p.id === playbookId) ?? playbooks[0];

  useEffect(() => {
    if (playbooks[0]) setPlaybookId(playbooks[0].id);
  }, [playbooks]);

  return (
    <div className="page stack">
      <div>
        <PageHeader title="Harness" />
        <p className="muted" style={{ margin: 0 }}>
          One canonical playbook catalog. Claude, Cursor, ChatGPT, and custom agents read the same three FastMCP layers.
        </p>
        {session.signedIn ? null : (
          <p className="muted" style={{ margin: "0.35rem 0 0" }}>
            Demo playbook catalog for visitors. Sign in to open the live folio.
          </p>
        )}
      </div>

      <section className="three">
        <article className="card" style={{ padding: "0.85rem" }}>
          <div className="kicker">Layer 1</div>
          <h2 className="display" style={{ fontSize: "1.05rem", margin: "0.2rem 0" }}>
            SkillCatalogProvider
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            FastMCP 4.2+ · io.modelcontextprotocol/skills · SEP-2640 · skill:// resources
          </p>
        </article>
        <article className="card" style={{ padding: "0.85rem" }}>
          <div className="kicker">Layer 2</div>
          <h2 className="display" style={{ fontSize: "1.05rem", margin: "0.2rem 0" }}>
            @mcp.prompt
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            User-triggered workflow templates for harnesses that can call prompts.
          </p>
        </article>
        <article className="card" style={{ padding: "0.85rem" }}>
          <div className="kicker">Layer 3</div>
          <h2 className="display" style={{ fontSize: "1.05rem", margin: "0.2rem 0" }}>
            list_playbooks / get_playbook
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Thin read-only tools for Claude, Cursor, ChatGPT, and custom agents.
          </p>
        </article>
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Harness
        </h2>
        <div className="nav-row wrap-row" role="group" aria-label="Harness selector">
          {HARNESSES.map((h) => (
            <button key={h} type="button" className={harness === h ? "chip chip-on" : "chip"} onClick={() => setHarness(h)}>
              {h}
            </button>
          ))}
        </div>
        <p className="muted" style={{ margin: "0.7rem 0 0" }}>
          {harness} reads the same SKILL.md playbooks.
        </p>
        {folio.failed ? <FolioNotice fault={folio.fault} onRetry={folio.retry} /> : null}
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Try a Playbook
        </h2>
        {session.signedIn && folio.failed ? null : session.signedIn && folio.loading ? (
          <p className="muted" style={{ margin: 0 }}>
            Opening the live playbooks…
          </p>
        ) : playbooks.length === 0 ? (
          <EmptyState scene="jet" title="No playbooks on this folio yet." />
        ) : (
          <>
            <div className="nav-row wrap-row" style={{ marginBottom: "0.8rem" }}>
              {playbooks.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={playbookId === p.id ? "chip chip-on" : "chip"}
                  onClick={() => setPlaybookId(p.id)}
                >
                  {p.title}
                </button>
              ))}
            </div>
            {playbook ? (
              <article className="playbook" style={{ padding: "0.85rem" }} aria-live="polite">
                <div className="kicker">{harness}</div>
                <MarkdownText text={playbookMarkdown(playbook)} />
              </article>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
