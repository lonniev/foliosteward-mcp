import { Link } from "react-router-dom";
import { ConnectedServices } from "../components/ConnectedServices.tsx";
import { PageHeader } from "../components/PageHeader.tsx";

/** The other services that tell this office about its assets. */
export default function Integrations() {
  return (
    <div className="page stack">
      <div>
        <PageHeader title="Integrations" />
        <p className="muted" style={{ margin: "0.4rem 0 0" }}>
          These services fill in what your folio knows about your <Link to="/folio/properties">assets</Link>. The usual ones are already chosen.
        </p>
      </div>
      <ConnectedServices />
    </div>
  );
}
