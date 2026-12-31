import { expect, it } from "vitest";
import { personText } from "./personName.ts";

it.each([
  ["DOE III JOHN Q", "John Q. Doe III"],
  ["DOE JOHN Q", "John Q. Doe"],
  ["DOE, JOHN", "John Doe"],
  ["VAN DYKE JR, MARY ANN", "Mary Ann Van Dyke Jr."],
  ["JOHN DOE", "John Doe"],
  ["JOHN DOE, JR", "John Doe Jr."],
  ["JOHN Q DOE III", "John Q. Doe III"],
  ["DOE JOHN Q & JANE R", "Doe John Q & Jane R"],
  ["ELM STREET HOLDINGS LLC", "Elm Street Holdings LLC"],
  ["Eleanor and James", "Eleanor and James"],
  ["McLean", "McLean"],
  [undefined, ""],
])("writes %s as %s", (given, want) => expect(personText(given)).toBe(want));
