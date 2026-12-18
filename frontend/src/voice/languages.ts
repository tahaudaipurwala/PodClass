import { useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import type { LanguageInfo } from "../api/types";

/** What the form offers when the server cannot list languages (an older server): the original three. */
export const FALLBACK_LANGUAGES: readonly LanguageInfo[] = [
  { code: "en", name: "English", native_name: "English", region: "Europe", rtl: false, speech: true, has_voice_pack: true, note: "" },
  { code: "hi", name: "Hindi", native_name: "हिन्दी", region: "Asia", rtl: false, speech: true, has_voice_pack: true, note: "" },
  {
    code: "hinglish",
    name: "Hinglish (Hindi in English letters)",
    native_name: "Hinglish",
    region: "Asia",
    rtl: false,
    speech: true,
    has_voice_pack: true,
    note: "Shown in English letters, spoken by a Hindi voice.",
  },
];

/** The voice language used for a lesson language (Hinglish is spoken by Hindi voices, Egyptian by Arabic). */
export function speechLanguage(code: string): string {
  if (code === "hinglish") return "hi";
  if (code === "ar-eg") return "ar";
  return code;
}

/** Loads the server's language list once; `loaded` is false while waiting or when the server is older. */
export function useLanguages(api: ApiClient): { languages: readonly LanguageInfo[]; loaded: boolean } {
  const [state, setState] = useState<{ languages: readonly LanguageInfo[]; loaded: boolean }>({
    languages: FALLBACK_LANGUAGES,
    loaded: false,
  });
  useEffect(() => {
    const abort = new AbortController();
    // Promise.resolve().then: an older server or test double without the call just keeps the fallback list.
    Promise.resolve()
      .then(() => api.getLanguages(abort.signal))
      .then((languages) => setState({ languages, loaded: true }))
      .catch(() => undefined);
    return () => abort.abort();
  }, [api]);
  return state;
}

/** Groups for the picker, in the order Europe, Asia, Middle East and Africa. */
export function groupByRegion(languages: readonly LanguageInfo[]): Array<[string, LanguageInfo[]]> {
  const order = ["Europe", "Asia", "Middle East and Africa"];
  const groups = new Map<string, LanguageInfo[]>();
  for (const l of languages) groups.set(l.region, [...(groups.get(l.region) ?? []), l]);
  return [...groups.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
}
