import { accountTour, signInTour, walletTour, type Tour, type TourStep } from "@tollbooth-dpyc/web";
import type { FolioKey } from "../i18n/en.ts";

/** What each page's tour points at, in order. Each name is a `data-tour` on the page, and the words are under `tour.<name>`. */
export const PAGES = {
  assets: ["shell.lens", "shell.office", "folio.sections", "assets.find", "assets.gallery"],
  workbench: ["workbench.find", "workbench.add", "workbench.list"],
  schedule: ["schedule.dates", "schedule.filters", "schedule.views", "schedule.calendar", "schedule.day"],
  tasks: ["tasks.add", "tasks.status", "tasks.list"],
  sops: ["sops.list", "sops.add", "sops.act"],
  budgets: ["budgets.year", "budgets.add"],
  commissions: ["commissions.about", "commissions.add"],
  people: ["people.teams", "people.add", "people.gallery", "people.list"],
  decisions: ["decisions.add", "decisions.status", "decisions.list"],
  reporting: ["reporting.reports", "reporting.fields", "reporting.prompt"],
  vault: ["vault.find", "vault.add", "vault.list"],
  sources: ["sources.where", "sources.list"],
  integrations: ["integrations.services"],
  harness: ["harness.connect", "harness.choose", "harness.say"],
} as const;

/** Steps whose words sit better above what they point at. */
const ABOVE = new Set(["assets.gallery", "people.gallery", "schedule.calendar", "schedule.day", "harness.choose", "harness.say", "account.tutorial"]);

/** The row of cards is drawn by the shared package, which gives it no name of its own. */
const cards = () => document.querySelector(".trophy-carousel");

/** A table's headings; the first of them alone where the table is wider than the screen, so it is not scrolled sideways. */
function headings(name: string) {
  return () => {
    const head = document.querySelector(`thead[data-tour="${name}"]`);
    return head && head.getBoundingClientRect().width > window.innerWidth ? head.querySelector("th") : head;
  };
}

function find(name: string): TourStep["target"] {
  if (name.endsWith(".gallery")) return cards;
  return name.endsWith(".list") && name !== "sops.list" ? headings(name) : name;
}

/** Every tour, in the language `t` speaks: build them again when the language changes. */
export function tours(t: (key: FolioKey) => string): Record<string, Tour> {
  const step = (target: string): TourStep => ({
    target: find(target),
    title: t(`tour.${target}.title` as FolioKey),
    says: t(`tour.${target}.says` as FolioKey),
    ...(ABOVE.has(target) ? { side: "top" as const } : {}),
  });
  return {
    signin: signInTour(),
    wallet: walletTour(),
    account: accountTour("account", [step("account.tutorial")]),
    ...Object.fromEntries(Object.entries(PAGES).map(([page, targets]) => [page, { page, steps: targets.map(step) }])),
  };
}
