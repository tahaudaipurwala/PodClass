import { useEffect, useState } from "react";
import { Icon, type IconName } from "./Icon";

export type Theme = "auto" | "light" | "dark";
const KEY = "podclass.theme";

export function readTheme(): Theme {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

const CHOICES: { value: Theme; label: string; icon: IconName }[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "auto", label: "Device", icon: "auto" },
  { value: "dark", label: "Dark", icon: "moon" },
];

/**
 * Three clear choices instead of one button that cycles: "Light", "Device" (follow the computer's setting) and "Dark".
 * The choice is remembered in this browser only.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => applyTheme(theme), [theme]);
  const choose = (next: Theme) => {
    setTheme(next);
    try {
      if (next === "auto") window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, next);
    } catch {
      /* the choice just is not remembered */
    }
  };
  return (
    <div className="theme-toggle" role="group" aria-label="Theme">
      {CHOICES.map((c) => (
        <button key={c.value} type="button" className="theme-opt" aria-pressed={theme === c.value} title={c.value === "auto" ? "Same as this device" : c.label} onClick={() => choose(c.value)}>
          <Icon name={c.icon} size={16} />
          <span>{c.label}</span>
        </button>
      ))}
    </div>
  );
}
