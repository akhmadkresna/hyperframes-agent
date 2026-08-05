#!/usr/bin/env node
/**
 * Build HyperFrames index.html from CAMERA_PLAY.json
 * v1.1.x: silence clips + W/M/C hard cuts + punches + slow push/pull
 * v1.2: phrase captions
 *
 * Usage:
 *   node scripts/build-camera-play.mjs --out projects/my-aroll
 */
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SHOT_SCALE } from "./camera-play-map.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function normalizeClips(plan) {
  if (Array.isArray(plan.clips) && plan.clips.length) {
    return plan.clips.map((c) => ({
      id: c.id,
      t0: +Number(c.t0).toFixed(3),
      t1: +Number(c.t1).toFixed(3),
      srcStart: +Number(c.srcStart).toFixed(3),
      srcEnd: +Number(c.srcEnd).toFixed(3),
    }));
  }
  const dur = +Number(plan.durationSec || 0).toFixed(3);
  return [{ id: "c01", t0: 0, t1: dur, srcStart: 0, srcEnd: dur }];
}

function shotScaleAt(t, shots, rest) {
  for (const s of shots) {
    if (t >= s.t0 - 0.001 && t < s.t1 - 0.001) return Number(s.scale);
  }
  return rest;
}

/**
 * Mixed hard sets (shots/punches) + eased tweens (push/pull).
 * @returns {{ hard: {t,scale}[], tweens: {t0,t1,from,to,ease}[] }}
 */
function buildMotionPlan(plan) {
  const durationSec = +Number(plan.durationSec || 0);
  const maxPeak = Number(plan.globals?.maxPeak ?? 1.35);
  const shots = Array.isArray(plan.shots) ? plan.shots : [];
  const events = Array.isArray(plan.events) ? plan.events : [];
  const rest = Number(plan.globals?.shots?.medium ?? SHOT_SCALE.medium);
  const clampS = (s) => Math.min(maxPeak, Math.max(1, Number(s)));

  /** @type {{ t: number, scale: number }[]} */
  const hard = [];
  /** @type {{ t0: number, t1: number, from: number, to: number, ease: string }[]} */
  const tweens = [];

  const addHard = (t, scale) => {
    const key = +Number(t).toFixed(3);
    if (key < -0.01 || key > durationSec + 0.05) return;
    hard.push({ t: key, scale: clampS(scale) });
  };

  addHard(0, shots[0]?.scale ?? rest);
  for (const s of shots) addHard(s.t0, s.scale);

  for (const e of events) {
    if (e.type === "punch") {
      const t = Number(e.t);
      const hold = Number(e.hold ?? 0.45);
      addHard(t, e.peak);
      addHard(t + hold, shotScaleAt(t + hold, shots, rest));
    } else if (e.type === "ratchet") {
      const steps = e.steps || [];
      for (let i = 0; i < steps.length; i++) {
        const [t, peak] = steps[i];
        addHard(t, peak);
        if (i === steps.length - 1) {
          addHard(t + Number(e.hold ?? 0.35), shotScaleAt(t + 0.35, shots, rest));
        }
      }
    } else if (e.type === "push") {
      const t0 = Number(e.t0);
      const t1 = Number(e.t1);
      const from = shotScaleAt(t0, shots, rest);
      const to = clampS(Math.max(from + 0.04, Number(e.peak ?? from * 1.08)));
      tweens.push({
        t0,
        t1,
        from,
        to,
        ease: e.ease || "sine.inOut",
      });
      // Ensure we start at from
      addHard(t0, from);
    } else if (e.type === "pull") {
      const t0 = Number(e.t0);
      const t1 = Number(e.t1);
      const from = clampS(e.from ?? shotScaleAt(t0, shots, rest));
      const to = clampS(e.to ?? SHOT_SCALE.wide);
      tweens.push({
        t0,
        t1,
        from,
        to,
        ease: e.ease || "sine.inOut",
      });
      addHard(t0, from);
    }
  }

  // Dedupe hard keys (last wins)
  const map = new Map();
  for (const h of hard.sort((a, b) => a.t - b.t)) map.set(h.t, h.scale);
  return {
    hard: [...map.entries()].map(([t, scale]) => ({ t, scale })),
    tweens,
    rest,
  };
}

