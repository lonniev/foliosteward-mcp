import { PeerConnect } from "./PeerConnect.tsx";

/** Why CommissionMarket's part of a list is missing, and the way to put it right. */
export function MarketFault({ code, onConnected }: { code?: string; onConnected: () => void }) {
  if (!code) return null;
  if (code !== "taskbooth_connect") {
    return <p className="muted">CommissionMarket could not be read just now, so this is what the folio has on file.</p>;
  }
  return (
    <div className="nav-row wrap-row">
      <span className="muted">Connect TaskBooth, which keeps CommissionMarket’s records, to see how each one stands.</span>
      <PeerConnect peer="taskbooth" onConnected={onConnected} />
    </div>
  );
}
