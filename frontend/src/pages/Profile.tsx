import { AccountPage, useAppShell } from "@tollbooth-dpyc/web/react";

export default function Profile() {
  const { session, status } = useAppShell();
  return (
    <div className="page">
      <AccountPage
        npub={session.npub}
        heading={null}
        theme={{
          themes: ["light", "dark"],
          fallback: "system",
          classNames: { chip: "chip", active: "chip chip-on" },
        }}
        timezone={{ classNames: { select: "field" } }}
        usage={{
          classNames: {
            root: "card account-card",
            header: "meta-row",
            heading: "display",
            chip: "chip",
            figures: "stat-grid",
            value: "num",
            label: "kicker",
            subheading: "display",
            list: "stack",
            row: "meta-row",
          },
        }}
        build={{
          status,
          frontend: {
            version: __APP_VERSION__,
            commit: __BUILD_COMMIT__,
            builtAt: __BUILD_TIME__,
            source: "https://github.com/lonniev/foliosteward-mcp",
          },
          classNames: {
            root: "card account-card",
            heading: "display",
            intro: "muted",
            row: "meta-row",
            label: "muted",
            value: "mono",
            link: "linkish",
          },
        }}
        onSignOut={session.signOut}
        signOutLabel="Sign out"
        classNames={{
          root: "account",
          group: "account-group",
          groupSummary: "account-group-title display",
          section: "card account-card",
          sectionHeading: "display",
          sectionIntro: "muted",
          sectionNote: "muted",
          actions: "card account-card nav-row",
          signOut: "chip",
        }}
      />
    </div>
  );
}
