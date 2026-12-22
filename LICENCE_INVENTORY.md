# PodClass Licence Inventory

Every piece of third-party software, model, voice and service PodClass depends on, with its licence and what that licence requires of us. **Nothing is added to the project until it has a row here.**

*Checked: 4 December 2026.* Software licences were confirmed by fetching each project's own `LICENSE`/`COPYING` file from its official GitHub repository and identifying the licence from the text. Rows marked **(page)** were confirmed from an official web page instead (see TECHNOLOGY_COMPARISON.md sources). **This is an engineering summary, not legal advice.**

PodClass's own code is **MIT** ([LICENSE](LICENSE)).

---

## 1. Licence Policy

| Category | Licences | Rule |
| :--- | :--- | :--- |
| ✅ **Permissive**: use freely | MIT, BSD-2/3-Clause, Apache-2.0, ISC, BSL-1.0, Zlib, public domain | Keep copyright notices; for Apache-2.0 also keep `NOTICE` files and state changes |
| ⚠️ **Weak copyleft** | LGPL, MPL-2.0 | Allowed only with dynamic linking / unmodified files; needs review first |
| ⚠️ **Strong copyleft** | GPL-2.0/3.0 | **Server-side only**, documented here; never inside the web bundle or mobile apps |
| ❌ **Not allowed** | AGPL (network clause), non-commercial (CC-BY-NC etc.), revenue-threshold or "research only" model licences, unclear/no licence | Rejected. For example, Surya's weights (ADR 0004) |
| 🔍 **Model and voice weights** | Licence of the **weights** *and* the **training data** | Read the model card for every model and voice before use; check voice consent (no imitation of real people) |

---

## 2. Backend (C++), shipped inside the server

| Component | Role | Licence | Verified from |
| :--- | :--- | :--- | :--- |
| cpp-httplib | HTTP server, SSE, HTTPS client | **MIT** | `yhirose/cpp-httplib/LICENSE` |
| OpenSSL 3 | TLS | **Apache-2.0** | `openssl/openssl/LICENSE.txt` |
| nlohmann/json | JSON | **MIT** | `nlohmann/json/LICENSE.MIT` |
| json-schema-validator (pboettch) | LLM output validation | **MIT** | `pboettch/json-schema-validator/LICENSE` |
| valijson *(fallback)* | Schema validation | **BSD-2-Clause** | `tristanpenman/valijson/LICENSE` |
| SQLiteCpp | SQLite wrapper | **MIT** | `SRombauts/SQLiteCpp/LICENSE.txt` |
| SQLite | Database engine | **Public domain** | sqlite.org (well known; re-confirm in Phase 1) |
| spdlog | Logging | **MIT** | `gabime/spdlog/LICENSE` |
| libsodium | Argon2id password hashing (hosted mode) | **ISC** | `jedisct1/libsodium/LICENSE` |
| libpqxx *(Phase 10)* | PostgreSQL client | **BSD-3-Clause** | `jtv/libpqxx/COPYING` |
| sherpa-onnx | TTS, STT, VAD runtime | **Apache-2.0** | `k2-fsa/sherpa-onnx/LICENSE` |
| **espeak-ng** *(transitive, via Piper/Kokoro phonemisation)* | Text → phonemes | **GPL-3.0** | `espeak-ng/espeak-ng/COPYING` |
| llama.cpp | Optional local LLM server (separate process) | **MIT** | `ggml-org/llama.cpp/LICENSE` |
| whisper.cpp *(contingency)* | Local STT | **MIT** | `ggml-org/whisper.cpp/LICENSE` |
| Tesseract 5 | Offline OCR | **Apache-2.0** | `tesseract-ocr/tesseract/LICENSE` |
| Drogon *(possible future migration)* | Async HTTP | **MIT** | `drogonframework/drogon/LICENSE` |
| piper1-gpl *(not used; for reference)* | Piper engine | **GPL-3.0** | `OHF-Voice/piper1-gpl/COPYING` |

## 3. Frontend and mobile, shipped to users' devices

**Rule: only permissive licences here.** No GPL code may be bundled into the web app or the mobile apps.

