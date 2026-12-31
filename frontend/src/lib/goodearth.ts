/** GoodEarth's page for one plot. It opens after sign-in, for the npub the plot belongs to. */
export function goodEarthPlotUrl(plotId: string): string {
  return `https://goodearth.tollbooth-dpyc.com/#/plots?block=${encodeURIComponent(plotId)}`;
}
