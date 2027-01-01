import { useState } from "react";
import { tollboothConfig } from "@tollbooth-dpyc/web";
import { MarkdownText } from "@tollbooth-dpyc/web/markdown";
import type { Playbook } from "../data/folio.ts";
import { CopyLine } from "../components/CopyLine.tsx";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PlaybookJourney } from "../components/PlaybookJourney.tsx";
import { everyPage, getPlaybook, listPlaybooks } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

/** One playbook. The catalog lists only its title and summary, so this opens the rest. */
function PlaybookText({ playbook }: { playbook: Playbook }) {
  const opened = useFolioLoad<Playbook>(true, `playbook:${playbook.id}`, () => getPlaybook(playbook.id), "This playbook could not be opened.");
  if (opened.failed) return <FolioNotice fault={opened.fault} onRetry={opened.retry} />;
  if (!opened.data) return <p className="muted" style={{ margin: 0 }}>{playbook.summary}</p>;
  return <MarkdownText text={opened.data.body?.trim() || `# ${playbook.title}\n\n${playbook.summary}`} />;
}

export default function Harness() {
  const [playbookId, setPlaybookId] = useState("");
  const folio = useFolioLoad<Playbook[]>(true, "playbooks", () => everyPage(listPlaybooks));
  const playbooks = folio.data ?? [];
  const playbook = playbooks.find((p) => p.id === playbookId) ?? playbooks[0];

  return (
    <div className="page stack">
      <div>
        <PageHeader title="Harness" />
        <div className="harness-lead">
          <p className="display">Bring the AI you already use.</p>
          <p>
            FolioSteward teaches your own AI service how to look after your estate. This page shows how the two work
            together, and what you can ask for.
          </p>
        </div>
      </div>

      <PlaybookJourney />

      <section className="harness-choice" aria-label="Why it works this way">
        <article>
          <h2>Often elsewhere</h2>
          <p>
            Other services often keep their know-how inside their own product. You pay their going rate each time their
            AI works, and you can reach it only through their screens.
          </p>
        </article>
        <article className="is-ours">
          <h2>Here</h2>
          <p>
            The playbooks are open, and free to read. You use the AI plan you already have, and pay FolioSteward only
            for its own tools. Change to another AI whenever you like: your records and your playbooks stay put.
          </p>
        </article>
      </section>

      <section className="card harness-start" aria-labelledby="harness-start">
        <h2 id="harness-start" className="display">Start in three steps</h2>
        <ol>
          <li>
            <h3>Connect your AI</h3>
            <p>In its settings, add a custom connector with this address.</p>
            <CopyLine label="the address" text={`${tollboothConfig().operatorUrl}/mcp`} />
          </li>
          <li>
            <h3>Say hello</h3>
            <p>It asks a question or two, and confirms who you are through Nostr.</p>
            <CopyLine label="the greeting" text="Help me get started with FolioSteward." />
          </li>
          <li>
            <h3>Ask for something</h3>
            <p>Say what you need, or choose a playbook below for ideas.</p>
          </li>
        </ol>
      </section>

      <section className="card" style={{ padding: "0.9rem" }}>
        <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.3rem" }}>
          Choose a playbook
        </h2>
        <p className="muted" style={{ margin: "0 0 0.8rem" }}>
          Your AI follows these, so you don't have to. Read one to see what you can say, what it will ask, and what it will save.
        </p>
        {folio.failed ? (
          <FolioNotice fault={folio.fault} onRetry={folio.retry} />
        ) : folio.loading ? (
          <p className="muted" style={{ margin: 0 }}>
            Opening the playbooks…
          </p>
        ) : playbooks.length === 0 ? (
          <EmptyState scene="jet" title="No playbooks yet." />
        ) : (
          <>
            <select
              className="field"
              aria-label="Playbook"
              style={{ marginBottom: "0.8rem" }}
              value={playbook?.id ?? ""}
              onChange={(event) => setPlaybookId(event.target.value)}
            >
              {playbooks.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            {playbook ? (
              <div className="harness-say">
                <span className="kicker">Say this to your AI</span>
                <CopyLine label="the request" text={`Use FolioSteward's "${playbook.title}" playbook to help me.`} />
              </div>
            ) : null}
            {playbook ? (
              <article className="playbook" style={{ padding: "0.85rem" }} aria-live="polite">
                <PlaybookText key={playbook.id} playbook={playbook} />
              </article>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
