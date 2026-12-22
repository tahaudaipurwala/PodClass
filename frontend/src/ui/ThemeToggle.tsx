import { useEffect, useState } from "react";
import { Icon } from "./Icon";

type Theme = "auto" | "light" | "dark";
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

/** Light, dark, or follow the device. The choice is remembered in this browser only. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => applyTheme(theme), [theme]);
  const next: Theme = theme === "auto" ? "light" : theme === "light" ? "dark" : "auto";
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={() => {
        setTheme(next);
        try {
          if (next === "auto") window.localStorage.removeItem(KEY);
          else window.localStorage.setItem(KEY, next);
        } catch {
          /* the choice just is not remembered */
        }
      }}
    >
      <Icon name={theme === "dark" ? "moon" : "sun"} size={18} />
      <span>Theme: {theme === "auto" ? "same as device" : theme}</span>
    </button>
  );
}
