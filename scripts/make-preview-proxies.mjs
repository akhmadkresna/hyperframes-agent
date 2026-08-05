#!/usr/bin/env node
/**
 * Build H.264 authoring proxies from HEVC footage (NVENC when available).
 * Studio/Chrome hates HEVC — proxies make preview smooth on RTX.
 *
 * Usage:
 *   node scripts/make-preview-proxies.mjs --out projects/odoo-agentic-studio
 */
import { access, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") out.out = argv[++i];
  }
  return out;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: true });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)),
    );
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.out) {
    console.log("Usage: node scripts/make-preview-proxies.mjs --out projects/<slug>");
    process.exit(1);
  }
  const projectDir = path.resolve(args.out);
  const assets = path.join(projectDir, "assets");
  const source = path.join(assets, "source");
  const preview = path.join(assets, "preview");
  await mkdir(source, { recursive: true });
  await mkdir(preview, { recursive: true });

  for (const name of ["cam", "screen"]) {
    const live = path.join(assets, `${name}.mp4`);
    const hevc = path.join(source, `${name}.hevc.mp4`);
    const out = path.join(preview, `${name}.mp4`);
    await access(live);
    try {
      await access(hevc);
    } catch {
      await copyFile(live, hevc);
      console.log(`Backed up ${name} → source/${name}.hevc.mp4`);
    }
    const bitrate = name === "cam" ? "8M" : "6M";
    console.log(`NVENC H.264 proxy: ${name}…`);
    const vf = "format=yuv420p,fps=30";
    const bitrate = name === "cam" ? "8M" : "5M";
    try {
      await run("ffmpeg", [
        "-y",
        "-hwaccel",
        "cuda",
        "-i",
        hevc,
        "-vf",
        vf,
        "-c:v",
        "h264_nvenc",
        "-preset",
        "p4",
        "-rc",
        "vbr",
        "-cq",
        "23",
        "-b:v",
        bitrate,
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        out,
      ]);
    } catch {
      console.warn("NVENC failed — falling back to libx264");
      await run("ffmpeg", [
        "-y",
        "-i",
        hevc,
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "22",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        out,
      ]);
    }
    await copyFile(out, live);
    console.log(`Installed assets/${name}.mp4 ← preview H.264`);
  }
  console.log("Done. Restart Studio: npm run studio -- --out <project>");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
