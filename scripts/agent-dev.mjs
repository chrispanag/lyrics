// Run from the repository root via make agent-dev. No real Prelude keys are
// accepted. The API still performs its normal startup fetch and verification.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const keys = createServer((req, res) => {
  if (req.url !== "/jwks.json") return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": "application/json" }).end('{"keys":[]}');
});
const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  keys.close();
  keys.closeAllConnections();
  for (const child of children) child.kill();
}

function start(command, args, cwd, env) {
  const child = spawn(command, args, { cwd, env, stdio: "inherit" });
  children.add(child);
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    children.delete(child);
    stop(code ?? 1);
  });
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
keys.listen(0, "127.0.0.1", async () => {
  const local = `http://127.0.0.1:${keys.address().port}`;
  const port = process.env.AGENT_API_PORT || process.env.API_PORT || "18792";
  const origin = `http://127.0.0.1:${port}`;
  start(".agent-tools/bin/api", [], ".", {
    PORT: port,
    DATABASE_URL: `postgres://lyrics:lyrics@127.0.0.1:${process.env.DB_PORT || "5433"}/lyrics_agent?sslmode=disable`,
    PRELUDE_APP_ID: "guest",
    PRELUDE_API_KEY: "unused",
    PRELUDE_API_BASE: local,
    PRELUDE_JWKS_URL: `${local}/jwks.json`,
  });

  for (let attempt = 0; attempt < 60 && !stopping; attempt++) {
    await delay(250);
    const response = await fetch(`${origin}/api/v1/health`, {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (stopping) return;
    if (response?.ok) {
      const webPort = process.env.WEB_PORT || "5173";
      const args = ["node_modules/next/dist/bin/next", "dev", "-p", webPort, "-H", "127.0.0.1"];
      start(process.execPath, args, "web", {
        ...process.env,
        API_ORIGIN: origin,
        NEXT_PUBLIC_API_BASE_URL: "",
        NEXT_PUBLIC_PRELUDE_APP_ID: "",
        NEXT_PUBLIC_PRELUDE_SDK_KEY: "",
        NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN: "",
        NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID: "",
      });
      return;
    }
  }
  if (!stopping) {
    console.error("Guest API did not become healthy.");
    stop(1);
  }
});
