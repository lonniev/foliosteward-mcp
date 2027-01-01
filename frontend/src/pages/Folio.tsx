import { Navigate, useLocation, useParams } from "react-router-dom";
import { FolioSideNav, useTuckedNav } from "../components/FolioSideNav.tsx";
import { LoadingQuotes } from "../components/LoadingQuotes.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import {
  DEFAULT_FOLIO_SECTION,
  folioSectionById,
  folioSectionFromPath,
  folioSectionHref,
  isFolioSectionId,
  movedSection,
} from "../lib/folioSections.ts";
import { useFolioCounts } from "../lib/useFolioCounts.ts";
import { useLens } from "../lens.tsx";
import { useOffice } from "../office.tsx";
import { SchedulePanel } from "../components/SchedulePanel.tsx";
import Principal from "./Principal.tsx";
import Steward from "./Steward.tsx";

export default function Folio() {
  const { lens } = useLens();
  const { pathname, search } = useLocation();
  const { section: sectionParam } = useParams();
  const counts = useFolioCounts();
  const { officesLoading } = useOffice();
  const [navTucked, setNavTucked] = useTuckedNav();
  const canTuck = lens !== "steward";

  if (pathname === "/folio" || pathname === "/folio/") {
    return <Navigate to={folioSectionHref(DEFAULT_FOLIO_SECTION, search)} replace />;
  }
  if (sectionParam && !isFolioSectionId(sectionParam)) {
    return <Navigate to={folioSectionHref(movedSection(sectionParam) ?? DEFAULT_FOLIO_SECTION, search)} replace />;
  }

  const section = folioSectionFromPath(pathname);
  const title = folioSectionById(section).label;
  const properties = section === "properties";

  return (
    <div className="page folio-page stack" data-lens={lens} data-folio-section={section}>
      <div className={canTuck && navTucked ? "folio-layout is-tucked" : "folio-layout"}>
        <FolioSideNav counts={counts} tucked={canTuck && navTucked} onTuck={canTuck ? setNavTucked : undefined} />
        <div className="folio-main stack">
          {section === "schedule" ? null : <PageHeader title={title} />}
          {officesLoading ? <LoadingQuotes heading="Reading the family offices…" /> : null}
          {section === "schedule" ? (
            <SchedulePanel />
          ) : properties && lens !== "steward" ? (
            <Principal hideHeader />
          ) : (
            <Steward hideHeader section={section} />
          )}
        </div>
      </div>
    </div>
  );
}
