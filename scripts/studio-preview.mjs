#!/usr/bin/env node
/**
 * Ensure exactly one HyperFrames Studio for a project.
 *
 * HyperFrames' `--force-new` starts a *second* server when 3002 is busy
 * (often 3003) — double RAM/GPU load. This wrapper always kill-all first,
 * then starts a single preview on the default port.
 *
 * Usage:
 *   node scripts/studio-preview.mjs --out projects/odoo-agentic-studio
 *   npm run studio -- --out projects/odoo-agentic-studio
 *   npm run studio:stop
 *   npm run studio:list
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = { action: "start" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--port") out.port = argv[++i];
    else if (a === "--stop" || a === "stop") out.action = "stop";
    else if (a === "--list" || a === "list") out.action = "list";
    else if (a === "--status" || a === "status") out.action = "status";
    else if (a === "--help" || a === "-h") out.help = true;
    else if (!a.startsWith("-") && !out.out) out.out = a;
  }
  return out;
}

function runNpx(args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("npx", ["hyperframes", ...args], {
      cwd: opts.cwd || process.cwd(),
      stdio: opts.stdio ?? "inherit",
      shell: true,
      env: process.env,
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 || opts.allowFail
        ? resolve(code ?? 0)
        : reject(new Error(`hyperframes ${args.join(" ")} exited ${code}`)),
    );
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(`Usage:
  node scripts/studio-preview.mjs --out projects/<slug>
  node scripts/studio-preview.mjs --out projects/<slug> --stop
  node scripts/studio-preview.mjs --list

Always one Studio. Do NOT use \`npx hyperframes preview --force-new\` —
that spawns a second server on 3003 when 3002 is taken.`);
    process.exit(0);
  }

  if (args.action === "list") {
    await runNpx(["preview", "--list"], { cwd: ROOT, allowFail: true });
    return;
  }

  const projectDir = path.resolve(ROOT, args.out || process.cwd());

  if (args.action === "status") {
    await runNpx(["preview", "--status"], { cwd: projectDir, allowFail: true });
    return;
  }

  if (args.action === "stop") {
    console.log("Stopping all HyperFrames Studio servers…");
    await runNpx(["preview", "--kill-all"], { cwd: projectDir, allowFail: true });
    console.log("Studio stopped.");
    return;
  }

  if (!args.out && path.resolve(process.cwd()) === ROOT) {
    console.error("Pass --out projects/<slug> (or run from the project directory).");
    process.exit(1);
  }

  console.log("Stopping any existing Studio (single-instance)…");
  await runNpx(["preview", "--kill-all"], { cwd: projectDir, allowFail: true });

  const port = args.port || "3002";
  console.log(`Starting one Studio on http://localhost:${port} …`);
  // No --force-new: we already cleared listeners. Never open a second port.
  await runNpx(
    ["preview", "--browser-gpu", `--port=${port}`, "--no-open"],
    { cwd: projectDir },
  );
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
