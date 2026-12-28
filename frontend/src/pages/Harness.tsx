import { useEffect, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { PLAYBOOKS, type Playbook } from "../data/sample.ts";
import { humanError, listPlaybooks } from "../lib/mcp.ts";

const HARNESSES = ["Claude", "Cursor", "ChatGPT", "Custom agent"] as const;

export default function Harness() {
  const { session } = useAppShell();
  const [harness, setHarness] = useState<(typeof HARNESSES)[number]>("Claude");
  const [playbooks, setPlaybooks] = useState<Playbook[]>(PLAYBOOKS);
  const [playbookId, setPlaybookId] = useState(PLAYBOOKS[0].id);
  const [liveError, setLiveError] = useState<string | null>(null);
  const playbook = playbooks.find((p) => p.id === playbookId) ?? playbooks[0] ?? PLAYBOOKS[0];

  useEffect(() => {
    if (!session.signedIn) {
      setPlaybooks(PLAYBOOKS);
      setLiveError(null);
      return;
    }
    let cancelled = false;
    listPlaybooks()
      .then((page) => {
        if (cancelled) return;
        const rows = page.rows.map((row) => ({
          id: row.id,
          title: row.title,
          summary: row.summary,
          steps: row.steps,
        }));
        setPlaybooks(rows.length ? rows : PLAYBOOKS);
        if (rows[0]) setPlaybookId(rows[0].id);
        setLiveError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLiveError(humanError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [session.signedIn]);

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Your AI Harness</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          Bring-Your-Own-AI
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          One canonical playbook catalog. Claude, Cursor, ChatGPT, and custom agents read the same three FastMCP layers.
        </p>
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
        <div className="nav-row" role="group" aria-label="Harness selector">
          {HARNESSES.map((h) => (
            <button key={h} type="button" className={harness === h ? "chip chip-on" : "chip"} onClick={() => setHarness(h)}>
              {h}
            </button>
          ))}
        </div>
        <p className="muted" style={{ margin: "0.7rem 0 0" }}>
          {harness} reads the same SKILL.md playbooks. {session.signedIn ? "Live catalog." : "Sample walkthrough only."}
        </p>
        {liveError ? (
          <p className="muted" role="alert">
            {liveError}
          </p>
        ) : null}
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
          Try a Playbook
        </h2>
        <div className="nav-row" style={{ marginBottom: "0.8rem" }}>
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
        <article className="playbook" style={{ padding: "0.85rem" }} aria-live="polite">
          <div className="kicker">{harness}</div>
          <h3 className="display" style={{ fontSize: "1.2rem", margin: "0.15rem 0" }}>
            {playbook.title}
          </h3>
          <p className="muted">{playbook.summary}</p>
          <ol>
            {playbook.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </article>
      </section>
    </div>
  );
}
