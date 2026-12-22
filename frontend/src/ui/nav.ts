import { libraryHash, sessionsHash, studioHash } from "../router";
import type { IconName } from "./Icon";

export interface NavItem {
  key: string;
  href: string;
  /** Full name (what a screen reader says). */
  label: string;
  /** Short text for the phone tab bar; always part of the full name. */
  short: string;
  icon: IconName;
}

export const PRIMARY: NavItem[] = [
  { key: "lesson", href: "#", label: "Lesson", short: "Lesson", icon: "lesson" },
  { key: "podcasts", href: studioHash, label: "Podcast studio", short: "Podcast", icon: "podcast" },
  { key: "library", href: libraryHash, label: "Library", short: "Library", icon: "library" },
  { key: "live", href: "#/live", label: "Live call", short: "Live", icon: "live" },
];

export const MORE: NavItem[] = [
  { key: "sessions", href: sessionsHash, label: "Long session", short: "Long session", icon: "session" },
  { key: "review", href: "#/review", label: "Review", short: "Review", icon: "review" },
  { key: "plan", href: "#/plan", label: "Planner", short: "Planner", icon: "plan" },
  { key: "agent", href: "#/agent", label: "Agent", short: "Agent", icon: "agent" },
  { key: "claims", href: "#/claims", label: "Check claims", short: "Check claims", icon: "claims" },
  { key: "my-voice", href: "#/my-voice", label: "My voice", short: "My voice", icon: "voice" },
  { key: "settings", href: "#/settings", label: "Settings", short: "Settings", icon: "settings" },
];
