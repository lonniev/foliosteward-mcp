/**
 * Weather glyphs from GoodEarth (`lonniev/goodearth-mcp`): Unicode emoji from
 * the WMO table in `src/goodearth_mcp/almanac.py`, drawn with the platform
 * emoji font the same way GoodEarth's Almanac does (`day.sky.emoji`).
 */

const CONDITION: Record<string, string> = {
  clear: "☀️",
  sunny: "☀️",
  "mainly clear": "🌤️",
  "partly cloudy": "⛅",
  overcast: "☁️",
  cloudy: "☁️",
  fog: "🌫️",
  rain: "🌧️",
  drizzle: "🌦️",
  snow: "🌨️",
  thunderstorm: "⛈️",
  wind: "🌬️",
};

export function weatherGlyph(conditions?: string, temperatureC?: number | null): string {
  const key = (conditions || "").trim().toLowerCase();
  if (key && CONDITION[key]) return CONDITION[key];
  for (const [name, glyph] of Object.entries(CONDITION)) {
    if (key.includes(name)) return glyph;
  }
  if (temperatureC != null && Number.isFinite(temperatureC)) {
    if (temperatureC <= 0) return "❄️";
    if (temperatureC >= 28) return "☀️";
  }
  return "🌡️";
}

export function windGlyph(speedMps?: number | null): string {
  if (speedMps == null || !Number.isFinite(speedMps)) return "🌬️";
  const mph = speedMps / 0.44704;
  if (mph < 4) return "🍃";
  if (mph < 13) return "🍃";
  if (mph < 25) return "🌬️";
  if (mph < 39) return "💨";
  return "🌪️";
}
