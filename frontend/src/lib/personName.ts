import { placeText } from "./places.ts";

const SUFFIX: Record<string, string> = { JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV" };
/** Two people, or a body that is not a person: the word order is left alone. */
const NOT_ONE_PERSON = /[&/]|\b(AND|LLC|LLP|LP|INC|CORP|CO|LTD|TRUST|TRUSTEES?|ESTATE|FAMILY|BANK|TOWN|CITY|STATE|OF|THE)\b/;
const ABBREVIATION = /\b(Llc|Llp|Lp|Ii|Iii|Iv)\b/g;

function suffixOf(word: string): string {
  return SUFFIX[word.replace(/\./g, "")] ?? "";
}

/**
 * A name as a person would write it. Public records shout, and put the surname first:
 * "DOE III JOHN Q" reads as "John Q. Doe III". A name with its own small letters is left alone,
 * and the words change places only when a comma, a suffix or a closing initial shows the surname leads.
 */
export function personText(value: string | null | undefined): string {
  const text = (value ?? "").trim().replace(/\s+/g, " ");
  if (!text || /\p{Ll}/u.test(text)) return text;
  if (NOT_ONE_PERSON.test(text)) return placeText(text).replace(ABBREVIATION, (word) => word.toUpperCase());

  const comma = text.indexOf(",");
  const words = text.replace(/,/g, " ").split(" ").filter(Boolean);
  const at = words.findIndex((word, index) => index > 0 && suffixOf(word));
  const suffix = at > 0 ? suffixOf(words[at]) : "";
  const names = words.filter((_, index) => index !== at);
  const lead = comma > 0
    ? text.slice(0, comma).split(" ").filter((word) => !suffixOf(word)).length
    : at > 0 && at < words.length - 1 ? at : 1;
  const surnameFirst = names.length > lead && (
    (comma > 0 && !(at === words.length - 1 && lead === names.length))
    || (at > 0 && at < words.length - 1)
    || (names.length > 2 && /^\p{L}\.?$/u.test(names[names.length - 1]))
  );
  const ordered = surnameFirst ? [...names.slice(lead), ...names.slice(0, lead)] : names;
  const written = ordered.map((word) => (/^\p{L}$/u.test(word) ? `${word}.` : word.length < 3 ? word[0] + word.slice(1).toLowerCase() : placeText(word)));
  return [...written, suffix].filter(Boolean).join(" ");
}
