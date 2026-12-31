/** The shared wait: FolioSteward quotes, in this site's look, while a remote read is in flight. */

import { QuoteScroller } from "@tollbooth-dpyc/web/react";
import { QUOTES } from "../lib/quotes.ts";
import { quoteStyles } from "../lib/quoteStyles.ts";

export function LoadingQuotes({ heading }: { heading: string }) {
  return (
    <div className="folio-quotes-wrap" role="status" aria-live="polite" aria-label={heading}>
      <QuoteScroller quotes={QUOTES} heading={heading} spinner classNames={quoteStyles} />
    </div>
  );
}
