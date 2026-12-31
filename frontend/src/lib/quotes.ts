/**
 * FolioSteward quotes for a wait: a kept house, a tended estate, and a
 * steward who looks after what the family holds. The scroller that shows
 * them is @tollbooth-dpyc/web's QuoteScroller. These are the site's own
 * set, inline so a loading screen never itself fails on a network hiccup.
 *
 * Every line is a well-known proverb, a public-domain author, or a line
 * already used on this site's residence card.
 */

import type { Quote } from "@tollbooth-dpyc/web";

export const QUOTES: ReadonlyArray<Quote> = [
  { text: "A house is a machine for living in.", author: "Le Corbusier" },
  { text: "The home should be the treasure chest of living.", author: "Le Corbusier" },
  { text: "The ornament of a house is the friends who frequent it.", author: "Ralph Waldo Emerson" },
  { text: "To be happy at home is the ultimate result of all ambition.", author: "Samuel Johnson" },
  { text: "East, west, home's best.", author: "English proverb" },
  { text: "A man's house is his castle.", author: "English proverb" },
  { text: "The eye of the master will do more work than both his hands.", author: "Benjamin Franklin" },
  { text: "A little neglect may breed great mischief.", author: "Benjamin Franklin" },
  { text: "Want of care does us more damage than want of knowledge.", author: "Benjamin Franklin" },
  { text: "Beware of little expenses; a small leak will sink a great ship.", author: "Benjamin Franklin" },
  { text: "It is easier to build two chimneys than to keep one in fuel.", author: "Benjamin Franklin" },
  { text: "Make no expense but to do good to others or yourself; i.e. waste nothing.", author: "Benjamin Franklin" },
  { text: "A stitch in time saves nine.", author: "English proverb" },
  { text: "Waste not, want not.", author: "English proverb" },
  { text: "Safe bind, safe find.", author: "English proverb" },
  { text: "Forewarned is forearmed.", author: "English proverb" },
  { text: "When the well is dry, they know the worth of water.", author: "Benjamin Franklin" },
  { text: "There is treasure to be desired and oil in the dwelling of the wise.", author: "Proverbs 21:20" },
  { text: "A prudent man foreseeth the evil, and hideth himself.", author: "Proverbs 22:3" },
  { text: "Keep thy heart with all diligence; for out of it are the issues of life.", author: "Proverbs 4:23" },
];
