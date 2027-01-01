/**
 * The town this device is in, such as "Panton, Vermont" or "Lyon, France".
 *
 * BigDataCloud's free lookup is only for a device naming its own position as it
 * reads it, so never call this with a saved position or someone else's.
 * https://www.bigdatacloud.com/support/fair-use-policy-for-free-client-side-reverse-geocoding-api
 */

const LOOKUP = "https://api.bigdatacloud.net/data/reverse-geocode-client";

interface Found {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryCode?: string;
}

/** Blank when the town cannot be found. A missing name never stops someone sharing. */
export async function townAt(lat: number, lon: number): Promise<string> {
  try {
    const query = new URLSearchParams({ latitude: String(lat), longitude: String(lon), localityLanguage: "en" });
    const answer = await fetch(`${LOOKUP}?${query}`, { signal: AbortSignal.timeout(6_000), referrerPolicy: "origin" });
    if (!answer.ok) return "";
    const found = (await answer.json()) as Found;
    const country = found.countryCode || "";
    // Americans and Canadians say the state or province; elsewhere the country says more.
    const region = country === "US" || country === "CA"
      ? found.principalSubdivision
      : country && new Intl.DisplayNames(["en"], { type: "region" }).of(country);
    return [...new Set([found.city || found.locality, region].filter(Boolean))].join(", ");
  } catch {
    return "";
  }
}
