export interface BoundaryCourse {
  course: number;
  bearing: string;
  azimuth: string;
  distance: string;
  note: string;
}

export interface ParsedBoundary {
  source: string;
  courses: BoundaryCourse[];
  perimeter: string;
  acreage: string;
  caveat: string;
}

const COURSE =
  /^\s*(\d+)\.\s+([NS]\s*\d+°[^,]*?(?:\([^)]*\))?)\s*,\s*([\d,]+(?:\.\d+)?)\s*(ft|feet|m|meters?)?\b(.*)$/i;

/** Parse numbered surveyor courses. The source text is always kept whole. */
export function parseBoundary(source: string): ParsedBoundary {
  const text = source.replace(/\r\n/g, "\n");
  const courses: BoundaryCourse[] = [];
  for (const line of text.split("\n")) {
    const match = line.match(COURSE);
    if (!match) continue;
    const rest = match[2].trim();
    const azimuth = rest.match(/azimuth\s*([\d.]+°?)/i)?.[1] ?? "";
    const bearing = rest.replace(/\(azimuth[^)]*\)/i, "").replace(/,\s*$/, "").trim();
    const unit = match[4] ? ` ${match[4]}` : " ft";
    courses.push({
      course: Number(match[1]),
      bearing,
      azimuth,
      distance: `${match[3]}${unit}`.replace(/\s+/g, " "),
      note: match[5].replace(/^[,;\s]+/, "").replace(/[;.\s]+$/, ""),
    });
  }
  const perimeter = text.match(/Perimeter[^\n]+/i)?.[0] ?? "";
  const acreage = text.match(/area\s+[\d.,]+\s*acres[^\n]*/i)?.[0] ?? text.match(/[\d.,]+\s*acres[^\n]*/i)?.[0] ?? "";
  const caveat = text.match(/Caveat:[^\n]+/i)?.[0] ?? "";
  return { source: text, courses, perimeter, acreage, caveat };
}
