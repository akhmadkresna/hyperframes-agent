#!/usr/bin/env node
/**
 * Ingest cam + screen → project with SCREEN_TALK.json, STORYBOARD.md, transcript, design.
 *
 * Usage:
 *   npm run analyze -- --out projects/my-talk
 *     (reads footage/cam.mp4 + footage/screen.mp4 from the project)
 *   npm run analyze -- --cam path/cam.mp4 --screen path/screen.mp4 --out projects/my-talk
 *   npm run analyze -- --out projects/my-talk --skip-transcribe
 */
import { spawn } from "node:child_process";
import {
  copyFile,
  cp,
  mkdir,
  readFile,
  writeFile,
  access,
  readdir,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeScreenActivity } from "./activity.mjs";
import {
  applyDigressions,
  loadDigressionCatalog,
} from "./digression.mjs";
import {
  loadFrameworkConfig,
  resolveTranscribeOpts,
} from "./framework-config.mjs";
import { applyExplainerOverlayDefaults } from "./explainer-overlay.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const MAX_DRIFT_SEC = 0.1;

const CAM_NAMES = ["cam.mp4", "webcam.mp4", "camera.mp4"];
const SCREEN_NAMES = ["screen.mp4", "screen-record.mp4", "desktop.mp4"];

function parseArgs(argv) {
  const out = { skipTranscribe: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--cam") out.cam = argv[++i];
    else if (a === "--screen") out.screen = argv[++i];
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

/** Build fake word timings spanning duration for digression smoke tests. */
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

async function firstExisting(dir, names) {
  for (const name of names) {
    const p = path.join(dir, name);
    try {
      await access(p);
      return p;
    } catch {
      /* continue */
    }
  }
  return null;
}

/** Resolve cam/screen from explicit paths or project footage/ (then assets/). */
async function resolveInputs(args) {
  if (args.cam && args.screen) {
    return {
      cam: path.resolve(args.cam),
      screen: path.resolve(args.screen),
      projectDir: args.out ? path.resolve(args.out) : null,
    };
  }
  if (!args.out) {
    throw new Error(
      "Provide --out <project> (with footage/) or both --cam and --screen.",
    );
  }
  const projectDir = path.resolve(args.out);
  const footageDir = path.join(projectDir, "footage");
  const assetsDir = path.join(projectDir, "assets");

  const cam =
    (args.cam && path.resolve(args.cam)) ||
    (await firstExisting(footageDir, CAM_NAMES)) ||
    (await firstExisting(assetsDir, CAM_NAMES));
  const screen =
    (args.screen && path.resolve(args.screen)) ||
    (await firstExisting(footageDir, SCREEN_NAMES)) ||
    (await firstExisting(assetsDir, SCREEN_NAMES));

  if (!cam || !screen) {
    let listing = "";
    try {
      const files = await readdir(footageDir);
      listing = files.length ? files.join(", ") : "(empty)";
    } catch {
      listing = "(no footage/ folder — run: npm run new -- <name>)";
    }
    throw new Error(
      `Missing cam and/or screen MP4.\n` +
        `Expected under ${footageDir}:\n` +
        `  cam: ${CAM_NAMES.join(" | ")}\n` +
        `  screen: ${SCREEN_NAMES.join(" | ")}\n` +
        `Found: ${listing}`,
    );
  }
  return { cam, screen, projectDir };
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
      else reject(new Error(`${cmd} ${args.join(" ")} → ${code}\n${stderr.slice(-1200)}`));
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

function sliceTranscript(words, t0, t1) {
  if (!Array.isArray(words)) return { start: t0, end: t1, text: "" };
  const slice = words.filter((w) => {
    const s = Number(w.start ?? w.begin ?? 0);
    const e = Number(w.end ?? s);
    return e > t0 && s < t1;
  });
  const text = slice
    .map((w) => w.text ?? w.word ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return { start: t0, end: t1, text };
}

function densityHint(text) {
  if (!text) return "medium";
  const nums = (text.match(/\d+(\.\d+)?%?/g) || []).length;
  const sentences = text.split(/[.!?]+/).filter(Boolean).length;
  if (nums >= 3 || sentences >= 6) return "high";
  if (sentences <= 1) return "low";
  return "medium";
}

function segmentsToBeats(segments, durationSec, words) {
  const beats = [];
  let idx = 1;
  const segs =
    segments.length && segments[0].t1 > 0
      ? segments
      : [{ kind: "idle", t0: 0, t1: durationSec, meanEnergy: 0 }];

  // Extend last segment to full duration
  if (segs.length) segs[segs.length - 1].t1 = Math.max(segs[segs.length - 1].t1, durationSec);

  for (const seg of segs) {
    const t0 = Math.max(0, +seg.t0.toFixed(3));
    const t1 = Math.min(durationSec, +seg.t1.toFixed(3));
    if (t1 - t0 < 0.4) continue;

    const active = seg.kind === "active";
    const mode = active ? "screen-work" : "explainer-stage";
    const transcriptSlice = sliceTranscript(words, t0, t1);
    const dens = densityHint(transcriptSlice.text);

    const beat = {
      id: `b${String(idx).padStart(2, "0")}`,
      t0,
      t1,
      mode,
      layout: mode,
      primary: active ? "screen" : "graphics",
      reason: active
        ? `screen_active meanEnergy=${seg.meanEnergy?.toFixed?.(2) ?? seg.meanEnergy}`
        : `screen_idle meanEnergy=${seg.meanEnergy?.toFixed?.(2) ?? seg.meanEnergy}`,
      transcriptSlice,
      cam: {
        orientation: "portrait",
        placement: active ? "pip-br" : "right-vignette",
      },
      overlay: {
        eyebrow: null,
        title: null,
        wantCards: dens !== "low",
        takeaway: null,
      },
      enhance: {
        ops: [],
        roi: null,
        cursorPath: null,
        highlights: [],
      },
      hf: {
        rules: [],
        blueprint: null,
        borrow: active ? null : "faceless-explainer",
      },
    };

    if (!active) {
      beat.explainer = {
        concept: transcriptSlice.text.slice(0, 120) || "Explain the idea",
        visual: dens === "high" ? "numbered-steps" : "kinetic-type",
        assets: [],
      };
    }

    beats.push(beat);
    idx++;
  }

  if (!beats.length) {
    beats.push({
      id: "b01",
      t0: 0,
      t1: durationSec,
      mode: "explainer-stage",
      layout: "explainer-stage",
      primary: "graphics",
      reason: "fallback_full_duration",
      transcriptSlice: sliceTranscript(words, 0, durationSec),
      cam: { orientation: "portrait", placement: "right-vignette" },
      overlay: { eyebrow: null, title: null, wantCards: true, takeaway: null },
      enhance: { ops: [], roi: null, cursorPath: null, highlights: [] },
      explainer: {
        concept: "Full-clip explainer",
        visual: "kinetic-type",
        assets: [],
      },
      hf: { rules: [], blueprint: null, borrow: "faceless-explainer" },
    });
  }

  return beats;
}

function storyboardMarkdown(screenTalk) {
  const lines = [
    "---",
    `format: ${screenTalk.format}`,
    `duration: ${screenTalk.durationSec}s`,
    "message: Screen-talk adapter draft",
    "arc: explainer-stage ↔ screen-work ↔ demo-reconstruct",
    "audience: TBD",
    "mode: collaborative",
    "---",
    "",
  ];

  for (const beat of screenTalk.beats) {
    const n = Number(beat.id.replace(/\D/g, "")) || 1;
    const title =
      beat.mode === "screen-work"
        ? "Screen work"
        : beat.mode === "demo-reconstruct"
          ? "Demo reconstruct"
          : "Explainer stage";
    const dur = (beat.t1 - beat.t0).toFixed(1);
    lines.push(`## Frame ${n} — ${title}`);
    lines.push("");
    lines.push(`- status: outline`);
    lines.push(`- scene: ${beat.mode} (${beat.reason})`);
    lines.push(`- duration: ${dur}s`);
    lines.push(`- transition_in: crossfade`);
    lines.push(`- voiceover: ${JSON.stringify(beat.transcriptSlice?.text || "")}`);
    lines.push(`- mode: ${beat.mode}`);
    lines.push(`- layout: ${beat.layout}`);
    lines.push(`- cam_placement: ${beat.cam.placement}`);
    lines.push(`- t0: ${beat.t0}`);
    lines.push(`- t1: ${beat.t1}`);
    lines.push(`- src: compositions/${beat.id}.html`);
    if (beat.needs?.kind === "demo-mockup" || beat.mode === "demo-reconstruct") {
      lines.push(`- mockup: ${beat.digression?.id || beat.needs?.catalogId || "fallback"}`);
    }
    if (beat.needs?.status === "blocked") {
      lines.push(`- needs: ${beat.needs.kind || "blocked"}`);
    }
    lines.push("");
    if (beat.explainer?.concept) {
      lines.push(`Explainer concept: ${beat.explainer.concept}`);
      lines.push("");
    }
    lines.push("");
  }
  return lines.join("\n");
}

async function copyDesign(projectDir) {
  await mkdir(path.join(projectDir, "design", "recipes"), { recursive: true });
  await mkdir(path.join(projectDir, "design", "references"), { recursive: true });
  await copyFile(
    path.join(ROOT, "design", "DESIGN.md"),
    path.join(projectDir, "DESIGN.md"),
  );
  await copyFile(
    path.join(ROOT, "design", "frame.md"),
    path.join(projectDir, "frame.md"),
  );
  await cp(
    path.join(ROOT, "design", "recipes"),
    path.join(projectDir, "design", "recipes"),
    { recursive: true },
  );
  await cp(
    path.join(ROOT, "design", "mockups"),
    path.join(projectDir, "design", "mockups"),
    { recursive: true },
  );
  await cp(
    path.join(ROOT, "design", "references"),
    path.join(projectDir, "design", "references"),
    { recursive: true },
  );
}

async function writeBrief(projectDir, durationSec) {
  const brief = `---
workflow: screen-talk
flow: companion
storyboard: yes
message: Screen-talk project from adapter
audience: ""
length: ${Math.round(durationSec)}s
---

# Brief

## Intent

Portrait webcam + screen recording → HyperFrames using house layouts \`explainer-stage\`, \`screen-work\`, and \`demo-reconstruct\` (catalog mockup DOM).

## Assets

- \`assets/cam.mp4\` — portrait webcam (audio source)
- \`assets/screen.mp4\` — screen recording

## Customizations

- Trust \`SCREEN_TALK.json\` modes and timings.
- Chrome from \`DESIGN.md\` / \`design/recipes/\` — no freestyle, no clinical Swiss.
`;
  await writeFile(path.join(projectDir, "BRIEF.md"), brief, "utf8");
}

async function extractAudio(camPath, audioOut) {
  await run("ffmpeg", [
    "-y",
    "-i",
    camPath,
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

/**
 * When re-analyzing, preserve skipped digressions. Mockups are auto-ready — do not remount legacy capture blocks.
 */
async function remountResolvedDigressions(projectDir, beats) {
  const stPath = path.join(projectDir, "SCREEN_TALK.json");
  let prev;
  try {
    prev = JSON.parse(await readFile(stPath, "utf8"));
  } catch {
    return beats;
  }
  const byId = new Map();
  for (const b of prev.beats || []) {
    const id = b.digression?.id || b.needs?.catalogId;
    if (!id) continue;
    const status = b.needs?.status || b.capture?.status;
    if (status === "ready" || status === "captured" || status === "skipped") {
      byId.set(id, b);
    }
  }
  if (!byId.size) return beats;

  for (const beat of beats) {
    const id = beat.digression?.id || beat.needs?.catalogId;
    if (!id || !byId.has(id)) continue;
    const old = byId.get(id);
    // Preserve explicit skip; ignore legacy live-capture blocks (mockups are auto-ready)
    if (old.needs?.status === "skipped") {
      beat.needs = { ...old.needs };
      if (old.mode === "explainer-stage") {
        beat.mode = "explainer-stage";
        beat.layout = "explainer-stage";
        beat.primary = "graphics";
      }
    }
  }
  return beats;
}

function collectNeeds(beats, opts = {}) {
  const items = [];
  for (const beat of beats) {
    // Only explicitly blocked needs — demo-reconstruct uses catalog mockups (auto-ready)
    if (beat.needs && beat.needs.status === "blocked") {
      items.push({
        beatId: beat.id,
        t0: beat.t0,
        t1: beat.t1,
        mode: beat.mode,
        reason: beat.reason,
        ...beat.needs,
      });
    }
  }
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    blockedCount: items.length,
    items,
    note:
      items.length === 0
        ? "No extra inputs blocked. You can proceed to /screen-talk build."
        : "Resolve blocked items (or say skip) before building those beats.",
  };
}

function needsMarkdown(needs, projectDir) {
  const lines = [
    "# NEEDS - inputs before build",
    "",
    `Project: \`${path.basename(projectDir)}\``,
    "",
  ];
  if (!needs.items.length) {
    lines.push("**None blocked.** Reply in chat: ready for `/screen-talk`.");
    lines.push("");
    return lines.join("\n");
  }
  lines.push("## Blocked - provide in chat or edit this file");
  lines.push("");
  lines.push("| Beat | Time | Why | Provide |");
  lines.push("| --- | --- | --- | --- |");
  for (const it of needs.items) {
    const time = `${it.t0}s-${it.t1}s`;
    const provide =
      it.kind === "live-capture-url"
        ? `URL to capture${it.suggestedUrl ? ` (suggested: ${it.suggestedUrl})` : ""} - or say **skip**`
        : it.kind || "input";
    lines.push(
      `| ${it.beatId} | ${time} | ${it.hint || it.reason || ""} | ${provide} |`,
    );
  }
  lines.push("");
  lines.push(
    "After you paste URLs, re-run analyze or tell the agent to mark needs ready, then `/screen-talk`.",
  );
  lines.push("");
  return lines.join("\n");
}

function explainerCopyGaps(beats) {
  return (beats || []).filter((b) => {
    if ((b.mode || "") !== "explainer-stage") return false;
    const bullets = b.overlay?.bullets;
    return !Array.isArray(bullets) || bullets.length === 0;
  });
}

function copyTodoMarkdown(projectDir, screenTalk) {
  const gaps = explainerCopyGaps(screenTalk.beats);
  const lines = [
    "# COPY_TODO — before first build",
    "",
    `Project: \`${path.basename(projectDir)}\``,
    "",
    "Framework Gate 0.5 (`skills/screen-talk/references/copy-and-aliases.md`):",
    "",
    "1. Add footage whisper fixes → `config/display-aliases.json`",
    "2. Author complete `overlay.eyebrow` / `title` / `bullets` for each row below",
    "",
  ];
  if (!gaps.length) {
    lines.push("**None.** All explainer beats already have `overlay.bullets`.");
    lines.push("");
    return lines.join("\n");
  }
  lines.push("| Beat | Time | Mode | Draft voiceover (fix) |");
  lines.push("| --- | --- | --- | --- |");
  for (const b of gaps) {
    const slice = String(b.transcriptSlice?.text || b.explainer?.concept || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100);
    lines.push(
      `| ${b.id} | ${b.t0}s-${b.t1}s | ${b.overlay?.onScreen ? "glass" : "stage/auto"} | ${slice}${slice.length >= 100 ? "…" : ""} |`,
    );
  }
  lines.push("");
  lines.push("Clear this list before draft QA.");
  lines.push("");
  return lines.join("\n");
}

/** Block the agent must paste into the user-facing chat reply after analyze. */
function agentReplyText(projectDir, screenTalk, needs) {
  const rel = path.relative(ROOT, projectDir).replaceAll("\\", "/");
  const modeSummary = screenTalk.beats
    .map((b) => `${b.id} ${b.mode} (${b.t0}-${b.t1}s)`)
    .join("\n- ");
  const copyGaps = explainerCopyGaps(screenTalk.beats);
  const lines = [
    "### Analyze complete",
    "",
    `Project: \`${rel}\``,
    `Duration: ${screenTalk.durationSec}s | Beats: ${screenTalk.beats.length}`,
    "",
    "**Beat plan:**",
    `- ${modeSummary || "(none)"}`,
    "",
  ];
  if (needs.items.length === 0) {
    lines.push("**User inputs needed:** none for digressions/mockups.");
  } else {
    lines.push("**Inputs needed from you before build:**");
    lines.push("");
    for (const it of needs.items) {
      lines.push(
        `- **${it.beatId}** (${it.t0}s-${it.t1}s) - ${it.hint || it.reason}`,
      );
      if (it.kind === "live-capture-url") {
        lines.push(
          `  - Paste a **live capture URL**` +
            (it.suggestedUrl ? ` (suggested: ${it.suggestedUrl})` : "") +
            `, or say **skip** (falls back to explainer-stage).`,
        );
      }
    }
    lines.push("");
    lines.push(`Also written to \`${rel}/NEEDS.md\`.`);
  }
  lines.push("");
  lines.push("**Agent next (framework default — before build):**");
  lines.push(
    "1. Scan transcript → write `config/display-aliases.json` for product mishears",
  );
  lines.push(
    "2. Author complete explainer `overlay.bullets` (see `COPY_TODO.md` / `copy-and-aliases.md`)",
  );
  if (copyGaps.length) {
    lines.push(
      `   → **${copyGaps.length} explainer beat(s) still need bullets:** ${copyGaps.map((b) => b.id).join(", ")}`,
    );
  } else {
    lines.push("   → Explainer bullets already present.");
  }
  lines.push("");
  if (needs.items.length > 0) {
    lines.push(
      "Do not start the HyperFrames build until blocked needs are resolved or skipped.",
    );
  }
  return lines.join("\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const framework = await loadFrameworkConfig();
  const asr = resolveTranscribeOpts(framework, args);
  if (args.help || (!args.out && !(args.cam && args.screen))) {
    console.log(`Usage:
  npm run analyze -- --out <projectDir>
      (uses <project>/footage/cam.mp4 + footage/screen.mp4)
  npm run analyze -- --cam <cam.mp4> --screen <screen.mp4> --out <projectDir>
  npm run analyze -- --out <projectDir> --skip-transcribe

Cam VO language (framework default): ${asr.language} (${framework.cam?.languageName || "Bahasa Indonesia"})
Whisper: --model ${asr.whisperModel} --language ${asr.language}
Override: --language <code> --whisper-model <name>`);
    process.exit(args.help ? 0 : 1);
  }

  let camPath;
  let screenPath;
  let projectDir;
  try {
    const resolved = await resolveInputs(args);
    camPath = resolved.cam;
    screenPath = resolved.screen;
    projectDir = resolved.projectDir || path.resolve(args.out);
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }

  await access(camPath);
  await access(screenPath);

  console.log("Probing media…");
  const camMeta = videoMeta(await ffprobeJson(camPath));
  const screenMeta = videoMeta(await ffprobeJson(screenPath));

  const drift = Math.abs(camMeta.duration - screenMeta.duration);
  if (drift > MAX_DRIFT_SEC) {
    console.error(
      `Duration mismatch: cam=${camMeta.duration.toFixed(3)}s screen=${screenMeta.duration.toFixed(3)}s drift=${drift.toFixed(3)}s (max ${MAX_DRIFT_SEC}s)`,
    );
    process.exit(2);
  }

  const portrait = camMeta.height > camMeta.width;
  if (!portrait) {
    console.warn(
      `WARN: cam is not portrait (${camMeta.width}x${camMeta.height}). House layouts expect portrait; will letterbox in compositions.`,
    );
  }

  const durationSec = Math.min(camMeta.duration, screenMeta.duration);

  await mkdir(path.join(projectDir, "assets"), { recursive: true });
  await mkdir(path.join(projectDir, "compositions"), { recursive: true });
  await mkdir(path.join(projectDir, "renders"), { recursive: true });

  console.log("Copying assets…");
  await copyFile(camPath, path.join(projectDir, "assets", "cam.mp4"));
  await copyFile(screenPath, path.join(projectDir, "assets", "screen.mp4"));

  console.log("Copying house design…");
  await copyDesign(projectDir);
  await writeBrief(projectDir, durationSec);

  console.log("Analyzing screen activity…");
  const activity = await analyzeScreenActivity(
    path.join(projectDir, "assets", "screen.mp4"),
  );
  // Clamp segment end to duration
  for (const s of activity.segments) {
    s.t1 = Math.min(s.t1, durationSec);
  }
  await writeFile(
    path.join(projectDir, "activity.json"),
    JSON.stringify(activity, null, 2),
    "utf8",
  );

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
    console.log("Extracting cam audio + transcribing…");
    const audioWav = path.join(projectDir, "assets", "cam-audio.wav");
    try {
      await extractAudio(path.join(projectDir, "assets", "cam.mp4"), audioWav);
      await transcribe(audioWav, projectDir, asr);
      words = await loadWords(projectDir);
    } catch (err) {
      console.warn(
        `WARN: transcription failed (${err.message}). Continuing without transcript. Re-run without --skip-transcribe when hyperframes/whisper is available.`,
      );
      await writeFile(path.join(projectDir, "transcript.json"), "[]", "utf8");
    }
  } else {
    // Reuse existing transcript (e.g. re-run digression after catalog edits).
    words = await loadWords(projectDir);
    if (!words.length) {
      await writeFile(path.join(projectDir, "transcript.json"), "[]", "utf8");
    } else {
      console.log(`Reusing existing transcript (${words.length} words)…`);
    }
  }

  console.log("Detecting digressions…");
  let catalog;
  try {
    const localCat = path.join(projectDir, "catalog", "digressions.json");
    await access(localCat);
    catalog = await loadDigressionCatalog(localCat);
  } catch {
    catalog = await loadDigressionCatalog();
  }
  // Copy default catalog into project for editing
  try {
    await mkdir(path.join(projectDir, "catalog"), { recursive: true });
    const dest = path.join(projectDir, "catalog", "digressions.json");
    try {
      await access(dest);
    } catch {
      await copyFile(
        path.join(ROOT, "catalog", "digressions.json"),
        dest,
      );
    }
  } catch {
    /* ignore */
  }
  const beats0 = segmentsToBeats(activity.segments, durationSec, words);
  let beats = applyDigressions(beats0, words, catalog, durationSec);
  beats = await remountResolvedDigressions(projectDir, beats);
  beats = applyExplainerOverlayDefaults(beats, {
    maxGlassSec: framework.explainerOverlay?.maxGlassSec,
  });
  const screenTalk = {
    version: 1,
    format: "1920x1080",
    durationSec: +durationSec.toFixed(3),
    sources: {
      cam: "assets/cam.mp4",
      screen: "assets/screen.mp4",
      audio: "cam",
    },
    transcript: "transcript.json",
    globals: {
      styleGroup: "dark-tech-tutorial",
      defaultLayout: beats[0]?.layout || "explainer-stage",
      density: "auto",
      camOrientation: "portrait",
      camLanguage: asr.language,
      camLanguageName: framework.cam?.languageName || "Bahasa Indonesia",
    },
    beats,
  };

  await writeFile(
    path.join(projectDir, "probe.json"),
    JSON.stringify(
      { cam: camMeta, screen: screenMeta, portraitCam: portrait, driftSec: drift },
      null,
      2,
    ),
    "utf8",
  );

  const needs = collectNeeds(beats);

  await writeFile(
    path.join(projectDir, "SCREEN_TALK.json"),
    JSON.stringify(screenTalk, null, 2),
    "utf8",
  );
  await writeFile(
    path.join(projectDir, "STORYBOARD.md"),
    storyboardMarkdown(screenTalk),
    "utf8",
  );

  // Lightweight hyperframes.json marker for resume
  await writeFile(
    path.join(projectDir, "hyperframes.json"),
    JSON.stringify(
      {
        name: path.basename(projectDir),
        workflow: "screen-talk",
        format: "1920x1080",
      },
      null,
      2,
    ),
    "utf8",
  );

  await writeFile(
    path.join(projectDir, "NEEDS.json"),
    JSON.stringify(needs, null, 2),
    "utf8",
  );
  await writeFile(
    path.join(projectDir, "NEEDS.md"),
    needsMarkdown(needs, projectDir),
    "utf8",
  );
  const reply = agentReplyText(projectDir, screenTalk, needs);
  await writeFile(path.join(projectDir, "AGENT_REPLY.md"), reply, "utf8");
  await writeFile(
    path.join(projectDir, "COPY_TODO.md"),
    copyTodoMarkdown(projectDir, screenTalk),
    "utf8",
  );

  await writeFile(
    path.join(projectDir, "PROJECT_STATUS.json"),
    JSON.stringify(
      {
        name: path.basename(projectDir),
        workflow: "screen-talk",
        stage: needs.blockedCount ? "needs-input" : "analyzed",
        camLanguage: asr.language,
        transcribe: {
          engine: asr.engine,
          model: asr.whisperModel,
          language: asr.language,
        },
        beats: beats.length,
        blockedNeeds: needs.blockedCount,
        explainerCopyGaps: explainerCopyGaps(beats).length,
        analyzedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );

  console.log(`\nDone → ${projectDir}`);
  console.log(`  beats: ${beats.length}`);
  console.log(
    `  modes: ${beats.map((b) => b.mode).join(", ") || "(none)"}`,
  );
  console.log(`  blocked needs: ${needs.blockedCount}`);
  console.log("\n---------- AGENT_REPLY (paste into chat) ----------\n");
  console.log(reply);
  console.log("\n----------------------------------------------------");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
