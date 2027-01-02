import { useState, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { folioSubjectRef, listValuations, type LiveValuation } from "../lib/mcp.ts";
import { usd } from "../lib/money.ts";
import { placeText } from "../lib/places.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { basisOf, comparableWords, monthYear, newestFirst, priceScale, rangeWords, valueKind, zillowUrl } from "../lib/valueBoard.ts";
import { CopyLine } from "./CopyLine.tsx";
import { FolioNotice } from "./FolioNotice.tsx";

/** The value on one line of prices, among the sales it rests on. */
export function PriceLine({ basis }: { basis: LiveValuation }) {
  const [near, setNear] = useState<string | null>(null);
  const scale = priceScale(basis);
  if (!scale) return null;
  const shown = scale.marks.find((mark) => mark.key === near);
  const sold = scale.marks.some((mark) => mark.comparable.basis === "sold");
  const asking = scale.marks.some((mark) => mark.comparable.basis === "asking");
  return (
    <figure className="price-line" aria-label={`${usd(basis.value_usd)}, on a line from ${usd(scale.from)} to ${usd(scale.to)}`}>
      <div className="price-line-track" onPointerLeave={() => setNear(null)}>
        {scale.band ? <span className="price-line-band" style={{ left: `${scale.band.left}%`, width: `${scale.band.width}%` }} /> : null}
        <span className="price-line-value" style={{ left: `${scale.value}%` }} />
        {scale.marks.map((mark) => (
          <button
            key={mark.key}
            type="button"
            className={`price-line-mark is-${mark.comparable.basis}`}
            style={{ left: `${mark.at}%` }}
            aria-label={`${mark.comparable.label}, ${usd(mark.price)}, ${comparableWords(mark.comparable)}`}
            onPointerEnter={() => setNear(mark.key)}
            onFocus={() => setNear(mark.key)}
            onBlur={() => setNear(null)}
            onClick={() => setNear(mark.key)}
          />
        ))}
        {shown ? (
          <span className="price-line-tip" aria-hidden="true" style={{ left: `clamp(5.5rem, ${shown.at}%, calc(100% - 5.5rem))` }}>
            <b>{usd(shown.price)}</b> {shown.comparable.label}
          </span>
        ) : null}
      </div>
      <figcaption>
        <span>{usd(scale.from)}</span>
        <span className="price-line-key">
          {scale.band ? <span><i className="is-band" />Range</span> : null}
          {sold ? <span><i className="is-sold" />Sold</span> : null}
          {asking ? <span><i className="is-asking" />Asking</span> : null}
        </span>
        <span>{usd(scale.to)}</span>
      </figcaption>
    </figure>
  );
}

export function ComparableSales({ basis }: { basis: LiveValuation }) {
  const rows = basis.comparables ?? [];
  if (!rows.length) return null;
  const every = rows.every((row) => row.basis === "sold");
  return (
    <section aria-label="Comparables">
      <h3 className="value-head">{every ? "Comparable sales" : "Comparable prices"}</h3>
      <ul className="comparables">
        {rows.map((row, index) => (
          <li key={`${index}-${row.label}`}>
            <span className="comparable-price">{usd(row.price_usd)}</span>
            <span className="comparable-name">{row.label}</span>
            <span className="comparable-note muted">{comparableWords(row)}</span>
            {row.url?.startsWith("https://") ? (
              <a className="comparable-note" href={row.url} target="_blank" rel="noopener noreferrer">{row.source || "Source"}</a>
            ) : row.source ? <span className="comparable-note muted">{row.source}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

/** A property's worth: the figure first, then the sales behind it, then what it is made of. */
export function ValueBoard({ row, canWrite }: { row: SavedParcelProperty; canWrite: boolean }) {
  const subjectRef = folioSubjectRef(row.officeId, "property", row.id);
  const load = useFolioLoad(true, `values:${subjectRef}`, () => listValuations(row.officeId, subjectRef));
  const values = load.data?.rows ?? [];
  const basis = basisOf(values, row.estimated_value_usd);
  const estimate = row.estimated_value_usd ?? basis?.value_usd ?? null;
  const headline = estimate ?? row.assessed_total ?? null;
  const assessed = row.assessed_total;
  const source = basis?.source || row.valuation_source;
  const asOf = monthYear(basis?.as_of || row.valuation_as_of);
  const land = row.assessed_land;
  const buildings = row.assessed_improvements;
  const whole = (land ?? 0) + (buildings ?? 0);
  const income = row.monthly_income_usd;
  const cost = row.monthly_carrying_cost_usd;
  const above = estimate != null && assessed ? Math.round((estimate / assessed - 1) * 100) : 0;
  // What the plate already says is not said again below.
  const earlier = newestFirst(values).filter((value) => value.id !== basis?.id && !(value.kind === "assessed" && value.value_usd === assessed));
  const address = [placeText(row.address), placeText(row.town), row.state].filter(Boolean).join(", ");

  return (
    <div className="value-board">
      <section className="value-plate" aria-label="Value">
        <div className="value-kicker">{headline == null ? "Value" : estimate != null ? "Estimated market value" : "Assessed value"}</div>
        <div className="value-figure">{headline != null ? usd(headline) : "Not valued yet"}</div>
        {headline != null ? (
          <p>
            {estimate != null
              ? [asOf, source].filter(Boolean).join(" · ")
              : [row.assessed_year ? `${row.assessed_year} Grand List` : "", placeText(row.town)].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        {basis ? <PriceLine basis={basis} /> : null}
        {estimate != null && (assessed || (basis && rangeWords(basis))) ? (
          <dl className="value-stats">
            {basis && rangeWords(basis) ? <Stat label="Range">{rangeWords(basis)}</Stat> : null}
            {assessed ? (
              <Stat label={`Assessed${row.assessed_year ? `, ${row.assessed_year}` : ""}`}>
                {usd(assessed)}{above ? <small>{above > 0 ? `estimate ${above}% above` : `estimate ${-above}% below`}</small> : null}
              </Stat>
            ) : null}
          </dl>
        ) : null}
      </section>

      {load.failed ? <FolioNotice fault={load.fault} onRetry={load.retry} /> : null}
      {basis ? <ComparableSales basis={basis} /> : null}

      {land != null && buildings != null && whole > 0 ? (
        <section aria-label="What the assessment is made of">
          <h3 className="value-head">Land and buildings</h3>
          <div className="value-split" aria-hidden="true">
            <span style={{ flexGrow: land }} />
            <span style={{ flexGrow: buildings }} />
          </div>
          <dl className="value-parts">
            <Stat label={`Land, ${Math.round((land / whole) * 100)}%`}>{usd(land)}</Stat>
            <Stat label={`Buildings, ${100 - Math.round((land / whole) * 100)}%`}>{usd(buildings)}</Stat>
          </dl>
        </section>
      ) : null}

      {income != null || cost != null ? (
        <section aria-label="Each month">
          <h3 className="value-head">Each month</h3>
          <dl className="value-parts">
            {income != null ? <Stat label="Income">{usd(income)}</Stat> : null}
            {cost != null ? <Stat label="Carrying cost">{usd(cost)}</Stat> : null}
            {income != null && cost != null ? <Stat label="Net">{usd(income - cost)}</Stat> : null}
          </dl>
        </section>
      ) : null}

      {earlier.length ? (
        <section aria-label="Earlier values">
          <h3 className="value-head">Earlier values</h3>
          <ul className="value-past">
            {earlier.map((value) => (
              <li key={value.id}>
                <span>{[monthYear(value.as_of), valueKind(value.kind)].filter(Boolean).join(" · ")}</span>
                <span className="num">{usd(value.value_usd)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {load.data && canWrite && !basis?.comparables?.length ? (
        <section aria-label="Find comparable sales">
          <h3 className="value-head">What would it sell for?</h3>
          <p className="muted">Your agent can weigh recorded sales nearby and save them here.</p>
          <CopyLine text={`Value ${row.name} from comparable sales, using FolioSteward's property-valuation playbook.`} label="Copy the request for your agent" />
        </section>
      ) : null}
      {row.address ? (
        <a className="value-look" href={zillowUrl(address)} target="_blank" rel="noopener noreferrer">
          See it on Zillow<ArrowUpRight size={15} strokeWidth={1.8} aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}
