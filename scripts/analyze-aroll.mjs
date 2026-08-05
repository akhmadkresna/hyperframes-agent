#!/usr/bin/env node
/**
 * Ingest A-roll → CAMERA_PLAY.json (draft zoom map) + transcript + storyboard.
 *
 * Usage:
 *   node scripts/analyze-aroll.mjs --out projects/my-aroll
 *   node scripts/analyze-aroll.mjs --aroll path/talk.mp4 --out projects/my-aroll
 *   node scripts/analyze-aroll.mjs --out projects/my-aroll --skip-transcribe
 */
import { spawn } from "node:child_process";
import {
  access,
  copyFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
  cp,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadFrameworkConfig,
  resolveTranscribeOpts,
} from "./framework-config.mjs";
import { buildEditPlan, summarizeEvents, SHOT_SCALE } from "./camera-play-map.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const AROLL_NAMES = [
  "aroll.mp4",
  "a-roll.mp4",
  "talk.mp4",
  "cam.mp4",
  "webcam.mp4",
  "camera.mp4",
];

function parseArgs(argv) {
  const out = { skipTranscribe: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--aroll" || a === "--cam") out.aroll = argv[++i];
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--skip-transcribe") out.skipTranscribe = true;
    else if (a === "--seed-transcript") out.seedTranscript = argv[++i];
    else if (a === "--whisper-model") out.whisperModel = argv[++i];
    else if (a === "--language") out.language = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
    else if (!a.startsWith("-")) positional.push(a);
  }
  if (!out.out && positional[0]) out.out = positional[0];
  return out;
}

function seedWordsFromText(text, durationSec) {
  const tokens = String(text)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return [];
  const slot = durationSec / tokens.length;
  return tokens.map((t, i) => ({
    text: t,
    start: +(i * slot).toFixed(3),
    end: +((i + 1) * slot).toFixed(3),
  }));
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function firstExisting(dir, names) {
  for (const name of names) {
    const p = path.join(dir, name);
    if (await exists(p)) return p;
  }
  return null;
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: opts.stdio ?? ["ignore", "pipe", "pipe"],
      shell: opts.shell ?? false,
      cwd: opts.cwd,
    });
    let stdout = "";
    let stderr = "";
    if (child.stdout) child.stdout.on("data", (d) => (stdout += d));
    if (child.stderr) child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else
        reject(
          new Error(
            `${cmd} ${args.join(" ")} → ${code}\n${stderr.slice(-1200)}`,
          ),
        );
    });
  });
}

async function ffprobeJson(file) {
  const { stdout } = await run("ffprobe", [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    file,
  ]);
  return JSON.parse(stdout);
}

function videoMeta(probe) {
  const vs = (probe.streams || []).find((s) => s.codec_type === "video");
  const duration = Number(probe.format?.duration || vs?.duration || 0);
  const width = Number(vs?.width || 0);
  const height = Number(vs?.height || 0);
  const fpsRaw = vs?.r_frame_rate || vs?.avg_frame_rate || "0/1";
  const [n, d] = fpsRaw.split("/").map(Number);
  const fps = d ? n / d : 0;
  return { duration, width, height, fps };
}

async function resolveInput(args) {
  if (args.aroll) {
    return {
      aroll: path.resolve(args.aroll),
      projectDir: args.out ? path.resolve(args.out) : null,
    };
  }
  if (!args.out) {
    throw new Error("Provide --out <project> (with footage/) or --aroll <mp4>.");
  }
  const projectDir = path.resolve(args.out);
  const footageDir = path.join(projectDir, "footage");
  const assetsDir = path.join(projectDir, "assets");
  const aroll =
    (await firstExisting(footageDir, AROLL_NAMES)) ||
    (await firstExisting(assetsDir, AROLL_NAMES));
  if (!aroll) {
    let listing = "";
    try {
      const files = await readdir(footageDir);
      listing = files.length ? files.join(", ") : "(empty)";
    } catch {
      listing =
        "(no footage/ folder — run: node scripts/new-project.mjs <name> --workflow a-roll)";
    }
    throw new Error(
      `Missing A-roll MP4.\n` +
        `Expected under ${footageDir}:\n` +
        `  ${AROLL_NAMES.join(" | ")}\n` +
        `Found: ${listing}`,
    );
  }
  return { aroll, projectDir };
}

async function extractAudio(videoPath, audioOut) {
  await run("ffmpeg", [
    "-y",
    "-i",
    videoPath,
    "-vn",
    "-acodec",
    "pcm_s16le",
    "-ar",
    "16000",
    "-ac",
    "1",
    audioOut,
  ]);
}

