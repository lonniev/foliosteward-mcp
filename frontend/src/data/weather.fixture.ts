/** Sample answers in the shapes FieldData's `current` and GoodEarth's `almanac` send. For tests only. */
import type { WeatherReading } from "../lib/mcp.ts";

const at = "2027-01-01T21:50:00Z";
const reading = (sensor_kind: string, quantity: number, unit: string, channel: number | null = null, channel_name: string | null = null): WeatherReading =>
  ({ sensor_kind, quantity, unit, channel, channel_name, observed_at: at });

export const STATION: WeatherReading[] = [
  reading("soil_moisture", 44, "%", 2),
  reading("air_temperature", -7.8, "°C"),
  reading("relative_humidity", 71, "%"),
  reading("wind_speed", 1.8, "m/s"),
  reading("wind_direction", 315, "deg"),
  reading("pressure", 1025.1, "hPa"),
  reading("rain_total", 2.5, "mm"),
  reading("rain_rate", 0, "mm/h"),
  reading("solar_radiation", 210, "W/m²"),
  reading("uv_index", 1, "index"),
  reading("soil_moisture", 38, "%", 1),
  reading("soil_temperature", 0.6, "°C", 1, "Orchard"),
];

const SKIES = {
  sun: { label: "Clear", emoji: "☀️" }, part: { label: "Partly cloudy", emoji: "⛅" }, cloud: { label: "Overcast", emoji: "☁️" },
  snow: { label: "Snow", emoji: "🌨️" }, rain: { label: "Rain", emoji: "🌧️" },
};
const DAYS: [keyof typeof SKIES, number, number, number, number][] = [
  ["part", 24, 9, 20, 0], ["snow", 28, 15, 80, 0.31], ["cloud", 31, 19, 30, 0.02], ["sun", 22, 4, 0, 0], ["sun", 19, -2, 0, 0],
  ["part", 26, 7, 10, 0], ["snow", 30, 18, 70, 0.22], ["rain", 38, 27, 85, 0.44], ["rain", 41, 30, 60, 0.18], ["cloud", 34, 22, 25, 0],
  ["part", 29, 14, 10, 0], ["sun", 25, 8, 0, 0], ["part", 27, 11, 15, 0], ["snow", 29, 17, 55, 0.12],
];
const upcoming = DAYS.map(([sky, high_f, low_f, precip_chance_pct, precip_in], i) => ({
  date: `2027-01-${String(i + 1).padStart(2, "0")}`,
  sky: SKIES[sky], high_f, low_f, precip_chance_pct, precip_in, humidity_pct: 78,
  wind: { from: "NW", arrow: "↘", emoji: "🍃", strength: "light", speed_mph: 12 },
}));

export const ALMANAC: Record<string, unknown> = {
  success: true,
  as_of: "2027-01-01",
  conditions: { ...upcoming[0], sunrise: "2027-01-01T07:27", sunset: "2027-01-01T16:25", daylight_hours: 8.97 },
  upcoming,
  measures: { temp_max: { normal_today: { min: 12, mean: 30, max: 45 } } },
  sun: { daylight_change_min_per_day: 0.9 },
  moon: { name: "Last quarter", illumination: 0.41, next_full: "2027-01-22" },
  pressure: { level: "unsettled", tendency: { words: "rising slowly" }, reason: "Pressure falls 3.4 hPa in three hours by Sat 2 PM." },
};
