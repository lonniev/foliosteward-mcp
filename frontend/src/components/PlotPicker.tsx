import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { listGoodEarthPlots } from "../lib/mcp.ts";
import { PlotChip } from "./PlotChip.tsx";

export function PlotPicker({
  officeId,
  value,
  onChange,
}: {
  officeId: string;
  value: string;
  onChange: (plotId: string) => void;
}) {
  const plots = useFolioLoad(Boolean(officeId), `plots:${officeId}`, () => listGoodEarthPlots(officeId, 50, 0), "GoodEarth plots could not be listed.");
  const rows = (plots.data?.rows ?? []).filter((row) => row.block_id);
  const known = rows.some((row) => row.block_id === value);

  return (
    <div className="stack">
      {value ? <PlotChip plotId={value} name={rows.find((row) => row.block_id === value)?.name} /> : null}
      {plots.failed ? <p className="muted">GoodEarth is not available. Try later.</p> : null}
      <select
        className="field"
        data-field="goodearth_plot_id"
        aria-label="GoodEarth plot"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">No plot</option>
        {rows.map((row) => (
          <option key={row.block_id} value={row.block_id}>
            {row.name || row.block_id}
          </option>
        ))}
        {value && !known ? <option value={value}>{value}</option> : null}
      </select>
    </div>
  );
}
