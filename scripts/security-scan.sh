#!/usr/bin/env bash
# Repeatable security scan: dependency audit (npm) and secret scan (working tree + full Git history).
# Run from the repository root:  bash scripts/security-scan.sh      Exit code 1 on any finding.
set -u
status=0
PATTERN='sk-[A-Za-z0-9]{20}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20}|AIza[0-9A-Za-z_-]{30}|-----BEGIN [A-Z ]*PRIVATE KEY'

for dir in frontend mobile; do
  echo "== npm audit: $dir"
  (cd "$dir" && npm audit --audit-level=low) || status=1
done

echo "== secrets in the working tree"
if git grep -nE "$PATTERN" -- . ':!scripts/security-scan.sh'; then status=1; else echo "none"; fi

echo "== secrets in all Git history"
if git log --all -p --no-color | grep -E "$PATTERN" | grep -v 'security-scan.sh' | head -5 | grep .; then status=1; else echo "none"; fi

echo "== files that should never be committed"
if git log --all --name-only --format= | grep -E '(^|/)\.env$|\.pem$|\.key$|\.p12$|\.jks$|keystore' | sort -u | grep .; then status=1; else echo "none"; fi

echo "== C++ dependencies (vcpkg): NOT scanned here, see docs/testing/security-scan.md"
exit $status
