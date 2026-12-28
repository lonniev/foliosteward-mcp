import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell, useAppShell } from "@tollbooth-dpyc/web/react";
import { OfficeProvider } from "./office.tsx";
import Header from "./components/Header.tsx";
import Principal from "./pages/Principal.tsx";
import Steward from "./pages/Steward.tsx";
import Rolodex from "./pages/Rolodex.tsx";
import Harness from "./pages/Harness.tsx";
import Decisions from "./pages/Decisions.tsx";
import Tollbooth from "./pages/Tollbooth.tsx";

function Banner() {
  const { session } = useAppShell();
  return (
    <div className="sample-banner" style={{ padding: "0.35rem 1rem", textAlign: "center" }}>
      {session.signedIn
        ? "Live FolioSteward MCP · Neon folio for this npub"
        : "Illustrative sample data · sign in with NpubGate for the live folio"}
    </div>
  );
}

function Site() {
  return (
    <OfficeProvider>
    <BrowserRouter>
      <Header />
      <Banner />
      <main style={{ flex: 1, backgroundColor: "var(--page)", color: "var(--ink)" }}>
        <Routes>
          <Route index element={<Principal />} />
          <Route path="steward" element={<Steward />} />
          <Route path="rolodex" element={<Rolodex />} />
          <Route path="decisions" element={<Decisions />} />
          <Route path="harness" element={<Harness />} />
          <Route path="tollbooth" element={<Tollbooth />} />
          <Route path="overview" element={<Navigate to="/tollbooth" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="site-footer" style={{ padding: "0.8rem 1rem", textAlign: "center", fontSize: "0.75rem" }}>
        FolioSteward v{__APP_VERSION__} · {__BUILD_COMMIT__}
      </footer>
    </BrowserRouter>
    </OfficeProvider>
  );
}

export default function App() {
  return (
    <AppShell
      theme="light"
      debug={false}
      signedOut={() => <Site />}
      gateOptions={{
        welcome: "Sign in with your npub when you want live Tollbooth credits. Sample exploration stays open.",
        steps: false,
        links: false,
      }}
    >
      {() => <Site />}
    </AppShell>
  );
}