function gsapMotionJs(motion) {
  const lines = [
    `      const cam = document.querySelector("#aroll-wrap");`,
    `      gsap.set(cam, { scale: ${motion.rest}, transformOrigin: "var(--focal-x) var(--focal-y)" });`,
  ];
  for (const h of motion.hard) {
    if (h.t <= 0) {
      lines.push(`      gsap.set(cam, { scale: ${h.scale} });`);
    } else {
      lines.push(`      tl.set(cam, { scale: ${h.scale} }, ${h.t.toFixed(3)});`);
    }
  }
  for (const tw of motion.tweens) {
    const dur = Math.max(0.2, +(tw.t1 - tw.t0).toFixed(3));
    lines.push(
      `      tl.fromTo(cam, { scale: ${tw.from} }, { scale: ${tw.to}, duration: ${dur}, ease: "${tw.ease}" }, ${tw.t0.toFixed(3)});`,
    );
  }
  return lines.join("\n");
}

function captionHtml(captions) {
  if (!captions?.length) return "";
  return captions
    .map((c, i) => {
      const dur = Math.max(0.2, +(c.t1 - c.t0).toFixed(3));
      const id = `cap-${String(i + 1).padStart(3, "0")}`;
      return `      <div
        id="${id}"
        class="clip caption-slot"
        data-start="${c.t0}"
        data-duration="${dur}"
        data-track-index="${200 + (i % 40)}"
      ><div class="caption-inner">${esc(c.text)}</div></div>`;
    })
    .join("\n");
}

function captionGsapJs(captions) {
  if (!captions?.length) return "";
  const lines = [`      // Caption pop-ins (animate inner; clip shell owns visibility)`];
  for (let i = 0; i < captions.length; i++) {
    const c = captions[i];
    const inner = `#cap-${String(i + 1).padStart(3, "0")} .caption-inner`;
    const end = +Number(c.t1).toFixed(3);
    const fadeAt = +Math.max(c.t0 + 0.2, c.t1 - 0.18).toFixed(3);
    lines.push(
      `      tl.fromTo("${inner}", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.22, ease: "power2.out" }, ${c.t0.toFixed(3)});`,
    );
    if (end - c.t0 > 0.55) {
      lines.push(
        `      tl.to("${inner}", { opacity: 0, y: -6, duration: 0.18, ease: "power1.in" }, ${fadeAt});`,
      );
    }
    lines.push(`      tl.set("${inner}", { opacity: 0 }, ${end});`);
  }
  return lines.join("\n");
}

