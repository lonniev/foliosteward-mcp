import type { AssetIdentifier } from "../lib/mcp.ts";

const KINDS: [string, string][] = [
  ["vin", "VIN"],
  ["hin", "Hull number"],
  ["tail_number", "Tail number"],
  ["imo_number", "IMO number"],
  ["serial_number", "Serial number"],
  ["registration", "Registration"],
  ["other", "Other"],
];

/** What tells this asset from every other, such as a VIN. */
export function IdentifierInput({ value, onChange }: { value: AssetIdentifier[]; onChange: (next: AssetIdentifier[]) => void }) {
  function change(index: number, next: Partial<AssetIdentifier>) {
    onChange(value.map((row, i) => (i === index ? { ...row, ...next } : row)));
  }
  return (
    <fieldset className="form-span identifier-input">
      <legend>Identifiers</legend>
      {value.map((row, index) => (
        <div key={index} className="identifier-row">
          <select className="field" aria-label={`Identifier ${index + 1} type`} value={row.kind} onChange={(e) => change(index, { kind: e.target.value })}>
            {KINDS.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select>
          <input
            className="field num"
            aria-label={`Identifier ${index + 1}`}
            value={row.value}
            maxLength={60}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => change(index, { value: e.target.value })}
          />
          <button type="button" className="chip" aria-label={`Remove identifier ${index + 1}`} onClick={() => onChange(value.filter((_, i) => i !== index))}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="chip" onClick={() => onChange([...value, { kind: "vin", value: "" }])}>
        Add identifier
      </button>
    </fieldset>
  );
}
