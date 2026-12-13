// Checks the iOS project of PodClass without needing a Mac: the Info.plist, and the packed web files.
// (A built .ipa can only be made on macOS; see docs/IOS_BUILD.md for what to run there.)
//   node scripts/checkIos.mjs
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanTree } from "./checkAndroid.mjs";

const here = import.meta.dirname ?? fileURLToPath(new URL(".", import.meta.url));

/** The only privacy prompts the app may declare: the microphone, for spoken questions. */
export const ALLOWED_USAGE_KEYS = new Set(["NSMicrophoneUsageDescription"]);

/** Problems with an Info.plist given as text. */
export function checkInfoPlist(text) {
  const problems = [];
  const value = (key) => new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(text)?.[1]?.trim();
  if (!value("NSMicrophoneUsageDescription")) problems.push("NSMicrophoneUsageDescription is missing or empty (iOS stops the app the first time it opens the microphone)");
  for (const m of text.matchAll(/<key>(NS[A-Za-z]+UsageDescription)<\/key>/g)) {
    if (!ALLOWED_USAGE_KEYS.has(m[1])) problems.push(`Privacy prompt not on the allow-list: ${m[1]}`);
  }
  if (/<key>NSAppTransportSecurity<\/key>/.test(text)) problems.push("App Transport Security is relaxed (NSAppTransportSecurity): the app must use https only");
  if (!/<key>UIBackgroundModes<\/key>\s*<array>\s*<string>audio<\/string>\s*<\/array>/.test(text)) problems.push("UIBackgroundModes must be exactly [audio] (lessons keep playing with the screen off)");
  return problems;
}

function main() {
  const root = join(here, "..", "ios", "App", "App");
  if (!existsSync(join(root, "public", "index.html"))) {
    console.error(`No synced web app in ${root}/public. Run: npm run sync:ios`);
    process.exit(2);
  }
  const problems = checkInfoPlist(readFileSync(join(root, "Info.plist"), "utf8"));
  const { findings, files } = scanTree(root);
  problems.push(...findings.map((f) => `${f.rule}: ${f.file.replace(root, "")} (${f.sample})`));
  if (problems.length > 0) {
    console.error("iOS check FAILED:");
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`iOS check passed: ${files} files in ${root}; one privacy prompt (microphone); https only; no keys, backend variable names or private addresses.`);
}

if (process.argv[1] !== undefined && process.argv[1] === (import.meta.filename ?? fileURLToPath(import.meta.url))) main();