| Component | Role | Licence | Verified from |
| :--- | :--- | :--- | :--- |
| React | UI | **MIT** | `facebook/react/LICENSE` |
| KaTeX | Math rendering | **MIT** | `KaTeX/KaTeX/LICENSE` |
| Capacitor | Native shells | **MIT** | `ionic-team/capacitor/LICENSE` |

## 4. Development tools, not shipped to users

| Tool | Licence | Verified from |
| :--- | :--- | :--- |
| TypeScript | **Apache-2.0** | `microsoft/TypeScript/LICENSE.txt` |
| Vite | **MIT** | `vitejs/vite/LICENSE` |
| Vitest | **MIT** | `vitest-dev/vitest/LICENSE` |
| Playwright | **Apache-2.0** | `microsoft/playwright/LICENSE` |
| React Testing Library | **MIT** | `testing-library/react-testing-library/LICENSE` |
| ESLint | **MIT** | `eslint/eslint/LICENSE` |
| typescript-eslint | **MIT** | `typescript-eslint/typescript-eslint/LICENSE` |
| Prettier | **MIT** | `prettier/prettier/LICENSE` |
| GoogleTest / gMock | **BSD-3-Clause** | `google/googletest/LICENSE` |
| vcpkg | **MIT** | `microsoft/vcpkg/LICENSE.txt` |
| Ninja | **Apache-2.0** | `ninja-build/ninja/COPYING` |
| gitleaks | **MIT** | `gitleaks/gitleaks/LICENSE` |
| CMake | BSD-3-Clause (well known; repo is hosted on Kitware's GitLab, re-confirm in Phase 1) | — |
| Node.js | MIT (well known; re-confirm in Phase 1) | — |
| MSVC / Visual Studio Build Tools | Microsoft licence terms (free Build Tools licence; read at install in Phase 1) | — |

Development tools don't end up in what we ship, so their licences only affect *using* them, not distributing PodClass.

## 5. Models and Voices

| Model / voice | Used for | Weights licence | Verified from | Status |
| :--- | :--- | :--- | :--- | :--- |
| Kokoro-82M (English voices) | TTS | **Apache-2.0** | Model card (page); `hexgrad/kokoro/LICENSE` (inference code, Apache-2.0) | ✅ Approved |
| Kokoro-82M Hindi voices | TTS | **Apache-2.0** | Model card (page) | ✅ Approved (quality to test) |
| Kokoro v1.0 multi-language package (`kokoro-multi-lang-v1_0`: model, 54-voice table, lexicons) as packaged by sherpa-onnx | TTS (English and Hindi voices below) | **Apache-2.0** | `LICENSE` file inside the downloaded package, read 9 Dec 2026 (Apache-2.0 text); model card (page) | ✅ Approved. Voice **training-data** provenance rests on the model card's statement; not independently audited |
| Piper `hi_IN` voice(s) | Hindi TTS | Collection licence **MIT** (page); **individual voices may have their own licence in their `MODEL_CARD`** (page) | rhasspy/piper-voices README | 🔍 **Blocked until its MODEL_CARD is read (gate before Phase 6)** |
| OpenAI Whisper models | STT (local) | **MIT** (code and weights) | `openai/whisper/LICENSE`; README (page) | ✅ Approved |
| Silero VAD | Voice activity detection | **MIT** | `snakers4/silero-vad/LICENSE` | ✅ Approved |
| Tesseract `eng` + `hin` traineddata | OCR | **Apache-2.0** | `tesseract-ocr/tessdata_fast/LICENSE` | ✅ Approved |
| Local GGUF LLM for Private mode | Offline lessons | Depends on model (e.g. Apache-2.0 for some families, custom terms for others) | — | 🔍 **Chosen in Phase 2; licence read before download** |
| Indic Parler-TTS *(future)* | Hindi TTS | **Apache-2.0** | Model card (page) | ⏸ Not used yet |
| IndicConformer *(future)* | Hindi STT | **MIT**, gated download | Model card (page) | ⏸ Not used yet |
| Surya weights | — | Modified OpenRAIL-M with revenue threshold | README (page) | ❌ Rejected (policy) |

### 5a. Voice Library (the voices PodClass can offer)

Key `kokoro-multi-lang-v1.0` = the Kokoro v1.0 package row above. Persona names are our own; the model's own speaker name is kept only as provenance. **No voice is a clone of, or named after, a real person**, and the server has no way to add a voice from a recording.

| Voice id | Persona | Language | Model speaker (id) | Licence key |
| :--- | :--- | :--- | :--- | :--- |
| `en-maya` | Maya | English | `af_heart` (3) | `kokoro-multi-lang-v1.0` |
| `en-daniel` | Daniel | English | `bm_daniel` (24) | `kokoro-multi-lang-v1.0` |
| `en-eli` | Eli | English | `am_eric` (13) | `kokoro-multi-lang-v1.0` |
| `hi-asha` | Asha | Hindi | `hf_alpha` (31) | `kokoro-multi-lang-v1.0` |
| `hi-meera` | Meera | Hindi | `hf_beta` (32) | `kokoro-multi-lang-v1.0` |
| `hi-ravi` | Ravi | Hindi | `hm_omega` (33) | `kokoro-multi-lang-v1.0` |
| `hi-kabir` | Kabir | Hindi | `hm_psi` (34) | `kokoro-multi-lang-v1.0` |

A unit test (`voice_test.cpp`) fails if a voice in the code has no row here.

Model files are **never committed** (`.gitignore` blocks `*.onnx`, `*.bin`, `*.gguf`, `*.pt`, `*.pth`, `*.safetensors`). `models/manifest.json` (Phase 2) will list each file's source URL, SHA-256 checksum and the licence row above.

## 6. Cloud Services (terms of service, not licences)

| Service | Used for | Key term (from TECHNOLOGY_COMPARISON.md) | Action |
| :--- | :--- | :--- | :--- |
| Google Gemini API, free tier | Lessons, OCR, optional TTS | Free-tier content is used to improve Google's products | Developer accepts terms when creating the key (Phase 2); in-app notice (SECURITY_AND_PRIVACY.md §8.2) |
| Groq, free plan | Fallback lessons, STT | No retention of inference data by default | Developer accepts terms when creating the key (Phase 2) |
| OpenRouter *(experiments only)* | Testing models | Depends on upstream provider | Not used with real student data |

---

## 7. The GPL-3.0 Question (espeak-ng)

> **Update (Phase 2 Task 5, 6 Dec 2026):** the sherpa-onnx v2.0.x C API marks `data_dir` (espeak-ng-data) as *"Ignored since v2.0.0"*, and the repo's Kokoro example uses `lexicon-en-us.txt` instead. Running Kokoro through it needed no espeak-ng data. The prebuilt's binary content has **not** been inspected for espeak-ng code; until it is, treat the finding below as possible, not confirmed. The Piper Hindi path (Phase 6) may still use espeak-ng.

**Finding:** Piper and Kokoro voices use **espeak-ng** to turn text into phonemes, and espeak-ng is **GPL-3.0** (confirmed from its `COPYING` file). If the sherpa-onnx build we use includes espeak-ng (to be confirmed by inspecting the build in the Phase 2 spike), then the **PodClass server binary** contains GPL-3.0 code.

**What that means in practice:**

| Situation | Obligation | PodClass |
| :--- | :--- | :--- |
| Running the server ourselves (local or hosted) | GPL-3.0 obligations are triggered by **distributing** a binary. Running a service is not distribution (that's the AGPL difference) | ✅ No extra obligation |
| Publishing server binaries or a Docker image | The combined binary must be offered under GPL-3.0 terms, with source available | ✅ Our source is already public, and MIT code can be combined into a GPL-3.0 work. We'd ship `COPYING` and a source link with any binary release |
| Web app / PWA | No espeak-ng inside | ✅ Unaffected |
| Android / iOS apps | No espeak-ng inside, because TTS runs on the server | ✅ Unaffected. ⚠️ If we ever move TTS **on-device**, the app would contain GPL code: that needs a new review, especially for the App Store |

**Rule added:** on-device TTS in the mobile apps requires a licence review first.

---

## 8. Our Obligations Checklist

- [ ] Keep every third-party copyright notice. Generate `THIRD_PARTY_NOTICES.md` from this file in Phase 10 and ship it with every release (and show it in the app's About screen).
- [ ] Include Apache-2.0 `NOTICE` files (OpenSSL, sherpa-onnx, Tesseract, TypeScript, Playwright, Ninja, Kokoro) where those components are distributed.
- [ ] Ship GPL-3.0 text and a source link with any **server binary** release that contains espeak-ng.
- [ ] Read and record the Piper Hindi voice `MODEL_CARD` before Phase 6.
- [ ] Read and record the local GGUF model licence before Phase 2 download.
- [ ] Re-run this licence check whenever a dependency is added or upgraded (part of the Definition of Done).

---

### Sources (checked 4 Dec 2026)

- Licence files: fetched from each project's official GitHub repository (`<owner>/<repo>` as listed in the tables) with a blob-filtered `git clone`, and identified from the licence text.
- Piper voices: [rhasspy/piper-voices README](https://huggingface.co/rhasspy/piper-voices/blob/main/README.md?code=true) (collection MIT; per-voice licences in MODEL_CARD), [piper-checkpoints `hi` folder](https://huggingface.co/datasets/rhasspy/piper-checkpoints/tree/main/hi)
- Model cards and service terms: see the source lists in [TECHNOLOGY_COMPARISON.md](TECHNOLOGY_COMPARISON.md) §1–§4

### Voice packs (Piper models run by sherpa-onnx), added 16 December 2026

The licence shown is the one the pack's own `MODEL_CARD` states for its **training dataset**, read from the downloaded packs on 16 Dec 2026. Packs whose card said *non-commercial* (Turkish `dfki`: CC BY-NC-SA), *Unknown* (Russian `irina`, Chinese `huayan`), *See URL* with an unclear page (Arabic `kareem`, Indonesian, Swahili, Malayalam, Georgian) or *share-alike* (Catalan, Nepali) were **left out** of the product. Before a public launch, re-check each dataset URL upstream: this is a reading of a model card, not legal advice.

| Key | Language | Dataset licence (per MODEL_CARD) | Dataset | Status |
|---|---|---|---|---|
| `piper-de_DE-thorsten-medium` | German | CC0 | Thorsten-Voice dataset | ✅ Approved (CC0/CC-BY only) |
| `piper-de_DE-kerstin-low` | German | CC0 | rhasspy dataset-voice-kerstin | ✅ Approved (CC0/CC-BY only) |
| `piper-ru_RU-denis-medium` | Russian | CC0 | NabuCasa voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-tr_TR-fettah-medium` | Turkish | CC0 | NabuCasa voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-nl_NL-pim-medium` | Dutch | CC0 | OHF-Voice voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-uk_UA-ukrainian_tts-medium` | Ukrainian | CC0 | NabuCasa voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-pl_PL-darkman-medium` | Polish | CC0 | OHF-Voice voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-cs_CZ-jirka-medium` | Czech | CC0 | NabuCasa voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-sk_SK-lili-medium` | Slovak | CC0 | NabuCasa voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-sl_SI-artur-medium` | Slovenian | CC-BY-4.0 (attribution: Artur studio TTS dataset, P. Pisljar) | huggingface ppisljar/artur_studio_tts | ✅ Approved (CC0/CC-BY only) |
| `piper-sv_SE-nst-medium` | Swedish | CC0 | Norwegian Language Bank sbr-17 | ✅ Approved (CC0/CC-BY only) |
| `piper-da_DK-talesyntese-medium` | Danish | CC0 | Norwegian Language Bank sbr-21 | ✅ Approved (CC0/CC-BY only) |
| `piper-no_NO-talesyntese-medium` | Norwegian | CC0 | Norwegian Language Bank sbr-15 | ✅ Approved (CC0/CC-BY only) |
| `piper-fi_FI-harri-medium` | Finnish | CC0 | Kaggle Finnish single speaker dataset | ✅ Approved (CC0/CC-BY only) |
| `piper-ro_RO-mihai-medium` | Romanian | CC0 | NabuCasa voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-hu_HU-anna-medium` | Hungarian | CC0 | NabuCasa voice-datasets | ✅ Approved (CC0/CC-BY only) |
| `piper-fa_IR-amir-medium` | Persian | CC0 | datacula.com TTS databases | ✅ Approved (CC0/CC-BY only) |
| `piper-vi_VN-vais1000-medium` | Vietnamese | CC-BY-4.0 (attribution: VAIS-1000 corpus, IEEE DataPort) | VAIS-1000 | ✅ Approved (CC0/CC-BY only) |
| `kokoro-multi-lang-v1.0` (es, fr, it, pt voices) | Spanish, French, Italian, Portuguese | Apache-2.0 | same package as the row above | ✅ Approved |

#### Voice-to-licence map for the new voices

| Voice | Model speaker label | Licence key |
|---|---|---|
| `es-lucia` | `ef_dora` | `kokoro-multi-lang-v1.0` |
| `es-alex` | `em_alex` | `kokoro-multi-lang-v1.0` |
| `fr-camille` | `ff_siwis` | `kokoro-multi-lang-v1.0` |
| `it-giulia` | `if_sara` | `kokoro-multi-lang-v1.0` |
| `it-marco` | `im_nicola` | `kokoro-multi-lang-v1.0` |
| `pt-beatriz` | `pf_dora` | `kokoro-multi-lang-v1.0` |
| `pt-pedro` | `pm_alex` | `kokoro-multi-lang-v1.0` |
| `de-sam` | `de_DE-thorsten-medium` | `piper-de_DE-thorsten-medium` |
| `de-kim` | `de_DE-kerstin-low` | `piper-de_DE-kerstin-low` |
| `ru-sam` | `ru_RU-denis-medium` | `piper-ru_RU-denis-medium` |
| `tr-sam` | `tr_TR-fettah-medium` | `piper-tr_TR-fettah-medium` |
| `nl-sam` | `nl_NL-pim-medium` | `piper-nl_NL-pim-medium` |
| `uk-sam` | `uk_UA-ukrainian_tts-medium` | `piper-uk_UA-ukrainian_tts-medium` |
| `pl-sam` | `pl_PL-darkman-medium` | `piper-pl_PL-darkman-medium` |
| `cs-sam` | `cs_CZ-jirka-medium` | `piper-cs_CZ-jirka-medium` |
| `sk-sam` | `sk_SK-lili-medium` | `piper-sk_SK-lili-medium` |
| `sl-sam` | `sl_SI-artur-medium` | `piper-sl_SI-artur-medium` |
| `sv-sam` | `sv_SE-nst-medium` | `piper-sv_SE-nst-medium` |
| `da-sam` | `da_DK-talesyntese-medium` | `piper-da_DK-talesyntese-medium` |
| `no-sam` | `no_NO-talesyntese-medium` | `piper-no_NO-talesyntese-medium` |
| `fi-sam` | `fi_FI-harri-medium` | `piper-fi_FI-harri-medium` |
| `ro-sam` | `ro_RO-mihai-medium` | `piper-ro_RO-mihai-medium` |
| `hu-sam` | `hu_HU-anna-medium` | `piper-hu_HU-anna-medium` |
| `fa-sam` | `fa_IR-amir-medium` | `piper-fa_IR-amir-medium` |
| `vi-sam` | `vi_VN-vais1000-medium` | `piper-vi_VN-vais1000-medium` |


### Google Gemini cloud voices (added 18 December 2026)

These voices are **not shipped**: text is sent to Google's Gemini API using the developer's own key (`PODCLASS_CLOUD_VOICE=off` disables them). The terms are Google's API terms, not a licence we hold; free-tier content may be used by Google to improve its products, so the UI says so. Synthetic Google voices only, no real-person cloning. Licence key: `gemini-tts-cloud`.

| Voice | Speaker label | Licence key |
|---|---|---|
Every catalogue language also gets the same eight Google voices, generated as `<language>-<voice>` (for example `de-aoede`): `Kore`, `Puck`, `Aoede`, `Charon`, `Leda`, `Fenrir`, `Zephyr`, `Orus`, all under the licence key `gemini-tts-cloud`.


| `ja-kore` | `Kore` | `gemini-tts-cloud` |
| `ja-puck` | `Puck` | `gemini-tts-cloud` |
| `zh-kore` | `Kore` | `gemini-tts-cloud` |
| `zh-puck` | `Puck` | `gemini-tts-cloud` |
| `ko-kore` | `Kore` | `gemini-tts-cloud` |
| `ko-puck` | `Puck` | `gemini-tts-cloud` |
| `ar-kore` | `Kore` | `gemini-tts-cloud` |
| `ar-puck` | `Puck` | `gemini-tts-cloud` |
| `id-kore` | `Kore` | `gemini-tts-cloud` |
| `id-puck` | `Puck` | `gemini-tts-cloud` |
| `bn-kore` | `Kore` | `gemini-tts-cloud` |
| `bn-puck` | `Puck` | `gemini-tts-cloud` |
| `ta-kore` | `Kore` | `gemini-tts-cloud` |
| `ta-puck` | `Puck` | `gemini-tts-cloud` |
| `te-kore` | `Kore` | `gemini-tts-cloud` |
| `te-puck` | `Puck` | `gemini-tts-cloud` |
| `mr-kore` | `Kore` | `gemini-tts-cloud` |
| `mr-puck` | `Puck` | `gemini-tts-cloud` |
| `ur-kore` | `Kore` | `gemini-tts-cloud` |
| `ur-puck` | `Puck` | `gemini-tts-cloud` |
| `th-kore` | `Kore` | `gemini-tts-cloud` |
| `th-puck` | `Puck` | `gemini-tts-cloud` |
| `mn-kore` | `Kore` | `gemini-tts-cloud` |
| `mn-puck` | `Puck` | `gemini-tts-cloud` |
| `el-kore` | `Kore` | `gemini-tts-cloud` |
| `el-puck` | `Puck` | `gemini-tts-cloud` |
| `ka-kore` | `Kore` | `gemini-tts-cloud` |
| `ka-puck` | `Puck` | `gemini-tts-cloud` |
| `kk-kore` | `Kore` | `gemini-tts-cloud` |
| `kk-puck` | `Puck` | `gemini-tts-cloud` |
| `ne-kore` | `Kore` | `gemini-tts-cloud` |
| `ne-puck` | `Puck` | `gemini-tts-cloud` |
| `sw-kore` | `Kore` | `gemini-tts-cloud` |
| `sw-puck` | `Puck` | `gemini-tts-cloud` |
| `ml-kore` | `Kore` | `gemini-tts-cloud` |
| `ml-puck` | `Puck` | `gemini-tts-cloud` |
| `ca-kore` | `Kore` | `gemini-tts-cloud` |
| `ca-puck` | `Puck` | `gemini-tts-cloud` |

## Optional add-on: own voices
| Component | Licence | Note |
| --- | --- | --- |
| Chatterbox TTS (Resemble AI), run by `tools/clone_service/server.py` | MIT | Not bundled; installed by the person with pip. Output carries the PerTh watermark. Weights are downloaded from Hugging Face by the add-on; check their card before commercial use. |

## Frontend libraries added in Phase 12
| Component | Licence | Note |
| --- | --- | --- |
| `pdfjs-dist` 6.5.438 | Apache-2.0 | Reads PDF text in the browser; loaded only when a PDF is chosen. |
| `@breezystack/lamejs` 1.2.7 | LGPL-3.0 | MP3 encoder used by "Download MP3"; loaded only when the button is pressed, unmodified, as a separate npm package. Anyone redistributing the built app must keep the LGPL notice and let users replace this library; check this with a lawyer before a commercial release. |
| `pptxgenjs` 4.0.1 | MIT | Makes the study pack .pptx in the browser; loaded only when the button is pressed. Brings in `jszip` (MIT or GPL-3.0, used under MIT), also a direct dev/runtime dependency now. |
