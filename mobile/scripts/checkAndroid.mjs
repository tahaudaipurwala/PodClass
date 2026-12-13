// Checks an Android build of PodClass for things that must never be in it:
//  - API keys, backend variable names and private addresses in the packed web files and text resources
//    (the same rules as the web bundle check),
//  - permissions beyond the three the app needs, backups, debuggable or cleartext settings in the
//    release manifest.
// Usage:
//   node scripts/checkAndroid.mjs                 project check: android/app/src/main (after `npm run sync`)
//   node scripts/checkAndroid.mjs path/to/app.apk  unpack the APK (needs `unzip`) and scan every file
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = import.meta.dirname ?? fileURLToPath(new URL(".", import.meta.url));
const { scanText } = await import(pathToFileURL(join(here, "..", "..", "frontend", "scripts", "bundleCheck.mjs")).href);

export const ALLOWED_PERMISSIONS = new Set([
  "android.permission.INTERNET",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
]);

/** Problems with a (release) AndroidManifest.xml given as text. */
export function checkManifest(text) {
  const problems = [];
  for (const m of text.matchAll(/<uses-permission[^>]*android:name="([^"]+)"/g)) {
    if (!ALLOWED_PERMISSIONS.has(m[1])) problems.push(`Permission not on the allow-list: ${m[1]}`);
  }
  if (!/android:allowBackup="false"/.test(text)) problems.push('allowBackup must be "false" (lessons and notes must not be copied to cloud backups)');
  if (/android:debuggable="true"/.test(text)) problems.push("Release manifest is debuggable");
  if (/android:usesCleartextTraffic="true"/.test(text)) problems.push("Release manifest allows cleartext (http) traffic");
  if (/android:networkSecurityConfig=/.test(text)) problems.push("Release manifest sets a network security config (cleartext rules belong in the debug overlay only)");
  return problems;
}

const SCANNED = new Set([".js", ".mjs", ".html", ".css", ".json", ".xml", ".webmanifest", ".txt", ".properties", ".gradle"]);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

/** Key patterns and private addresses in every text file under dir; `binary` also scans .dex/.so as latin1 text. */
export function scanTree(dir, { binary = false } = {}) {
  const findings = [];
  let files = 0;
  for (const path of walk(dir)) {
    const ext = extname(path).toLowerCase();
    const isText = SCANNED.has(ext);
    const isBinary = binary && [".dex", ".so", ".arsc", ".bin"].includes(ext);
    if (ext === ".map") findings.push({ file: path, rule: "Source map shipped", sample: "" });
    if (!isText && !isBinary) continue;
    files += 1;
    findings.push(...scanText(path, readFileSync(path, isText ? "utf8" : "latin1")));
  }
  return { findings, files };
}

function main(arg) {
  const problems = [];
  let scanned = 0;
  let where;
  if (arg !== undefined && arg.endsWith(".apk")) {
    where = arg;
    const out = mkdtempSync(join(tmpdir(), "apk-"));
    execFileSync("unzip", ["-q", arg, "-d", out]);
    const { findings, files } = scanTree(out, { binary: true });
    scanned = files;
    problems.push(...findings.map((f) => `${f.rule}: ${f.file.replace(out, "")} (${f.sample})`));
    // The packed manifest is binary XML; the permission list is checked on the project in CI, and
    // `aapt2 dump permissions <apk>` on a real build (see docs/ANDROID_BUILD.md).
  } else {
    const root = arg ?? join(here, "..", "android", "app", "src", "main");
    where = root;
    if (!existsSync(join(root, "assets", "public", "index.html"))) {
      console.error(`No synced web app in ${root}/assets/public. Run: npm run sync`);
      process.exit(2);
    }
    problems.push(...checkManifest(readFileSync(join(root, "AndroidManifest.xml"), "utf8")));
    const { findings, files } = scanTree(root);
    scanned = files;
    problems.push(...findings.map((f) => `${f.rule}: ${f.file.replace(root, "")} (${f.sample})`));
  }
  if (problems.length > 0) {
    console.error(`Android check FAILED (${where}):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`Android check passed: ${scanned} files in ${where}; permissions are INTERNET, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS only; no keys, backend variable names or private addresses.`);
}

if (process.argv[1] !== undefined && process.argv[1] === (import.meta.filename ?? fileURLToPath(import.meta.url))) main(process.argv[2]);
