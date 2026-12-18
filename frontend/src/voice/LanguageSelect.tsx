import type { LanguageInfo } from "../api/types";
import { groupByRegion } from "./languages";

export interface LanguageSelectProps {
  id: string;
  value: string;
  languages: readonly LanguageInfo[];
  onChange: (code: string) => void;
  disabled?: boolean;
}

/** One language picker for every form: grouped by region, and honest about which can be spoken. */
export function LanguageSelect({ id, value, languages, onChange, disabled = false }: LanguageSelectProps) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
      {groupByRegion(languages).map(([region, list]) => (
        <optgroup key={region} label={region}>
          {list.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
              {l.native_name !== l.name ? ` (${l.native_name})` : ""}
              {l.speech ? "" : " — text only on this server"}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** A one-line, honest note for the chosen language: whether it will be read aloud, and any caveat. */
export function languageNote(info: LanguageInfo | undefined): string {
  if (info === undefined) return "";
  const parts: string[] = [];
  if (!info.speech) {
    parts.push(
      info.has_voice_pack
        ? `${info.name} voices are not installed on this server, so you get the lesson as text. Run scripts/setup-speech.ps1 to add them.`
        : `There is no free ${info.name} voice yet, so you get the lesson as text (and it can still be read by your device's own reader).`,
    );
  }
  if (info.note !== "") parts.push(info.note);
  return parts.join(" ");
}
