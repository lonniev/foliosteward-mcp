import type { ReactNode } from "react";
import { useT } from "@tollbooth-dpyc/web/react";
import { FOLIO_NS } from "../i18n/register.ts";

type Lane = 1 | 2 | 3;

interface Step {
  key: "s1" | "s2" | "s3" | "s4" | "s5" | "s6";
  from: Lane;
  to: Lane;
  /** Both ends speak, as when one asks and the other answers. */
  both?: boolean;
  /** Whether someone's own words are shown. */
  said?: boolean;
}

const STEPS: Step[] = [
  { key: "s1", from: 1, to: 2, said: true },
  { key: "s2", from: 2, to: 3 },
  { key: "s3", from: 3, to: 2 },
  { key: "s4", from: 2, to: 1, both: true, said: true },
  { key: "s5", from: 2, to: 3 },
  { key: "s6", from: 3, to: 1 },
];

/** The brass ring around each figure at the head of a lane. */
function Medallion({ children }: { children: ReactNode }) {
  return (
    <svg className="journey-medallion" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="57" className="brass" strokeWidth="1.5" />
      <circle cx="60" cy="60" r="52" className="brass" strokeWidth="4" strokeDasharray="1.5 4.950" />
      <circle cx="60" cy="60" r="47" className="enamel" />
      {children}
    </svg>
  );
}

const PORTRAIT = (
  <Medallion>
    <circle cx="47" cy="48" r="9.500" className="cream" />
    <path d="M28 84c0-14 8-22 19-22s19 8 19 22z" className="cream" />
    <circle cx="74" cy="54" r="7.500" className="gold" />
    <path d="M62 84c.5-11 5-18 12-18 9 0 15 7 15 18z" className="gold" />
  </Medallion>
);

const SPARK = (
  <Medallion>
    <path d="M32 40h46a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H56L44 87V76H32a6 6 0 0 1-6-6V46a6 6 0 0 1 6-6z" className="cream" />
    <path d="M55 45c1.500 9 4 11.500 13 13-9 1.500-11.500 4-13 13-1.500-9-4-11.500-13-13 9-1.500 11.500-4 13-13z" className="green" />
    <path d="M87 27c1 5 2.500 6.500 7.500 7.500-5 1-6.500 2.500-7.500 7.500-1-5-2.500-6.500-7.500-7.500 5-1 6.500-2.500 7.500-7.500z" className="gold" />
  </Medallion>
);

const LEDGER = (
  <Medallion>
    <path d="M60 24l25 15v9H35v-9z" className="gold" />
    <path d="M39 48h42v14H39z" className="cream" />
    <path d="M44 51h6v8h-6zM57 51h6v11h-6zM70 51h6v8h-6z" className="green" />
    <path d="M60 71c-8-5-18-6-29-5v20c11-1 21 0 29 5 8-5 18-6 29-5V66c-11-1-21 0-29 5z" className="cream" />
    <path d="M60 71v20M37 73c6 0 12 1 17 3M37 79c6 0 12 1 17 3M83 73c-6 0-12 1-17 3M83 79c-6 0-12 1-17 3" className="ruling" />
  </Medallion>
);

/** One request, followed from a person to their own AI, to FolioSteward, and back. */
export function PlaybookJourney() {
  const t = useT(FOLIO_NS);
  const who = [t("harness.you"), t("harness.ai"), "FolioSteward"];
  const heads = [
    { art: PORTRAIT, note: t("harness.you.note") },
    { art: SPARK, note: t("harness.ai.note") },
    { art: LEDGER, note: t("harness.folio.note") },
  ];
  return (
    <figure className="journey" aria-labelledby="journey-title">
      <figcaption>
        <h2 id="journey-title">{t("harness.journey")}</h2>
        <p>{t("harness.journey.sub")}</p>
      </figcaption>
      <div className="journey-board">
        <div className="journey-heads" aria-hidden="true">
          {heads.map((head, index) => (
            <div key={who[index]}>
              {head.art}
              <strong>{who[index]}</strong>
              <span>{head.note}</span>
            </div>
          ))}
        </div>
        <ol className="journey-steps">
          {STEPS.map((step, index) => {
            const left = Math.min(step.from, step.to);
            const wide = Math.abs(step.from - step.to) === 2;
            return (
              <li
                key={step.key}
                className={[wide ? "is-wide" : left === 1 ? "is-left" : "is-right", step.to < step.from ? "goes-back" : "", step.both ? "goes-both" : ""].join(" ")}
              >
                <span className="sr-only">
                  {t(step.both ? "harness.bothWays" : "harness.oneWay", { from: who[step.from - 1], to: who[step.to - 1] })}{" "}
                </span>
                <div className="journey-words">
                  <h3><b aria-hidden="true">{index + 1}</b>{t(`harness.${step.key}`)}</h3>
                  {step.said ? <q>{t(`harness.${step.key}.said`)}</q> : null}
                  <p>{t(`harness.${step.key}.line`)}</p>
                </div>
                <i className="journey-arrow" aria-hidden="true" />
              </li>
            );
          })}
        </ol>
      </div>
    </figure>
  );
}
