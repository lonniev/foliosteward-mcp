import { useEffect } from "react";
import { Wallet, useBalance } from "@tollbooth-dpyc/web/react";
import { FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PendingInvoice } from "../components/PendingInvoice.tsx";
import { classifyFolioFault, FOLIO_UNREACHABLE, humanError } from "../lib/mcp.ts";
import { decorateTile } from "../lib/tiles.tsx";
import { useFolioTour } from "../lib/useFolioTour.ts";

function rewriteWalletErrors(root: ParentNode) {
  root.querySelectorAll(".tb-wallet-error").forEach((node) => {
    const text = node.textContent ?? "";
    const friendly = humanError(text.replace(/^The balance could not be read:\s*/i, ""));
    if (friendly === FOLIO_UNREACHABLE || /streamable http|foliosteward_|preview: horizon|\{/i.test(text)) {
      node.textContent = FOLIO_UNREACHABLE;
    }
  });
}

export default function Tollbooth() {
  const { error, refresh } = useBalance({ fresh: true });
  useFolioTour("wallet", !error);

  useEffect(() => {
    const root = document.querySelector(".tb-wallet") ?? document.body;
    rewriteWalletErrors(root);
    const observer = new MutationObserver(() => rewriteWalletErrors(root));
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [error]);

  return (
    <div className="page stack">
      <PageHeader title="Tollbooth" />
      {error ? <FolioNotice fault={classifyFolioFault(new Error(error))} onRetry={() => void refresh()} /> : null}
      <PendingInvoice />
      <div className={error ? "wallet-hide-raw-error" : undefined}>
        <Wallet decorateTile={decorateTile} />
      </div>
    </div>
  );
}
