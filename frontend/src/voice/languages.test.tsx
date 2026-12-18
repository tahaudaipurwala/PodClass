import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { parseLanguages } from "../api/client";
import type { LanguageInfo } from "../api/types";
import { LanguageSelect, languageNote } from "./LanguageSelect";
import { FALLBACK_LANGUAGES, groupByRegion, speechLanguage, useLanguages } from "./languages";

const wire = [
  { code: "de", name: "German", native_name: "Deutsch", region: "Europe", rtl: false, speech: true, has_voice_pack: true, note: "" },
  { code: "mn", name: "Mongolian", native_name: "Монгол", region: "Asia", rtl: false, speech: false, has_voice_pack: false, note: "" },
  { code: "ar-eg", name: "Arabic (Egyptian)", native_name: "مصري", region: "Middle East and Africa", rtl: true, speech: true, has_voice_pack: true, note: "Standard Arabic voice." },
];

describe("language list", () => {
  it("parses the server's list and rejects a damaged one", () => {
    const parsed = parseLanguages({ languages: wire });
    expect(parsed.map((l) => l.code)).toEqual(["de", "mn", "ar-eg"]);
    expect(parsed[2]?.rtl).toBe(true);
    expect(() => parseLanguages({ languages: [{ code: 5 }] })).toThrow();
    expect(() => parseLanguages({})).toThrow();
  });

  it("maps Hinglish to Hindi voices and Egyptian to Arabic voices", () => {
    expect(speechLanguage("hinglish")).toBe("hi");
    expect(speechLanguage("ar-eg")).toBe("ar");
    expect(speechLanguage("de")).toBe("de");
  });

  it("groups by region in a fixed order", () => {
    const groups = groupByRegion(parseLanguages({ languages: wire }));
    expect(groups.map(([r]) => r)).toEqual(["Europe", "Asia", "Middle East and Africa"]);
  });

  it("marks text-only languages in the picker and says why", async () => {
    const list = parseLanguages({ languages: wire });
    const onChange = vi.fn();
    render(<LanguageSelect id="l" value="de" languages={list} onChange={onChange} />);
    expect(screen.getByRole("option", { name: /Mongolian.*text only on this server/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "German (Deutsch)" })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox"), "mn");
    expect(onChange).toHaveBeenCalledWith("mn");
    expect(languageNote(list[1])).toMatch(/no free Mongolian voice/);
    expect(languageNote(list[2])).toBe("Standard Arabic voice.");
    const missingPack: LanguageInfo = { ...list[0]!, speech: false };
    expect(languageNote(missingPack)).toMatch(/not installed.*setup-speech/);
  });

  it("falls back to the original three languages when the server cannot list them", async () => {
    const api = { getLanguages: () => Promise.reject(new Error("no such endpoint")) } as unknown as ApiClient;
    function Probe() {
      const { languages, loaded } = useLanguages(api);
      return <p>{loaded ? "loaded" : `fallback ${languages.length}`}</p>;
    }
    render(<Probe />);
    await waitFor(() => expect(screen.getByText(`fallback ${FALLBACK_LANGUAGES.length}`)).toBeInTheDocument());
  });
});
