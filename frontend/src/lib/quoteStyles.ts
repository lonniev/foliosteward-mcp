/**
 * How FolioSteward's loading quotes look. @tollbooth-dpyc/web's QuoteScroller
 * brings only the mechanics; the look is this site's.
 */

import type { QuoteScrollerClassNames } from "@tollbooth-dpyc/web/react";

export const quoteStyles: QuoteScrollerClassNames = {
  root: "folio-quotes",
  heading: "folio-quotes-heading",
  spinner: "folio-quotes-spinner",
  figure: "folio-quotes-figure",
  text: "folio-quotes-text",
  mark: "folio-quotes-mark",
  author: "folio-quotes-author",
};
