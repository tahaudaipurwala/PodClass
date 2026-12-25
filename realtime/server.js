// Starts the streaming call relay. The Gemini key comes from the environment or backend/.env (never from the browser).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRelay, DEFAULT_MODEL } from "./src/relay.js";

const here = path.dirname(fileURLToPath(import.meta.url));
function readDotenv(file) {
  const out = {};
  try {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* no .env: fine */ }
  return out;
}
const env = { ...readDotenv(path.join(here, "..", "backend", ".env")), ...process.env };
const port = Number(env.PODCLASS_REALTIME_PORT ?? 8090);
const apiKey = env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "";
const model = env.PODCLASS_LIVE_MODEL || DEFAULT_MODEL;
const { server } = createRelay({ apiKey, model, log: (...a) => console.log("[relay]", ...a) });
server.listen(port, "127.0.0.1", () => {
  console.log(`Live-call relay on ws://127.0.0.1:${port}/api/live-call  model=${model}  key=${apiKey ? "set" : "MISSING (set GEMINI_API_KEY in backend\\.env)"}`);
});
