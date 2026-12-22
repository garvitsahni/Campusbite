#!/usr/bin/env node
/**
 * One-command demo reset: reseed the backend SQLite database and open the
 * frontend reset URL so the browser's CampusBite localStorage keys are cleared.
 *
 * Usage (from the repo root, with the frontend dev/preview server running):
 *   npm run demo:reset
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backendDir = path.join(root, "backend");
const frontendBase = (process.env.DEMO_FRONTEND_URL ?? "http://localhost:5173").replace(
  /\/+$/,
  "",
);
const resetUrl = `${frontendBase}/?reset=1`;

function resolvePython() {
  const venvPython =
    process.platform === "win32"
      ? path.join(backendDir, ".venv", "Scripts", "python.exe")
      : path.join(backendDir, ".venv", "bin", "python");
  if (existsSync(venvPython)) return venvPython;
  return process.platform === "win32" ? "python" : "python3";
}

const python = resolvePython();
console.log(`Seeding demo database with ${python} -m app.seed ...`);
const seed = spawnSync(python, ["-m", "app.seed"], {
  cwd: backendDir,
  stdio: "inherit",
});
if (seed.error) {
  console.error(`Could not run the backend seed: ${seed.error.message}`);
  process.exit(1);
}
if (seed.status !== 0) {
  process.exit(seed.status ?? 1);
}
console.log("Demo database reseeded.");

let reachable = false;
try {
  const response = await fetch(`${frontendBase}/`, {
    signal: AbortSignal.timeout(3000),
  });
  reachable = response.ok || response.status < 500;
} catch {
  reachable = false;
}

if (!reachable) {
  console.log(
    `Frontend not reachable at ${frontendBase}. Start it (cd frontend && npm run dev), then open ${resetUrl} once to clear browser local state.`,
  );
  process.exit(0);
}

if (process.env.DEMO_RESET_NO_OPEN === "1") {
  console.log(`Open ${resetUrl} in your browser to clear CampusBite local state.`);
  process.exit(0);
}

const opener =
  process.platform === "win32"
    ? { command: "cmd", args: ["/c", "start", "", resetUrl] }
    : process.platform === "darwin"
      ? { command: "open", args: [resetUrl] }
      : { command: "xdg-open", args: [resetUrl] };

const child = spawn(opener.command, opener.args, {
  detached: true,
  stdio: "ignore",
});
child.on("error", () => {
  console.log(
    `Could not open a browser automatically. Open ${resetUrl} once to clear CampusBite local state.`,
  );
});
child.unref();
console.log(
  `Opened ${resetUrl} in your default browser to clear CampusBite local state (cb_token, cb_student, cb_cart, cb-theme).`,
);
