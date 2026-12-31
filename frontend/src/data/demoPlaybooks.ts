import type { Playbook } from "./folio.ts";

function demoBody(title: string, summary: string, steps: string[]): string {
  return [`# ${title}`, "", summary, "", ...steps.map((step, index) => `${index + 1}. ${step}`)].join("\n");
}

/** Stranger-facing Harness demo. Signed-in pages never import this catalog. */
export const DEMO_PLAYBOOKS: Playbook[] = [
  {
    id: "onboard",
    title: "Onboard a New Estate",
    summary: "Capture the folio, seats, and first care calendar.",
    steps: ["Name the principal and steward", "Register each asset class", "Load insurance and warranties", "Set spend thresholds"],
    body: demoBody(
      "Onboard a New Estate",
      "Capture the folio, seats, and first care calendar.",
      ["Name the principal and steward.", "Register each asset class.", "Load insurance and warranties.", "Set spend thresholds."],
    ),
  },
  {
    id: "renewal",
    title: "90-Day Renewal & Warranty Audit",
    summary: "Surface every cover that expires inside ninety days.",
    steps: ["List renewals by days remaining", "Match each cover to an asset", "Flag amounts above the steward cap", "Queue Watch consent where needed"],
    body: demoBody(
      "90-Day Renewal & Warranty Audit",
      "Surface every cover that expires inside ninety days.",
      [
        "List renewals by days remaining.",
        "Match each cover to an asset.",
        "Flag amounts above the steward cap.",
        "Queue Watch consent where needed.",
      ],
    ),
  },
  {
    id: "grounds",
    title: "Seasonal Grounds Walkthrough",
    summary: "Walk manor, links, and mews against the season card.",
    steps: ["Open the seasonal queue", "Assign grounds and mews tasks", "Record findings", "Roll unfinished work forward"],
    body: demoBody(
      "Seasonal Grounds Walkthrough",
      "Walk manor, links, and mews against the season card.",
      ["Open the seasonal queue.", "Assign grounds and mews tasks.", "Record findings.", "Roll unfinished work forward."],
    ),
  },
  {
    id: "artisan",
    title: "Dispatch Vetted Artisan via CommissionMarket",
    summary: "Invite a known specialist and hold Lightning escrow.",
    steps: ["Pick a vetted specialist", "Draft the milestone", "Hold escrow", "Release on signed completion"],
    body: demoBody(
      "Dispatch Vetted Artisan via CommissionMarket",
      "Invite a known specialist and hold Lightning escrow.",
      [
        "Pick a vetted specialist.",
        "Draft the milestone.",
        "Hold escrow.",
        "Release on signed completion.",
      ],
    ),
  },
];
