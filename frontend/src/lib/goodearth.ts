const SITE = "https://goodearth.tollbooth-dpyc.com";

/** GoodEarth's page for one plot. It opens after sign-in, for the npub the plot belongs to. */
export function goodEarthPlotUrl(plotId: string): string {
  return `${SITE}/#/plots?block=${encodeURIComponent(plotId)}`;
}

/** GoodEarth's weather page for one plot: the station, the fortnight, and the season. */
export function goodEarthWeatherUrl(plotId: string): string {
  return `${SITE}/#/almanac?block=${encodeURIComponent(plotId)}`;
}

/** Where a GoodEarth balance is topped up. */
export const GOODEARTH_ACCOUNT_URL = `${SITE}/#/account`;