async function transcribe(audioPath, projectDir, opts = {}) {
  const model = opts.whisperModel || "small";
  const language = opts.language || "id";
  const args = [
    "hyperframes",
    "transcribe",
    audioPath,
    "-d",
    projectDir,
    "--json",
    "--engine",
    opts.engine || "whisper",
    "--model",
    model,
    "--language",
    language,
  ];
  console.log(`Transcribe: engine=whisper model=${model} language=${language}`);
  await run("npx", args, { shell: true });
}

async function loadWords(projectDir) {
  try {
    const raw = await readFile(path.join(projectDir, "transcript.json"), "utf8");
    const data = JSON.parse(raw);
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.words)) return data.words;
    if (Array.isArray(data.segments)) {
      return data.segments.flatMap((s) => s.words || []);
    }
    return [];
  } catch {
    return [];
  }
}

function fullTranscriptText(words) {
  return words
    .map((w) => w.text ?? w.word ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function storyboardMd(plan) {
  const stats = plan.meta?.stats || {};
  const lines = [
    `# Storyboard — camera-play A-roll v1.2`,
    ``,
    `- Format: **${plan.format}**`,
    `- Edited: **${plan.durationSec.toFixed(1)}s** (source ${plan.sourceDurationSec.toFixed(1)}s)`,
    `- Silence removed: **${stats.silenceRemovedSec ?? 0}s** (${stats.silenceRemovedPct ?? 0}%)`,
    `- Clips: **${(plan.clips || []).length}** · shot changes: **${stats.shotChanges ?? 0}** · ~**${stats.secPerShot ?? "?"}s**/shot`,
    `- Motion: punch ${stats.punch ?? 0} · ratchet ${stats.ratchet ?? 0} · **push ${stats.push ?? 0}** · pull ${stats.pull ?? 0}`,
    `- Captions: **${stats.captions ?? (plan.captions || []).length}** phrases`,
    `- Focal: (${plan.globals.focal.cx}, ${plan.globals.focal.cy})`,
    ``,
    `## Shot plan (edited timeline)`,
    ``,
  ];
  for (const s of plan.shots || []) {
    lines.push(
      `- **${s.shot}** ${s.t0.toFixed(2)}–${s.t1.toFixed(2)}s @ ${s.scale}×`,
    );
  }
  lines.push(``, `## Emphasis + slow zoom`, ``);
  for (const e of plan.events || []) {
    if (e.type === "punch") {
      lines.push(
        `- **punch** @ ${e.t.toFixed(2)}s → ${e.peak}× hold ${e.hold ?? 0.4}s${e.label ? ` — ${e.label}` : ""}`,
      );
    } else if (e.type === "ratchet") {
      const steps = (e.steps || [])
        .map(([t, p]) => `${Number(t).toFixed(2)}s/${p}×`)
        .join(" → ");
      lines.push(`- **ratchet** ${steps}${e.label ? ` — ${e.label}` : ""}`);
    } else if (e.type === "push") {
      lines.push(
        `- **push (slow zoom in)** ${e.t0.toFixed(2)}–${e.t1.toFixed(2)}s → ${e.peak}×${e.label ? ` — ${e.label}` : ""}`,
      );
    } else if (e.type === "pull") {
      lines.push(
        `- **pull (slow zoom out)** ${e.t0.toFixed(2)}–${e.t1.toFixed(2)}s → ${e.to}×${e.label ? ` — ${e.label}` : ""}`,
      );
    }
  }
  if (!(plan.events || []).length) lines.push(`- (none)`);
  lines.push(``, `## Captions (sample)`, ``);
  for (const c of (plan.captions || []).slice(0, 12)) {
    lines.push(`- ${c.t0.toFixed(2)}–${c.t1.toFixed(2)}s — ${c.text}`);
  }
  if ((plan.captions || []).length > 12) {
    lines.push(`- … +${plan.captions.length - 12} more`);
  }
  lines.push(``, `Edit \`CAMERA_PLAY.json\` then run \`/a-roll\` build.`);
  return lines.join("\n");
}

function agentReplyMd(plan, projectDir, meta) {
  const rel = path.relative(ROOT, projectDir).replaceAll("\\", "/");
  const stats = plan.meta?.stats || {};
  return `# AGENT_REPLY — camera-play v1.2

## Edit plan draft

| Metric | Value |
| --- | --- |
| Source duration | ${plan.sourceDurationSec.toFixed(1)}s |
| Edited duration | **${plan.durationSec.toFixed(1)}s** |
| Silence removed | ${stats.silenceRemovedSec ?? 0}s (${stats.silenceRemovedPct ?? 0}%) |
| Media clips | ${stats.clipCount ?? (plan.clips || []).length} |
| Shot changes | ${stats.shotChanges ?? 0} (~${stats.secPerShot ?? "?"}s/shot) |
| Punch / ratchet | ${stats.punch ?? 0} / ${stats.ratchet ?? 0} |
| **Slow push / pull** | **${stats.push ?? 0} / ${stats.pull ?? 0}** |
| **Captions** | **${stats.captions ?? (plan.captions || []).length}** |

- Format: **${plan.format}** · source \`${plan.sources.aroll}\` (${meta.width}×${meta.height})
- Focal: \`(${plan.globals.focal.cx}, ${plan.globals.focal.cy})\`
- Words: **${meta.wordCount}**

## Inputs needed from you

**None** — skim \`STORYBOARD.md\` for push lines + caption density, then build.

## Next

\`\`\`powershell
node scripts/build-camera-play.mjs --out ${rel}
\`\`\`

Or tell the agent: **/a-roll** / **build this a-roll project**.
`;
}

async function ensureArollScaffold(projectDir) {
  await mkdir(path.join(projectDir, "assets"), { recursive: true });
  await mkdir(path.join(projectDir, "compositions"), { recursive: true });
  await mkdir(path.join(projectDir, "renders"), { recursive: true });
  await mkdir(path.join(projectDir, "design", "camera-play"), { recursive: true });

  const frameSrc = path.join(ROOT, "design", "camera-play", "frame.md");
  const frameDest = path.join(projectDir, "design", "camera-play", "frame.md");
  if (await exists(frameSrc)) {
    await copyFile(frameSrc, frameDest);
    if (!(await exists(path.join(projectDir, "frame.md")))) {
      await copyFile(frameSrc, path.join(projectDir, "frame.md"));
    }
  }

  const briefSrc = path.join(ROOT, "templates", "project", "BRIEF-aroll.md");
  if (!(await exists(path.join(projectDir, "BRIEF.md"))) && (await exists(briefSrc))) {
    await copyFile(briefSrc, path.join(projectDir, "BRIEF.md"));
  }

  const skillSrc = path.join(ROOT, "skills", "a-roll");
  const skillDest = path.join(projectDir, ".cursor", "skills", "a-roll");
  if (await exists(skillSrc)) {
    await mkdir(path.dirname(skillDest), { recursive: true });
    await cp(skillSrc, skillDest, { recursive: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const framework = await loadFrameworkConfig();
  const asr = resolveTranscribeOpts(framework, args);

  if (args.help || !args.out) {
    console.log(`Usage:
  node scripts/analyze-aroll.mjs --out <projectDir>
  node scripts/analyze-aroll.mjs --aroll <mp4> --out <projectDir>
  node scripts/analyze-aroll.mjs --out <projectDir> --skip-transcribe

Whisper: --model ${asr.whisperModel} --language ${asr.language}
Override: --language <code> --whisper-model <name>`);
    process.exit(args.help ? 0 : 1);
  }

  const { aroll: arollPath, projectDir: resolved } = await resolveInput(args);
  const projectDir = resolved || path.resolve(args.out);
  await ensureArollScaffold(projectDir);

  const meta = videoMeta(await ffprobeJson(arollPath));
  const durationSec = +meta.duration.toFixed(3);
  if (!durationSec) throw new Error(`Could not read duration from ${arollPath}`);

  if (meta.width && meta.height && meta.height > meta.width) {
    console.warn(
      `WARN: source looks portrait (${meta.width}×${meta.height}). Camera-play v1 expects 16:9 landscape.`,
    );
  }

  const assetsDir = path.join(projectDir, "assets");
  await mkdir(assetsDir, { recursive: true });
  const destAroll = path.join(assetsDir, "aroll.mp4");
  if (path.resolve(arollPath) !== path.resolve(destAroll)) {
    console.log(`Copying A-roll → assets/aroll.mp4 …`);
    await copyFile(arollPath, destAroll);
  }

  let words = [];
  if (args.seedTranscript) {
    console.log("Seeding transcript from --seed-transcript…");
    words = seedWordsFromText(args.seedTranscript, durationSec);
    await writeFile(
      path.join(projectDir, "transcript.json"),
      JSON.stringify(words, null, 2),
      "utf8",
    );
  } else if (!args.skipTranscribe) {
    const audioWav = path.join(projectDir, "assets", "aroll-audio.wav");
    console.log("Extracting audio…");
    await extractAudio(destAroll, audioWav);
    try {
      await transcribe(audioWav, projectDir, asr);
      words = await loadWords(projectDir);
    } catch (err) {
      console.warn(
        `WARN: transcription failed (${err.message}). Continuing without transcript.`,
      );
      await writeFile(path.join(projectDir, "transcript.json"), "[]", "utf8");
    }
  } else {
    words = await loadWords(projectDir);
    if (!words.length) {
      await writeFile(path.join(projectDir, "transcript.json"), "[]", "utf8");
    } else {
      console.log(`Reusing existing transcript (${words.length} words)…`);
    }
  }

  const edit = buildEditPlan(words, durationSec, {
    maxPunchesPerMin: framework.cameraPlay?.maxPunchesPerMin ?? 6,
    maxPeak: framework.cameraPlay?.maxPeak ?? 1.35,
    silenceSec: framework.cameraPlay?.silenceSec ?? 0.35,
    targetShotSec: framework.cameraPlay?.targetShotSec ?? 4.0,
    pushPeak: framework.cameraPlay?.pushPeak ?? 1.13,
    pushDurationSec: framework.cameraPlay?.pushDurationSec ?? 5.5,
    pushMinGapSec: framework.cameraPlay?.pushMinGapSec ?? 48,
  });
  const counts = summarizeEvents(edit.events);

  const plan = {
    version: 2,
    format: "1920x1080",
    durationSec: edit.durationSec,
    sourceDurationSec: edit.sourceDurationSec,
    sources: {
      aroll: "assets/aroll.mp4",
      audio: "aroll",
    },
    transcript: "transcript.json",
    globals: {
      styleGroup: "camera-play-aroll",
      focal: {
        cx: framework.cameraPlay?.focal?.cx ?? 0.5,
        cy: framework.cameraPlay?.focal?.cy ?? 0.42,
      },
      restScale: framework.cameraPlay?.restScale ?? 1,
      maxPeak: framework.cameraPlay?.maxPeak ?? 1.35,
      shots: {
        wide: framework.cameraPlay?.shots?.wide ?? SHOT_SCALE.wide,
        medium: framework.cameraPlay?.shots?.medium ?? SHOT_SCALE.medium,
        close: framework.cameraPlay?.shots?.close ?? SHOT_SCALE.close,
      },
      silenceSec: framework.cameraPlay?.silenceSec ?? 0.35,
      targetShotSec: framework.cameraPlay?.targetShotSec ?? 4.0,
    },
    clips: edit.clips,
    shots: edit.shots,
    events: edit.events,
    captions: edit.captions,
    meta: {
      workflow: "camera-play",
      version: "1.2",
      sourceSize: { width: meta.width, height: meta.height, fps: meta.fps },
      wordCount: words.length,
      transcriptPreview: fullTranscriptText(words).slice(0, 280),
      stats: edit.stats,
      generatedAt: new Date().toISOString(),
    },
  };

  await writeFile(
    path.join(projectDir, "CAMERA_PLAY.json"),
    JSON.stringify(plan, null, 2),
    "utf8",
  );
  await writeFile(
    path.join(projectDir, "probe.json"),
    JSON.stringify({ aroll: meta }, null, 2),
    "utf8",
  );
  await writeFile(
    path.join(projectDir, "STORYBOARD.md"),
    storyboardMd(plan),
    "utf8",
  );

  const reply = agentReplyMd(plan, projectDir, {
    width: meta.width,
    height: meta.height,
    wordCount: words.length,
  });
  await writeFile(path.join(projectDir, "AGENT_REPLY.md"), reply, "utf8");

  await writeFile(
    path.join(projectDir, "hyperframes.json"),
    JSON.stringify(
      {
        name: path.basename(projectDir),
        workflow: "camera-play",
        format: "1920x1080",
        skill: "a-roll",
        version: 2,
      },
      null,
      2,
    ),
    "utf8",
  );

  await writeFile(
    path.join(projectDir, "PROJECT_STATUS.json"),
    JSON.stringify(
      {
        name: path.basename(projectDir),
        workflow: "camera-play",
        stage: "analyzed",
        version: 2,
        clips: edit.clips.length,
        stats: edit.stats,
        counts,
        wordCount: words.length,
        analyzedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );

  console.log(
    `CAMERA_PLAY.json v1.2 → ${edit.clips.length} clips, push ${edit.stats.push}, pull ${edit.stats.pull}, captions ${edit.stats.captions}, −${edit.stats.silenceRemovedSec}s silence`,
  );
  console.log("");
  console.log("======== AGENT_REPLY ========");
  console.log(reply);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