function buildIndexHtml(plan, projectName) {
  const clips = normalizeClips(plan);
  const durationSec = +(
    plan.durationSec ?? (clips.length ? clips[clips.length - 1].t1 : 0)
  ).toFixed(3);
  const cx = Number(plan.globals?.focal?.cx ?? 0.5);
  const cy = Number(plan.globals?.focal?.cy ?? 0.42);
  const focalX = `${+(cx * 100).toFixed(2)}%`;
  const focalY = `${+(cy * 100).toFixed(2)}%`;
  const motion = buildMotionPlan(plan);
  const captions = Array.isArray(plan.captions) ? plan.captions : [];
  const camJs = gsapMotionJs(motion);
  const capJs = captionGsapJs(captions);

  const audioHtml = clips
    .map((c, i) => {
      const dur = Math.max(0.05, +(c.t1 - c.t0 - 0.001).toFixed(3));
      return `      <audio
        id="aud-${esc(c.id)}"
        class="clip"
        src="assets/aroll.mp4"
        data-start="${c.t0}"
        data-duration="${dur}"
        data-media-start="${c.srcStart}"
        data-track-index="${10 + i}"
        data-volume="1"
      ></audio>`;
    })
    .join("\n");

  const videoHtml = clips
    .map((c) => {
      const dur = Math.max(0.05, +(c.t1 - c.t0 - 0.001).toFixed(3));
      return `        <video
          id="vid-${esc(c.id)}"
          class="clip"
          src="assets/aroll.mp4"
          data-start="${c.t0}"
          data-duration="${dur}"
          data-media-start="${c.srcStart}"
          data-track-index="${30 + Number(String(c.id).replace(/\D/g, "") || 0)}"
          muted
          playsinline
        ></video>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>${esc(projectName)}</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body {
        margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: #000;
      }
      #root {
        position: relative;
        width: 1920px;
        height: 1080px;
        overflow: hidden;
        background: #000;
        --focal-x: ${focalX};
        --focal-y: ${focalY};
      }
      #aroll-stage {
        position: absolute;
        inset: 0;
        overflow: hidden;
      }
      #aroll-wrap {
        position: absolute;
        inset: 0;
        width: 1920px;
        height: 1080px;
        will-change: transform;
      }
      #aroll-wrap video {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .caption-slot {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 96px;
        display: flex;
        justify-content: center;
        pointer-events: none;
      }
      .caption-inner {
        max-width: 1400px;
        padding: 14px 28px;
        font-family: "Segoe UI", system-ui, sans-serif;
        font-size: 42px;
        font-weight: 700;
        line-height: 1.25;
        color: #fff;
        text-align: center;
        text-shadow: 0 2px 12px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.9);
        white-space: pre-wrap;
      }
    </style>
  </head>
  <body>
    <div
      id="root"
      data-composition-id="main"
      data-start="0"
      data-duration="${durationSec}"
      data-width="1920"
      data-height="1080"
    >
${audioHtml}
      <div id="aroll-stage" data-track-index="1">
        <div id="aroll-wrap">
${videoHtml}
        </div>
      </div>
${captionHtml(captions)}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
${camJs}
${capJs}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.out) {
    console.log(`Usage:
  node scripts/build-camera-play.mjs --out <projectDir>`);
    process.exit(args.help ? 0 : 1);
  }

  const projectDir = path.resolve(args.out);
  const planPath = path.join(projectDir, "CAMERA_PLAY.json");
  if (!(await exists(planPath))) {
    throw new Error(
      `Missing CAMERA_PLAY.json — run: node scripts/analyze-aroll.mjs --out ${args.out}`,
    );
  }
  if (!(await exists(path.join(projectDir, "assets", "aroll.mp4")))) {
    throw new Error(`Missing assets/aroll.mp4 in ${projectDir}`);
  }

  const plan = JSON.parse(await readFile(planPath, "utf8"));
  if (plan.format !== "1920x1080") {
    throw new Error(`Expected format 1920x1080, got ${plan.format}`);
  }

  await mkdir(path.join(projectDir, "compositions"), { recursive: true });
  await mkdir(path.join(projectDir, "renders"), { recursive: true });

  const projectName = path.basename(projectDir);
  const clips = normalizeClips(plan);
  const html = buildIndexHtml(plan, projectName);
  await writeFile(path.join(projectDir, "index.html"), html, "utf8");

  const stats = plan.meta?.stats || {};
  const shotCounts = { wide: 0, medium: 0, close: 0 };
  for (const s of plan.shots || []) {
    if (shotCounts[s.shot] != null) shotCounts[s.shot] += 1;
  }

  await writeFile(
    path.join(projectDir, "compositions", "camera-play-meta.html"),
    `<!doctype html><html lang="id"><head><meta charset="UTF-8" /><title>camera-play meta</title></head>
<body><div data-composition-id="camera-play-meta" data-start="0" data-duration="0.1" data-width="1920" data-height="1080">
<p style="color:#fff;font:14px sans-serif;padding:24px;line-height:1.5">
Camera-play v1.1.x + v1.2 — ${clips.length} clips, ${(plan.shots || []).length} shots,
push ${stats.push ?? 0}, captions ${stats.captions ?? (plan.captions || []).length}.
</p></div></body></html>`,
    "utf8",
  );

  const hfPath = path.join(projectDir, "hyperframes.json");
  let hf = {};
  try {
    hf = JSON.parse(await readFile(hfPath, "utf8"));
  } catch {
    hf = {};
  }
  hf = {
    ...hf,
    name: projectName,
    workflow: "camera-play",
    format: "1920x1080",
    skill: "a-roll",
    version: "1.2",
    builtAt: new Date().toISOString(),
    clips: clips.length,
    shotCounts,
    captions: (plan.captions || []).length,
    durationSec: plan.durationSec,
    sourceDurationSec: plan.sourceDurationSec,
  };
  await writeFile(hfPath, JSON.stringify(hf, null, 2), "utf8");

  await writeFile(
    path.join(projectDir, "PROJECT_STATUS.json"),
    JSON.stringify(
      {
        name: projectName,
        workflow: "camera-play",
        stage: "built",
        version: "1.2",
        clips: clips.length,
        shotCounts,
        stats: plan.meta?.stats || null,
        builtAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );

  console.log(
    `Built camera-play v1.2 → ${Number(plan.durationSec).toFixed(1)}s, ${clips.length} clips, push ${stats.push ?? 0}, captions ${(plan.captions || []).length}`,
  );
  console.log(`Next: cd ${path.relative(ROOT, projectDir)} && npx hyperframes lint`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
