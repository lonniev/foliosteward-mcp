/** Structured GoodEarth plot link. The id is never a free-text field. */
export function PlotChip({
  plotId,
  name,
}: {
  plotId: string;
  name?: string;
}) {
  if (!plotId) return null;
  return (
    <span className="plot-chip chip">
      {name || "Linked GoodEarth plot"}
    </span>
  );
}
