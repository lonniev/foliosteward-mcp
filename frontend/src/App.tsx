import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell, TourProvider, useAppShell, useT } from "@tollbooth-dpyc/web/react";
import { useMemo, type ReactNode } from "react";
import { OfficeProvider } from "./office.tsx";
import { LensProvider } from "./lens.tsx";
import Header from "./components/Header.tsx";
import Folio from "./pages/Folio.tsx";
import People from "./pages/People.tsx";
import Harness from "./pages/Harness.tsx";
import Decisions from "./pages/Decisions.tsx";
import Reporting from "./pages/Reporting.tsx";
import Vault from "./pages/Vault.tsx";
import Sources from "./pages/Sources.tsx";
import Integrations from "./pages/Integrations.tsx";
import Tollbooth from "./pages/Tollbooth.tsx";
import Welcome from "./pages/Welcome.tsx";
import SignIn from "./pages/SignIn.tsx";
import Profile from "./pages/Profile.tsx";
import { FOLIO_NS } from "./i18n/register.ts";
import { tours } from "./lib/tours.ts";

function Guard({ children }: { children: ReactNode }) {
  const { session } = useAppShell();
  return session.signedIn ? children : <Navigate to="/" replace />;
}

function Site() {
  const { session, gate } = useAppShell();
  return (
    <BrowserRouter>
      <OfficeProvider>
        <LensProvider>
        <Header />
        <main style={{ flex: 1, backgroundColor: "var(--page)", color: "var(--ink)" }}>
          <Routes>
            <Route index element={session.signedIn ? <Folio /> : <Welcome />} />
            <Route
              path="folio"
              element={
                <Guard>
                  <Folio />
                </Guard>
              }
            />
            <Route
              path="folio/:section"
              element={
                <Guard>
                  <Folio />
                </Guard>
              }
            />
            <Route path="welcome" element={<Welcome />} />
            <Route
              path="signin"
              element={session.signedIn ? <Navigate to="/" replace /> : <SignIn gate={gate} />}
            />
            <Route path="steward" element={<Guard><Navigate to="/?lens=steward" replace /></Guard>} />
            <Route
              path="people"
              element={
                <Guard>
                  <People />
                </Guard>
              }
            />
            <Route path="rolodex" element={<Navigate to="/people" replace />} />
            <Route
              path="reporting"
              element={
                <Guard>
                  <Reporting />
                </Guard>
              }
            />
            <Route
              path="vault"
              element={
                <Guard>
                  <Vault />
                </Guard>
              }
            />
            <Route
              path="deadlines"
              element={
                <Guard>
                  <Navigate to="/reporting?report=deadlines" replace />
                </Guard>
              }
            />
            <Route
              path="sources"
              element={
                <Guard>
                  <Sources />
                </Guard>
              }
            />
            <Route
              path="decisions"
              element={
                <Guard>
                  <Decisions />
                </Guard>
              }
            />
            <Route path="harness" element={<Harness />} />
            <Route
              path="integrations"
              element={
                <Guard>
                  <Integrations />
                </Guard>
              }
            />
            <Route
              path="tollbooth"
              element={
                <Guard>
                  <Tollbooth />
                </Guard>
              }
            />
            <Route
              path="profile"
              element={
                <Guard>
                  <Profile />
                </Guard>
              }
            />
            <Route path="overview" element={<Navigate to="/tollbooth" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <footer className="site-footer">
          FolioSteward v{__APP_VERSION__} · {__BUILD_COMMIT__}
        </footer>
        </LensProvider>
      </OfficeProvider>
    </BrowserRouter>
  );
}

export default function App() {
  const t = useT(FOLIO_NS);
  const shown = useMemo(() => tours(t), [t]);
  return (
    <TourProvider tours={shown}>
      <AppShell
        theme="system"
        signedOut={() => <Site />}
        gateOptions={{
          welcome: t("signin.welcome"),
        }}
      >
        {() => <Site />}
      </AppShell>
    </TourProvider>
  );
}
