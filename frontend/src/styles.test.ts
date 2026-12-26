import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// WCAG contrast of the design tokens in styles.css, in light and dark mode. axe checks the text it can see on a
// page; this also covers control borders (1.4.11) and the focus ring, which it does not.
const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1] as string] = m[2] as string;
  return out;
}
const light = tokens(css.slice(css.indexOf(":root"), css.indexOf("@media (prefers-color-scheme: dark)")));
const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
const dark = { ...light, ...tokens(css.slice(darkStart, css.indexOf("}", css.indexOf(":root", darkStart)))) };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const PAIRS: Array<[string, string, number, string]> = [
  ["text", "bg", 4.5, "body text"],
  ["text", "card", 4.5, "text on cards"],
  ["muted", "bg", 4.5, "secondary text"],
  ["muted", "card", 4.5, "secondary text on cards"],
  ["accent-text", "accent", 4.5, "primary button label"],
  ["error", "card", 4.5, "error text"],
  ["error", "bg", 4.5, "error text on page"],
  ["warn", "card", 4.5, "warning text"],
  ["accent", "bg", 3, "focus ring on page"],
  ["accent", "card", 3, "focus ring on cards"],
  ["link", "card", 4.5, "link text on cards"],
  ["link", "bg", 4.5, "link text on page"],
  ["control-border", "bg", 3, "control edge on page"],
  ["control-border", "card", 3, "control edge on cards"],
];

describe.each([
  ["light", light],
  ["dark", dark],
])("%s colours", (_name, t) => {
  it.each(PAIRS)("%s on %s is at least %s:1 (%s)", (fg, bg, need) => {
    expect(t[fg], `token --${fg}`).toBeDefined();
    expect(t[bg], `token --${bg}`).toBeDefined();
    expect(ratio(t[fg] as string, t[bg] as string)).toBeGreaterThanOrEqual(need);
  });
});
