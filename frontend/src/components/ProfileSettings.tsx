import { resolveTheme } from "@tollbooth-dpyc/web";
import { TextSizeToggle, useTheme } from "@tollbooth-dpyc/web/react";

/** Theme and text size for the Profile menu. Text size comes from the shared web package. */
export function ProfileSettings() {
  const [theme, setTheme] = useTheme("system");
  const effective = resolveTheme(theme);
  return (
    <div className="profile-settings">
      <div className="kicker">Settings</div>
      <div className="profile-setting">
        <span>Theme</span>
        <div role="radiogroup" aria-label="Theme" className="theme-toggle theme-toggle-compact">
          {(["light", "dark"] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={effective === choice}
              aria-label={choice === "light" ? "Light" : "Dark"}
              className={effective === choice ? "chip chip-on" : "chip"}
              onClick={() => setTheme(choice)}
            >
              {choice === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
      </div>
      <div className="profile-setting">
        <span>Text size</span>
        <TextSizeToggle classNames={{ root: "text-size-toggle", chip: "chip", active: "chip chip-on" }} />
      </div>
    </div>
  );
}
