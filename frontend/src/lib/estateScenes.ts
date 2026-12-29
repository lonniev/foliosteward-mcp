/** Cotswold estate photographs already served for the Principal gallery. */
export const ESTATE_SCENES = {
  manor: "/images/houses.jpg",
  yacht: "/images/yachts.jpg",
  jet: "/images/planes.jpg",
  coach: "/images/autos.jpg",
  oak: "/images/golf.jpg",
  falconer: "/images/falconry.jpg",
} as const;

export type EstateScene = keyof typeof ESTATE_SCENES;
