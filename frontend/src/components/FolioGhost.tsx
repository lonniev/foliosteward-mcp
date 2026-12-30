import type { FolioLens } from "../lens.tsx";

/** Muted wireframe of the page. No names, values, or sample records. */
export function FolioGhost({ lens }: { lens: FolioLens }) {
  if (lens === "steward") {
    return (
      <div className="folio-ghost" aria-hidden="true">
        <div className="ghost-toolbar">
          <span className="ghost-bar ghost-search" />
          <span className="ghost-chip" />
          <span className="ghost-chip" />
          <span className="ghost-chip" />
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th><span className="ghost-bar" /></th>
                <th><span className="ghost-bar short" /></th>
                <th className="num"><span className="ghost-bar short" /></th>
                <th className="num"><span className="ghost-bar short" /></th>
                <th />
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }, (_, index) => (
                <tr key={index}>
                  <td><span className="ghost-bar" /></td>
                  <td><span className="ghost-bar short" /></td>
                  <td className="num"><span className="ghost-bar short" /></td>
                  <td className="num"><span className="ghost-bar short" /></td>
                  <td><span className="ghost-chip" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="folio-ghost trophy-carousel" aria-hidden="true">
      {Array.from({ length: 3 }, (_, index) => (
        <article key={index} className="trophy-card ghost-card">
          <div className="trophy-photo ghost-photo" />
          <div className="trophy-body">
            <span className="ghost-bar short" />
            <span className="ghost-bar" />
            <div className="trophy-stats">
              <span className="ghost-bar short" />
              <span className="ghost-bar short" />
              <span className="ghost-chip" />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
