import type { ReactNode } from "react";
import { useFolioTour } from "../lib/useFolioTour.ts";

export default function SignIn({ gate }: { gate: ReactNode }) {
  useFolioTour("signin");
  return (
    <div className="page">
      <div className="card" style={{ padding: "1rem 0.4rem 1.2rem" }}>
        {gate}
      </div>
    </div>
  );
}
