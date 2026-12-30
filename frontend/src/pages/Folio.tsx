import { PageHeader } from "../components/PageHeader.tsx";
import { useLens } from "../lens.tsx";
import Principal from "./Principal.tsx";
import Steward from "./Steward.tsx";

export default function Folio() {
  const { lens } = useLens();
  return (
    <div className="page stack" data-lens={lens}>
      <PageHeader title="Folio" />
      {lens === "steward" ? <Steward hideHeader /> : <Principal hideHeader />}
    </div>
  );
}
