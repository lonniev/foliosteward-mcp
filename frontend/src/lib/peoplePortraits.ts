/** Editorial portraits, used only as preview art: the ghosted Principal People gallery and the empty People page. */
export const PEOPLE_PORTRAITS = [
  "/images/person-principal.jpg",
  "/images/person-steward.jpg",
  "/images/person-counsel.jpg",
  "/images/person-cfo.jpg",
  "/images/person-grounds.jpg",
  "/images/person-family.jpg",
] as const;

export const PEOPLE_PORTRAIT_SIZE = 720;

/** The portrait an empty People page shows for each team. The empty id is "All". */
export const TEAM_PORTRAITS = {
  "": "/images/person-principal.jpg",
  crew: "/images/person-steward.jpg",
  family: "/images/person-family.jpg",
  advisors: "/images/person-counsel.jpg",
  craftsmen: "/images/person-grounds.jpg",
} as const;
