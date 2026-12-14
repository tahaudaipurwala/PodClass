# Phase 11, Task 1 — Test plan and security scans

## 1. Concept
Before testing more, write down what is proven, what is not, and who can prove it. Then run the checks that can be run mechanically and repeat-ably: a dependency audit and a secret scan.

## 2. Architecture
`scripts/security-scan.sh` → `npm audit` (frontend, mobile) + pattern search of the working tree and of every commit → exit code 1 on a finding. Results go to `docs/testing/`.

## 3. Workflow
run script → read result → record in `security-scan.md` with its limits → plan gaps in `TEST_PLAN.md`.

## 4. Technology
npm audit, git grep / git log -p, bash.

## 5. Files
`scripts/security-scan.sh`, `docs/testing/TEST_PLAN.md`, `docs/testing/security-scan.md`.

## 6–7. Code explained
Patterns: OpenAI-style `sk-…`, AWS `AKIA…`, GitHub `ghp_…`, Google `AIza…`, private-key headers. History is scanned with `git log --all -p` because a key deleted in a later commit is still leaked. A pattern scan finds known formats only; it is not an entropy scanner.

## 8–9. Run and expected output
`bash scripts/security-scan.sh` → "found 0 vulnerabilities" twice, "none" three times, then the reminder that C++ libraries were not scanned.

## 10. Debug
`npm audit` offline → error, not "0 vulnerabilities": read the output. A finding in history cannot be fixed by deleting the file: revoke the key.

## 11. Test
The script itself is the test; its exit code is 0 on a clean repository.

## 12. Next
Task 2: edge-case tests for the gaps in the matrix, starting with emoji (no test exists).

## 13. GitHub
Commit "Phase 11 task 1: test plan and security scans".

## Honest limits
The C++ libraries (OpenSSL, SQLite…) were **not** scanned: the vulnerability database is unreachable from the sandbox. The criterion "no high/critical findings" is therefore not demonstrated.
