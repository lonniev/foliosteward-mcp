import type { WeatherFact } from "../lib/weatherFacts.ts";

/** Compact weather line: glyph plus rounded readings, not clickable chips. */
export function WeatherStrip({ facts }: { facts: WeatherFact[] }) {
  if (!facts.length) return null;
  const glyph = facts.find((fact) => fact.glyph)?.glyph ?? "🌡️";
  return (
    <div className="weather-strip" aria-label="Weather">
      <span className="weather-glyph" aria-hidden="true">{glyph}</span>
      {facts.map((fact) => (
        <span key={fact.key} className="weather-reading">
          <span className="kicker">{fact.label}</span>
          <span className="num">{fact.value}</span>
        </span>
      ))}
    </div>
  );
}
