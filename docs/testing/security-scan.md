# Security scan log

Run with `bash scripts/security-scan.sh` (repeatable; exit code 1 on any finding).

## 14 December 2026

| Check | Result | Limit |
| :--- | :--- | :--- |
| `npm audit` frontend (152 packages, dev + production) | 0 vulnerabilities | Only knows advisories published in npm's database today |
| `npm audit` mobile (94 packages, Capacitor) | 0 vulnerabilities | Same |
| Secret patterns in the working tree (Google/OpenAI-style keys, AWS, GitHub tokens, private-key blocks) | none | Pattern-based: an unusual key format would be missed; no entropy scan |
| Same patterns across every commit of every branch | none | Same |
| `.env`, `.pem`, `.key`, `.p12`, `.jks`, keystores ever added to Git | none | |
| **C++ dependencies (OpenSSL, SQLite, cpp-httplib, nlohmann-json, json-schema-validator, googletest) via vcpkg baseline `ce8bee37…`** | **NOT scanned** | The vulnerability database (osv.dev) is not reachable from the sandbox and no scanner is installed. OpenSSL and SQLite are the ones that matter. **Open item:** check the pinned versions against their security advisories, or enable GitHub Dependabot/"dependency graph" on the repository, and bump the vcpkg baseline if needed. |
| Python packages used only for tests/icons (Pillow) | not scanned | Not shipped |
| sherpa-onnx prebuilt, Kokoro/Whisper model files | not scanned | Third-party binaries downloaded by the user; licences are in `LICENCE_INVENTORY.md`, security was not examined |

**Acceptance criterion "No high/critical findings open in dependency or secret scans":** ⚠️ met for the npm packages and for secrets; **not demonstrated for the C++ libraries**, so the criterion stays open.
