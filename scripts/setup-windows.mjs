#!/usr/bin/env node
/**
 * Wire local whisper.cpp (CUDA prebuild) + print Chrome path for HyperFrames.
 *
 * Usage:
 *   node scripts/setup-windows.mjs
 *   node scripts/setup-windows.mjs --persist   # set User env HYPERFRAMES_WHISPER_PATH + PATH
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WHISPER_ROOT = path.join(ROOT, "tools", "whisper");

async function findExe(dir, names) {
  const want = new Set(names.map((n) => n.toLowerCase()));
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    let entries = [];
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (want.has(e.name.toLowerCase())) return p;
    }
  }
  return null;
}

async function findWhisperCli(dir) {
  // Prefer whisper-cli.exe; main.exe is legacy/ambiguous.
  for (const name of ["whisper-cli.exe", "whisper.exe"]) {
    const hit = await findExe(dir, [name]);
    if (hit) return hit;
  }
  return findExe(dir, ["main.exe"]);
}

function persistUserEnv(whisperCli) {
  const dir = path.dirname(whisperCli);
  const ps = `
$whisper = '${whisperCli.replaceAll("'", "''")}'
$dir = '${dir.replaceAll("'", "''")}'
[Environment]::SetEnvironmentVariable('HYPERFRAMES_WHISPER_PATH', $whisper, 'User')
$path = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not $path) { $path = '' }
$parts = $path -split ';' | Where-Object { $_ -and $_ -ne $dir }
$parts = @($dir) + $parts
[Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
Write-Host "Persisted HYPERFRAMES_WHISPER_PATH and PATH (User)"
`;
  const r = spawnSync("powershell", ["-NoProfile", "-Command", ps], {
    encoding: "utf8",
  });
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    throw new Error("Failed to persist user env");
  }
  console.log(r.stdout.trim());
}

async function main() {
  const persist = process.argv.includes("--persist");
  const whisperCli = await findWhisperCli(WHISPER_ROOT);
  if (!whisperCli) {
    console.error(
      `whisper binary not found under ${WHISPER_ROOT}\n` +
        `Download CUDA build first (see scripts/setup-windows.ps1).`,
    );
    process.exit(1);
  }

  process.env.HYPERFRAMES_WHISPER_PATH = whisperCli;
  console.log(`Whisper: ${whisperCli}`);

  if (persist) persistUserEnv(whisperCli);

  const browser = spawnSync("npx", ["hyperframes", "browser", "path"], {
    encoding: "utf8",
    shell: true,
  });
  console.log(
    `Chrome: ${(browser.stdout || "").trim() || "(run: npx hyperframes browser ensure)"}`,
  );

  console.log("\nSession env for this shell:");
  console.log(`  $env:HYPERFRAMES_WHISPER_PATH = "${whisperCli}"`);
  console.log(`  $env:Path = "${path.dirname(whisperCli)};" + $env:Path`);
  console.log("\nVerify:");
  console.log("  npx hyperframes doctor");
  console.log(
    "  npx hyperframes transcribe <wav> --engine whisper --model small --json",
  );
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
