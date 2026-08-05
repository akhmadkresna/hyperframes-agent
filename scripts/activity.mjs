#!/usr/bin/env node
/**
 * Screen activity: sample grayscale raw frames via ffmpeg, compute MAD energy,
 * return idle vs active windows.
 */
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULTS = {
  sampleFps: 2,
  width: 160,
  height: 90,
  /** MAD 0–255; UI motion usually >> still desktop */
  idleThreshold: 2.5,
  minSegmentSec: 2.5,
  mergeGapSec: 1.0,
};

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = Buffer.alloc(0);
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout = Buffer.concat([stdout, d]);
    });
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-800)}`));
    });
  });
}

async function extractGrayRaw(videoPath, outFile, sampleFps, width, height) {
  await run("ffmpeg", [
    "-y",
    "-i",
    videoPath,
    "-vf",
    `fps=${sampleFps},scale=${width}:${height},format=gray`,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "gray",
    outFile,
  ]);
}

function frameEnergySeries(buf, frameSize) {
  const frameCount = Math.floor(buf.length / frameSize);
  if (frameCount < 2) return [];
  const energies = [];
  for (let i = 1; i < frameCount; i++) {
    const a = (i - 1) * frameSize;
    const b = i * frameSize;
    let sum = 0;
    for (let j = 0; j < frameSize; j++) {
      sum += Math.abs(buf[b + j] - buf[a + j]);
    }
    energies.push(sum / frameSize);
  }
  return energies;
}

function energiesToSegments(energies, sampleFps, opts) {
  const { idleThreshold, minSegmentSec, mergeGapSec } = opts;
  const dt = 1 / sampleFps;
  const labels = energies.map((e) => (e >= idleThreshold ? "active" : "idle"));

  // Expand brief motion spikes so a scene cut / click still yields an active beat
  const expand = Math.max(1, Math.ceil(minSegmentSec / dt / 2));
  const expanded = labels.slice();
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== "active") continue;
    for (let k = Math.max(0, i - expand); k <= Math.min(labels.length - 1, i + expand); k++) {
      expanded[k] = "active";
    }
  }

  const raw = [];
  let i = 0;
  while (i < expanded.length) {
    const kind = expanded[i];
    let j = i + 1;
    while (j < expanded.length && expanded[j] === kind) j++;
    raw.push({
      kind,
      t0: +(i * dt).toFixed(3),
      t1: +(j * dt).toFixed(3),
      meanEnergy:
        energies.slice(i, j).reduce((a, b) => a + b, 0) / Math.max(1, j - i),
    });
    i = j;
  }

  const merged = [];
  for (const seg of raw) {
    if (
      merged.length &&
      merged[merged.length - 1].kind === seg.kind &&
      seg.t0 - merged[merged.length - 1].t1 <= mergeGapSec
    ) {
      const prev = merged[merged.length - 1];
      prev.t1 = seg.t1;
      prev.meanEnergy = (prev.meanEnergy + seg.meanEnergy) / 2;
      continue;
    }
    // Absorb short IDLE into neighboring ACTIVE; never drop ACTIVE into idle
    const dur = seg.t1 - seg.t0;
    if (merged.length && dur < minSegmentSec && seg.kind === "idle") {
      merged[merged.length - 1].t1 = seg.t1;
      continue;
    }
    merged.push({ ...seg });
  }

  return merged;
}

export async function analyzeScreenActivity(videoPath, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const dir = await mkdtemp(path.join(tmpdir(), "st-activity-"));
  const rawPath = path.join(dir, "frames.raw");
  try {
    await extractGrayRaw(
      videoPath,
      rawPath,
      opts.sampleFps,
      opts.width,
      opts.height,
    );
    const buf = await readFile(rawPath);
    const frameSize = opts.width * opts.height;
    const frameCount = Math.floor(buf.length / frameSize);
    const energies = frameEnergySeries(buf, frameSize);
    let segments = energiesToSegments(energies, opts.sampleFps, opts);
    if (!segments.length) {
      // single frame / empty — treat as idle spanning unknown; caller clamps
      segments = [{ kind: "idle", t0: 0, t1: frameCount / opts.sampleFps, meanEnergy: 0 }];
    }
    return {
      segments,
      sampleFps: opts.sampleFps,
      frameCount,
      energiesPreview: energies.slice(0, 12).map((e) => +e.toFixed(3)),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const video = process.argv[2];
  if (!video) {
    console.error("Usage: node scripts/activity.mjs <screen.mp4>");
    process.exit(1);
  }
  analyzeScreenActivity(path.resolve(video))
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((err) => {
      console.error(err.message || err);
      process.exit(1);
    });
}
