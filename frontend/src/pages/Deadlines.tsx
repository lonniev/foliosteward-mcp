import { useT } from "@tollbooth-dpyc/web/react";
import { FOLIO_NS } from "../i18n/register.ts";
import Reporting from "./Reporting.tsx";

export default function Deadlines() {
  const t = useT(FOLIO_NS);
  return <Reporting initial="report_deadline_calendar" heading={t("heading.deadlines")} />;
}
