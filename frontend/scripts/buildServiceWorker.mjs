// Fills in the two placeholders of dist/sw.js: the list of files to keep offline and a version
// that changes whenever any of them changes (so browsers notice an update).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SKIP = new Set(["sw.js"]);
// Every browser that can run a service worker reads woff2; the older font formats would only be dead weight offline.
const DEAD_WEIGHT = /\.(ttf|woff)$/;

/** Every file under dir as a forward-slash path relative to it, sorted; maps and the worker itself excluded. */
export function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, base));
    else {
      const rel = relative(base, full).split(sep).join("/");
      if (!SKIP.has(rel) && !rel.endsWith(".map") && !DEAD_WEIGHT.test(rel)) out.push(rel);
    }
  }
  return out;
}

export function versionOf(dir, files, extra = "") {
  const hash = createHash("sha256").update(extra).update("\0");
  for (const f of files) hash.update(f).update("\0").update(readFileSync(join(dir, f))).update("\0");
  return hash.digest("hex").slice(0, 12);
}

export function buildServiceWorker(dir) {
  const path = join(dir, "sw.js");
  const template = readFileSync(path, "utf8");
  if (!template.includes('"__VERSION__"') || !template.includes("__PRECACHE__")) {
    throw new Error("sw.js has no placeholders (already built?)");
  }
  // "index.html" stands for the page itself; "./" is how the browser asks for it.
  const files = listFiles(dir);
  const version = versionOf(dir, files, template); // the worker's own code counts as a change too
  const built = template.replace('"__VERSION__"', JSON.stringify(version)).replace("__PRECACHE__", JSON.stringify(["./", ...files]));
  writeFileSync(path, built);
  return { version, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? "dist";
  const { version, files } = buildServiceWorker(dir);
  console.log(`Service worker ready: version ${version}, ${files.length} files kept offline.`);
}
