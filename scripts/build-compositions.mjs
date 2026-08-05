#!/usr/bin/env node
/**
 * Build HyperFrames compositions + root index.html from SCREEN_TALK.json.
 *
 * Usage:
 *   node scripts/build-compositions.mjs --out projects/odoo-agentic-studio
 */
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { loadDisplayText } from "./display-text.mjs";
import { applyExplainerOverlayDefaults } from "./explainer-overlay.mjs";
import { loadFrameworkConfig } from "./framework-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const XFADE = 0.5;

/** Set in main() after loading project aliases. */
let displayText = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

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

function headlineFromBeat(beat) {
  const raw =
    beat.overlay?.title ||
    beat.explainer?.concept ||
    beat.transcriptSlice?.text ||
    beat.id;
  const t = displayText(raw);
  if (t.length <= 72) return t;
  const cut = t.slice(0, 72);
  const sp = cut.lastIndexOf(" ");
  return (sp > 40 ? cut.slice(0, sp) : cut) + "…";
}

function isOnScreenExplainer(beat) {
  return beat.mode === "explainer-stage" && beat.overlay?.onScreen === true;
}

/** Root media layout: pip keeps screen visible; stage hides screen for tall cam. */
function visualLayoutForBeat(beat) {
  const mode = beat.mode || "explainer-stage";
  if (mode === "screen-work" || isOnScreenExplainer(beat)) return "pip";
  return "stage";
}

function eyebrowFromBeat(beat, n) {
  if (beat.overlay?.eyebrow) return displayText(beat.overlay.eyebrow);
  if (beat.mode === "demo-reconstruct") {
    const dig = beat.digression?.id || beat.capture?.localPath || "";
    if (/google-keep|keep/i.test(dig)) return "KEEP";
    if (/chatgpt/i.test(dig)) return "CHATGPT";
    if (/claude/i.test(dig)) return "CLAUDE PRICING";
    return "ASIDE";
  }
  if (beat.mode === "screen-work") return "LIVE";
  // Never ship "BEAT 01" — derive a short topic label from copy
  const raw = displayText(
    beat.overlay?.title || beat.explainer?.concept || beat.transcriptSlice?.text || "",
  );
  if (/odoo\s*studio|studio/i.test(raw)) return "ODOO STUDIO";
  if (/agentic|agentik/i.test(raw)) return "AGENTIC AI";
  if (/api/i.test(raw)) return "API KEY";
  if (/research|belajar/i.test(raw)) return "RESEARCH";
  if (/chatgpt/i.test(raw)) return "CHATGPT";
  if (/claude|pricing|subscription/i.test(raw)) return "CLAUDE";
  if (/icon/i.test(raw)) return "ICON";
  if (/komen|roadmap|usaha/i.test(raw)) return "ROADMAP";
  if (/menarik|push\s*limit|depannya/i.test(raw)) return "NEXT";
  if (/expired|verifikasi|email/i.test(raw)) return "VERIFIKASI";
  if (/toko\s*material|use\s*case/i.test(raw)) return "USE CASE";
  void n;
  return "KONSEP";
}

function cardCount(dur, text) {
  let base = 10;
  if (dur <= 30) base = 7;
  else if (dur <= 60) base = 10;
  else if (dur <= 180) base = 10;
  else if (dur <= 600) base = 16;
  else base = 28;
  const dense = /\d|USD|API|Rp|ribu|%|\$/i.test(text || "");
  const mult = dense ? 0.7 : 1.0;
  return Math.max(1, Math.round(dur / (base * mult)));
}

const STOP_WORDS = new Set(
  `oke guys pada video kali ini kita akan kembali ke topik pembahasan tapi tidak
  melakukan atau membahas cara biasa saja disini coba jadi bisa dapat yang dari dan
  dengan untuk sama sekali lain lainnya kemudian nah kalau sebelumnya itu sebatas
  apa ngasih tau bikin the a an to of in on is are we you they this that sudah belum
  ada adalah oleh sebagai lebih masih nanti ya si dimana tinggal secara langsung
  bekerja memanfaatkan memungkinkan memerlukan merlukan mengkustomisasi mendapatkan
  sebelum verifikasi misalnya sangat ribet bakal dipilih pilih pakai user login dia
  nggak bakal expired selama jam email harus caranya punya akses ke nya kalau
  disitu memungkinkan untuk dikustomisasi tanpa diperlukan`.split(/\s+/).filter(Boolean),
);

const HIGHLIGHT_RE =
  /\b(odoo(?:\s*19|\s+studio)?|studio|agentic(?:\s+ai)?|ai|api(?:\s*key)?|rpc|chatgpt|claude(?:\s+code)?|enterprise|domains?|servers?|drag(?:\s*&\s*|\s+and\s+)?drop|prompt|pricing|plans?|agent|kustomisasi|cursor|openai|anthropic|free\s+app|research|roadmap)\b/gi;

/** Curated short lines when transcript hits known concepts (house look). */
const BULLET_TEMPLATES = [
  { re: /odoo\s*studio|studio\s*apps|audio\s*studio/i, line: "Odoo Studio — kustomisasi tanpa coding" },
  { re: /agentik|agentic/i, line: "Agentic AI — prompt lalu AI eksekusi" },
  { re: /free\s*app|one\s*free|enterprise/i, line: "One Free App — Enterprise gratis" },
  { re: /\bapi\b|api\s*key|\brpc\b/i, line: "API key — akses langsung ke Odoo" },
  { re: /chatgpt|jgbt|judge\s*gpt|openai/i, line: "ChatGPT — saran saja, eksekusi manual" },
  { re: /claude|anthropic|pricing|harga\s*langganan|subscription/i, line: "Claude — plans & pricing" },
  { re: /research|resurs|belajar/i, line: "Research — agent pelajari sumber relevan" },
  { re: /odoo\s*19|udu19/i, line: "Odoo 19 — target kustomisasi" },
  { re: /drag\s*(and|&)\s*drop|drag\s*and\s*drop/i, line: "Drag & drop — tanpa coding" },
  { re: /\bodoo\b|\budu\b/i, line: "Odoo — kustomisasi dengan AI" },
];

/** Short concept bullets — curated first, then keyword templates (complete lines). */
function keywordBullets(beat, dur) {
  const curated = Array.isArray(beat.overlay?.bullets)
    ? beat.overlay.bullets.map((b) => displayText(b)).filter(Boolean)
    : [];
  // Honor authored bullets fully (cap 3) — don't truncate by duration
  if (curated.length) return curated.slice(0, 3);

  if (beat.overlay?.takeaway) {
    const t = displayText(beat.overlay.takeaway);
    if (t.includes("|")) return t.split("|").map((s) => s.trim()).filter(Boolean).slice(0, 3);
    if (t.length >= 12) return [t];
  }

  const raw = displayText(
    beat.transcriptSlice?.text || beat.explainer?.concept || "",
  );
  const want = dur >= 25 ? 3 : 2;
  const phrases = [];
  const seen = new Set();

  for (const t of BULLET_TEMPLATES) {
    if (phrases.length >= want) break;
    if (!t.re.test(raw)) continue;
    const key = t.line.toLowerCase();
    if (seen.has(key)) continue;
    const root = key.split(/\s+/)[0];
    if ([...seen].some((s) => s.startsWith(root) && root.length > 2)) continue;
    seen.add(key);
    phrases.push(t.line);
  }

  if (phrases.length < want) {
    const clauses = raw
      .split(/[,.]|(?:\s+(?:Jadi|Kemudian|Nah|Kalau|Disini|kemudian|Lalu)\s+)/i)
      .map((s) => s.trim())
      .filter((s) => s.split(/\s+/).length >= 5);
    for (const c of clauses) {
      if (phrases.length >= want) break;
      const short = simplifyBulletPhrase(c);
      // Skip truncated / incomplete tails
      if (!short || short.split(/\s+/).length < 3) continue;
      if (/\b(untuk|yang|kita|dan|atau|ini|itu|sudah|masih)\s*$/i.test(short)) continue;
      const key = short.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      phrases.push(short);
    }
  }
  if (!phrases.length) phrases.push("Inti pembahasan di beat ini");
  return phrases.slice(0, want);
}

/** Compress a clause into a short keyword-led line (≤ ~6 words). */
function simplifyBulletPhrase(clause) {
  const t = displayText(clause)
    .replace(/^(oke guys|pada video kali ini|kita akan)\s+/i, "")
    .trim();
  if (!t) return "";
  HIGHLIGHT_RE.lastIndex = 0;
  const hits = [...t.matchAll(HIGHLIGHT_RE)].map((m) => m[0].replace(/\s+/g, " "));
  if (hits.length) {
    const primary = [...hits].sort((a, b) => b.length - a.length)[0];
    const rest = t
      .replace(HIGHLIGHT_RE, " ")
      .split(/\s+/)
      .map((w) => w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, ""))
      .filter(
        (w) =>
          w &&
          w.length >= 4 &&
          !STOP_WORDS.has(w.toLowerCase()) &&
          !/^(nya|lah|kah|pun|apps)$/i.test(w),
      )
      .slice(0, 2)
      .join(" ");
    return rest ? `${primary} — ${rest}` : primary;
  }
  return t.split(/\s+/).filter(Boolean).slice(0, 5).join(" ");
}

/**
 * Highlight keywords only (plain rest). Used for bounce motion — not per-word reveal.
 * @param {string} phrase
 * @param {string} hlClass e.g. "b01-hl"
 * @param {string[]} [labelsOut] collects highlight labels in DOM order
 */
function phraseToHighlightHtml(phrase, hlClass, labelsOut, accent = "#C45C26") {
  const t = displayText(phrase);
  HIGHLIGHT_RE.lastIndex = 0;
  let matched = false;
  let html = esc(t).replace(HIGHLIGHT_RE, (m) => {
    matched = true;
    const idx = labelsOut ? labelsOut.length : 0;
    if (labelsOut) labelsOut.push(m);
    return `<span id="${hlClass}-${idx}" class="${hlClass}" data-say="${esc(m)}" style="display:inline-block;color:${accent}">${m}</span>`;
  });
  if (matched) return html;
  const parts = t.split(/(\s+)/);
  let done = false;
  return parts
    .map((p) => {
      if (done || /^\s+$/.test(p) || STOP_WORDS.has(p.toLowerCase()) || p.length < 3) {
        return esc(p);
      }
      done = true;
      const idx = labelsOut ? labelsOut.length : 0;
      if (labelsOut) labelsOut.push(p);
      return `<span id="${hlClass}-${idx}" class="${hlClass}" data-say="${esc(p)}" style="display:inline-block;color:${accent}">${esc(p)}</span>`;
    })
    .join("");
}

function normSayToken(s) {
  return displayText(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

/** Whisper / ID aliases for a highlight label → search phrases (space-separated tokens). */
function saySearchPhrases(label) {
  const n = displayText(label).toLowerCase().replace(/\s+/g, " ").trim();
  const phrases = new Set([n]);
  if (n.includes("odoo")) phrases.add(n.replace(/odoo/g, "udu"));
  if (n === "odoo studio" || n === "udu studio") {
    phrases.add("studio apps");
    phrases.add("audio studio");
  }
  if (n === "agentic ai" || n === "agentic") {
    phrases.add("agentik ai");
    phrases.add("agentik");
  }
  if (n === "prompt") {
    phrases.add("memprom");
    phrases.add("prom");
  }
  if (n === "free app") phrases.add("one free");
  if (n === "chatgpt") {
    phrases.add("jgbt");
    phrases.add("si jgbt");
  }
  if (n === "claude" || n.includes("claude")) {
    phrases.add("cloud code");
    phrases.add("claude code");
  }
  if (n === "api" || n === "api key") phrases.add("api g");
  return [...phrases];
}

/**
 * Find when a highlight is spoken inside the beat (relative to beat t0).
 * Marks consumed word indices so multiple highlights don't share one hit.
 */
function findSayTimeRel(words, t0, t1, label, consumed) {
  if (!Array.isArray(words) || !words.length) return null;
  const slice = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const s = Number(w.start ?? 0);
    const e = Number(w.end ?? s);
    if (e > t0 && s < t1) slice.push({ i, s, tok: normSayToken(w.text ?? w.word ?? "") });
  }
  if (!slice.length) return null;

  for (const phrase of saySearchPhrases(label)) {
    const tokens = phrase.split(/\s+/).map(normSayToken).filter(Boolean);
    if (!tokens.length) continue;
    for (let i = 0; i <= slice.length - tokens.length; i++) {
      const idxs = [];
      let ok = true;
      for (let j = 0; j < tokens.length; j++) {
        const cell = slice[i + j];
        if (consumed.has(cell.i)) {
          ok = false;
          break;
        }
        if (cell.tok !== tokens[j] && !cell.tok.includes(tokens[j]) && !tokens[j].includes(cell.tok)) {
          ok = false;
          break;
        }
        idxs.push(cell.i);
      }
      if (!ok) continue;
      for (const id of idxs) consumed.add(id);
      const rel = +(slice[i].s - t0).toFixed(3);
      // Keep after bullet entrance (~1s); clamp into beat
      return Math.min(Math.max(rel, 1.05), Math.max(1.1, t1 - t0 - 0.4));
    }
  }
  return null;
}

/**
 * Speech-synced bounce times for highlight labels (seconds from beat start).
 * Falls back to spaced mid-hold times — never a front-loaded burst.
 */
function bounceScheduleForLabels(labels, words, t0, t1) {
  const dur = Math.max(0.5, t1 - t0);
  const consumed = new Set();
  const times = labels.map((label) => findSayTimeRel(words, t0, t1, label, consumed));
  const missing = times.map((t, i) => (t == null ? i : -1)).filter((i) => i >= 0);
  if (missing.length) {
    const start = Math.max(1.2, dur * 0.22);
    const span = Math.max(0.8, dur * 0.55);
    missing.forEach((labelIdx, k) => {
      times[labelIdx] = +(start + ((k + 1) / (missing.length + 1)) * span).toFixed(3);
    });
  }
  return times.map((t) => +Math.min(Math.max(t, 1.05), dur - 0.35).toFixed(3));
}

/** Soft-studio cam / stage defaults — overridden by config/framework.json → SCREEN_TALK.json */
const SOFT_STUDIO_DEFAULTS = {
  stage: "#F3F1EC",
  accent: "#C45C26",
  type: "#1a1a1a",
  typeMuted: "#6a655c",
  headingFont: "Fraunces, Georgia, serif",
  bodyFont: '"DM Sans", system-ui, sans-serif',
  fontsUrl:
    "https://fonts.googleapis.com/css2?family=DM+Sans:wght@500;700;800&family=Fraunces:opsz,wght@9..144,500;700&display=swap",
  cam: { right: 64, top: 80, width: 480, height: 900, radius: 36 },
  camShadow: "0 4px 12px rgba(0,0,0,0.04), 0 28px 70px rgba(0,0,0,0.16)",
  bloom: false,
  mockRadius: 40,
  mockShadow: "0 4px 12px rgba(0,0,0,0.04), 0 28px 70px rgba(0,0,0,0.14)",
};

/** Set in main() after loading framework + project. */
let softStudio = { ...SOFT_STUDIO_DEFAULTS, cam: { ...SOFT_STUDIO_DEFAULTS.cam } };

/** House screen-work defaults — overridden by config/framework.json → SCREEN_TALK.json */
const SCREEN_WORK_DEFAULTS = {
  whiteStage: true,
  titlebar: false,
  pipBorder: false,
  bakeWindowCrop: true,
  frame: { left: 230, top: 110, width: 1460, height: 860, radius: 48 },
  pip: { right: 64, top: 634, width: 260, height: 390, radius: 20 },
  /** Optional open-window ROI in screen.mp4 source pixels (1920×1080). */
  windowCrop: null,
};

function resolveSoftStudio(framework = {}, screenTalk = {}) {
  const fw = framework.softStudio || {};
  const proj = screenTalk.softStudio || {};
  return {
    ...SOFT_STUDIO_DEFAULTS,
    ...fw,
    ...proj,
    cam: {
      ...SOFT_STUDIO_DEFAULTS.cam,
      ...(fw.cam || {}),
      ...(proj.cam || {}),
    },
  };
}

function resolveScreenWork(framework = {}, screenTalk = {}) {
  const fw = framework.screenWork || {};
  const proj = screenTalk.screenWork || {};
  const merged = {
    ...SCREEN_WORK_DEFAULTS,
    ...fw,
    ...proj,
    frame: {
      ...SCREEN_WORK_DEFAULTS.frame,
      ...(fw.frame || {}),
      ...(proj.frame || {}),
    },
    pip: {
      ...SCREEN_WORK_DEFAULTS.pip,
      ...(fw.pip || {}),
      ...(proj.pip || {}),
    },
  };
  const c = merged.windowCrop;
  if (c && Number(c.w) > 0 && Number(c.h) > 0) {
    merged.windowCrop = {
      x: Math.max(0, +c.x || 0),
      y: Math.max(0, +c.y || 0),
      w: +c.w,
      h: +c.h,
    };
  } else {
    merged.windowCrop = null;
  }
  merged.bakeWindowCrop = merged.bakeWindowCrop !== false;
  merged.screenSrc = merged.screenSrc || "assets/screen.mp4";
  return merged;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d) => {
      err += d.toString();
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.slice(-400)}`)),
    );
  });
}

/**
 * Bake open-window crop into assets/screen-float.mp4 so the float fills edge-to-edge
 * (CSS crop under HyperFrames video-inject left black letterbox bars).
 */
async function bakeScreenFloatCrop(projectDir, screenWork) {
  const crop = screenWork.windowCrop;
  if (!crop || screenWork.bakeWindowCrop === false) return screenWork;
  const w = crop.w - (crop.w % 2);
  const h = crop.h - (crop.h % 2);
  const src = path.join(projectDir, "assets", "screen.mp4");
  const dest = path.join(projectDir, "assets", "screen-float.mp4");
  await access(src);
  await runFfmpeg([
    "-i",
    src,
    "-vf",
    `crop=${w}:${h}:${crop.x}:${crop.y}`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-g",
    "30",
    "-keyint_min",
    "30",
    "-pix_fmt",
    "yuv420p",
    "-an",
    dest,
  ]);
  // Match float aspect to baked crop
  const frameW = screenWork.frame.width;
  const frameH = Math.round(frameW * (h / w));
  const frameHEven = frameH - (frameH % 2);
  console.log(`Baked screen-float.mp4 crop=${w}x${h}+${crop.x}+${crop.y} → frame ${frameW}x${frameHEven}`);
  return {
    ...screenWork,
    windowCrop: null,
    bakedCrop: { x: crop.x, y: crop.y, w, h },
    screenSrc: "assets/screen-float.mp4",
    frame: { ...screenWork.frame, height: frameHEven },
  };
}

/** Remap privacy masks from full-frame coords into baked float-crop space. */
function remapPrivacyMasksForBake(masks, baked) {
  if (!baked) return masks;
  return masks.map((m) => ({
    ...m,
    x: m.x - baked.x,
    y: m.y - baked.y,
    // Keep w/h; clip-path inset uses baked w/h as canvas
    _bakeW: baked.w,
    _bakeH: baked.h,
  }));
}

/**
 * Position screen.mp4 so an authored windowCrop ROI fills the float.
 * Percentage layer relative to the frame — more reliable than absolute px under HyperFrames video inject.
 * Slight overscan kills #111 / black rim peeks at the edges.
 */
function screenCropLayerStyle(crop) {
  if (!crop) return null;
  const wPct = +((1920 / crop.w) * 100).toFixed(4);
  const hPct = +((1080 / crop.h) * 100).toFixed(4);
  const leftPct = +((-crop.x / crop.w) * 100).toFixed(4);
  const topPct = +((-crop.y / crop.h) * 100).toFixed(4);
  return `position:absolute;left:${leftPct}%;top:${topPct}%;width:${wPct}%;height:${hPct}%;transform:scale(1.035);transform-origin:center center;`;
}

function screenVideoLayoutStyle(crop, _frameW, _frameH) {
  if (!crop) {
    return "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;";
  }
  // Fills the crop layer exactly (layer already maps ROI → frame)
  return "position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block;";
}

/** Map authored privacy ROI → % inset inside the floated surface. */
function privacyClipInset(mask, crop) {
  const canvasW = mask._bakeW || (crop ? crop.w : 1920);
  const canvasH = mask._bakeH || (crop ? crop.h : 1080);
  const ox = crop ? crop.x : 0;
  const oy = crop ? crop.y : 0;
  // When baked, mask x/y are already relative; when CSS crop, subtract crop origin
  const mx = crop && !mask._bakeW ? mask.x - ox : mask.x;
  const my = crop && !mask._bakeW ? mask.y - oy : mask.y;
  const top = +((my / canvasH) * 100).toFixed(3);
  const left = +((mx / canvasW) * 100).toFixed(3);
  const bottom = +(((canvasH - my - mask.h) / canvasH) * 100).toFixed(3);
  const right = +(((canvasW - mx - mask.w) / canvasW) * 100).toFixed(3);
  return {
    top,
    right,
    bottom,
    left,
    labelTop: +(((my + 10) / canvasH) * 100).toFixed(3),
    labelLeft: +(((mx + mask.w - 88) / canvasW) * 100).toFixed(3),
  };
}

/** 3-node concept diagram labels from beat keywords. */
function conceptNodes(beat) {
  const raw = displayText(beat.transcriptSlice?.text || beat.explainer?.concept || "");
  const hits = [...raw.matchAll(HIGHLIGHT_RE)].map((m) => m[0].replace(/\s+/g, " "));
  const uniq = [];
  for (const h of hits) {
    const k = h.toLowerCase();
    if (!uniq.some((u) => u.toLowerCase() === k)) uniq.push(h);
  }
  while (uniq.length < 3) {
    const fill = ["PROMPT", "AI AGENT", "EXECUTE"][uniq.length];
    uniq.push(fill);
  }
  return uniq.slice(0, 3).map((s) => s.toUpperCase());
}

/** Soft-studio stage wash — cream depth, no blueprint grid / blue dots. */
function softStudioStageLayer(bid, dur, track) {
  return `
      <div id="${bid}-grid" class="clip" data-start="0" data-duration="${dur}" data-track-index="${track}" style="
        position:absolute;left:0;top:0;width:1420px;height:1080px;
        background:
          radial-gradient(ellipse 80% 70% at 30% 40%, rgba(255,255,255,0.9) 0%, transparent 60%),
          radial-gradient(ellipse 50% 50% at 85% 20%, rgba(196,92,38,0.06) 0%, transparent 55%),
          linear-gradient(180deg,#F7F5F0 0%,#EDE9E1 100%);
        -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 58%, rgba(0,0,0,0.55) 78%, transparent 100%);
        mask-image: linear-gradient(90deg, #000 0%, #000 58%, rgba(0,0,0,0.55) 78%, transparent 100%);
      "></div>`;
}

/** Kept for track slot stability — soft studio has no blue ambient layer. */
function blueprintGlowLayer(_bid, _dur, _track) {
  return "";
}

/** Soft studio: no cam bloom (float shadow only). */
function camBloomLayer(_bid, _dur, _track) {
  return "";
}

const MOCKUP_DIR = path.join(ROOT, "design", "mockups", "demo");
const MOCKUP_IDS = new Set([
  "claude-pricing",
  "claude-product",
  "chatgpt",
  "chatgpt-pricing",
  "cursor-ide",
  "gemini",
  "google-keep",
]);

function demoKindForId(catalogId) {
  if (/pricing/i.test(catalogId || "")) return "pricing";
  if (catalogId === "cursor-ide") return "ide";
  if (catalogId === "google-keep") return "notes";
  return "chat";
}

/**
 * PII frost over live screen. Beat comps may be isolated from root video, so
 * backdrop-filter alone cannot blur screen.mp4 — emit clipped, filtered copies
 * of the screen on the root timeline instead (see rootPrivacyFrostHtml).
 * Optional mask.at / mask.until = absolute timeline seconds.
 */
function collectPrivacyMasks(beats, opts = {}) {
  const out = [];
  const defaultBlur = opts.defaultBlur != null ? Number(opts.defaultBlur) : 22;
  for (const beat of beats) {
    const masks = beat.privacy?.masks;
    if (!Array.isArray(masks) || !masks.length) continue;
    const beatT0 = Number(beat.t0) || 0;
    const beatT1 = Number(beat.t1) || beatT0;
    const beatGag = beat.privacy?.gag || null;
    for (const m of masks) {
      if (!m || m.x == null || m.y == null || m.w == null || m.h == null) continue;
      const id = String(m.id || "mask").replace(/[^a-z0-9_-]/gi, "");
      out.push({
        beatId: beat.id,
        id,
        x: Number(m.x),
        y: Number(m.y),
        w: Number(m.w),
        h: Number(m.h),
        at: +(m.at != null ? Number(m.at) : beatT0).toFixed(3),
        until: +(m.until != null ? Number(m.until) : beatT1).toFixed(3),
        label: m.label != null ? String(m.label) : "Private",
        blur: m.blur != null ? Number(m.blur) : defaultBlur,
        gag: Object.prototype.hasOwnProperty.call(m, "gag") ? m.gag : beatGag,
      });
    }
  }
  return out;
}

/** Option-5 style progress / quest gag inside the frost ROI (DOM only; % coords for floating screen frame). */
function privacyProgressGagHtml(m, eid) {
  const cx = +(((m.x + m.w / 2) / 1920) * 100).toFixed(3);
  const cy = +(((m.y + m.h * 0.4) / 1080) * 100).toFixed(3);
  const toastY = +(((m.y + m.h * 0.78) / 1080) * 100).toFixed(3);
  const chipW = Math.min(420, Math.max(280, m.w * 0.48));
  return `
        <div id="${eid}-chip-wrap" style="
          position:absolute;left:${cx}%;top:${cy}%;width:${chipW}px;transform:translate(-50%,-50%);
        ">
          <div id="${eid}-chip" style="
            background:rgba(10,14,20,0.78);border:1px solid rgba(255,255,255,0.18);border-radius:14px;
            padding:18px 20px 16px;box-shadow:0 16px 40px rgba(0,0,0,0.45);opacity:0;
          ">
            <div style="font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:#F5A623;font-weight:700;margin-bottom:10px;">
              Hiding PII
            </div>
            <div id="${eid}-pct" style="font-size:28px;font-weight:800;color:#fff;margin-bottom:8px;font-variant-numeric:tabular-nums;">0%</div>
            <div style="height:12px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;margin-bottom:10px;">
              <div id="${eid}-bar" style="width:0%;height:100%;border-radius:999px;background:linear-gradient(90deg,#F5A623,#ffd27a);"></div>
            </div>
            <div style="font-size:13px;color:#c5cad3;">Blur engine go brrr…</div>
          </div>
        </div>
        <div id="${eid}-toast-wrap" style="
          position:absolute;left:${cx}%;top:${toastY}%;transform:translateX(-50%);
        ">
          <div id="${eid}-toast" style="
            background:rgba(16,185,129,0.94);color:#062016;font-weight:800;font-size:15px;
            padding:10px 18px;border-radius:999px;box-shadow:0 10px 28px rgba(0,0,0,0.4);opacity:0;
            white-space:nowrap;
          ">Nice. Nobody saw that.</div>
        </div>`;
}

/**
 * Frost lives inside #root-screen-frame so ROIs track the floating window.
 * Blur videos use the same % crop layer as live screen; wash clips in frame space.
 */
function rootPrivacyFrostHtml(masks, trackStart, screenWork = SCREEN_WORK_DEFAULTS) {
  if (!masks.length) return "";
  const crop = screenWork.windowCrop;
  const cropLayer = screenCropLayerStyle(crop);
  const videoLayout = screenVideoLayoutStyle(crop);
  const screenSrc = screenWork.screenSrc || "assets/screen.mp4";
  return masks
    .map((m, i) => {
      const dur = Math.max(0.2, +(m.until - m.at).toFixed(3));
      if (m.at >= m.until) return "";
      const trackBlur = trackStart + i * 2;
      const trackWash = trackStart + i * 2 + 1;
      const eid = `privacy-${m.beatId}-${m.id}`;
      const blur = Math.max(10, Math.min(48, m.blur || 22));
      const inset = privacyClipInset(m, crop);
      const clip = `inset(${inset.top}% ${inset.right}% ${inset.bottom}% ${inset.left}% round 14px)`;
      const gagHtml = m.gag === "progress" ? privacyProgressGagHtml(m, eid) : "";
      const blurVideo = `
      <video
        id="${eid}-blur"
        class="clip"
        src="${esc(screenSrc)}"
        muted
        playsinline
        data-start="${m.at}"
        data-duration="${dur}"
        data-media-start="${m.at}"
        data-track-index="${trackBlur}"
        style="
          ${videoLayout}
          filter:blur(${blur}px) saturate(1.05);transform:scale(1.06);transform-origin:50% 50%;
          pointer-events:none;
        "
      ></video>`;
      const blurBlock = cropLayer
        ? `<div id="${eid}-crop" style="${cropLayer}z-index:4;pointer-events:none;clip-path:${clip};-webkit-clip-path:${clip};">${blurVideo}
      </div>`
        : blurVideo.replace(
            "pointer-events:none;",
            `clip-path:${clip};-webkit-clip-path:${clip};pointer-events:none;z-index:4;`,
          );
      return `
${blurBlock}
      <div id="${eid}-wash" class="clip" data-start="${m.at}" data-duration="${dur}" data-track-index="${trackWash}"
        style="
          position:absolute;inset:0;pointer-events:none;z-index:5;
          clip-path:${clip};-webkit-clip-path:${clip};
          background:linear-gradient(160deg, rgba(255,255,255,0.16) 0%, rgba(18,28,44,0.2) 55%, rgba(10,14,22,0.28) 100%);
          box-shadow:inset 0 0 0 1px rgba(255,255,255,0.22);
        ">
        <span style="
          position:absolute;top:${inset.labelTop}%;left:${inset.labelLeft}%;
          font-size:11px;letter-spacing:0.14em;text-transform:uppercase;
          color:rgba(255,255,255,0.78);font-weight:700;text-shadow:0 1px 10px rgba(0,0,0,0.65);
        ">${esc(m.label)}</span>
${gagHtml}
      </div>`;
    })
    .filter(Boolean)
    .join("\n");
}

/** GSAP for privacy.gag === "progress" (absolute timeline seconds). */
function privacyGagTimeline(masks) {
  const lines = [];
  for (const m of masks) {
    if (m.gag !== "progress") continue;
    const eid = `privacy-${m.beatId}-${m.id}`;
    const dur = Math.max(0.2, m.until - m.at);
    const chipAt = +(m.at + 0.18).toFixed(3);
    const barAt = +(m.at + 0.4).toFixed(3);
    const barDur = +Math.min(2.8, Math.max(1.2, dur * 0.45)).toFixed(3);
    const toastAt = +(barAt + barDur + 0.08).toFixed(3);
    const midAt = +(barAt + barDur * 0.72).toFixed(3);
    lines.push(`      // Privacy gag: progress (${eid})`);
    lines.push(`      if (document.querySelector("#${eid}-chip")) {`);
    lines.push(`        tl.fromTo("#${eid}-chip", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out" }, ${chipAt});`);
    lines.push(`        tl.fromTo("#${eid}-bar", { width: "0%" }, { width: "100%", duration: ${barDur}, ease: "power1.inOut" }, ${barAt});`);
    lines.push(`        tl.call(() => { const el = document.querySelector("#${eid}-pct"); if (el) el.textContent = "73%"; }, null, ${midAt});`);
    lines.push(`        tl.call(() => { const el = document.querySelector("#${eid}-pct"); if (el) el.textContent = "100%"; }, null, ${toastAt});`);
    lines.push(`        tl.fromTo("#${eid}-toast", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: "back.out(1.6)" }, ${toastAt});`);
    const fadeGagAt = +(toastAt + 1.4).toFixed(3);
    lines.push(`        tl.to(["#${eid}-chip", "#${eid}-toast"], { opacity: 0, duration: 0.4, ease: "power1.in" }, ${fadeGagAt});`);
    lines.push(`      }`);
  }
  return lines.length ? lines.join("\n") : `      /* no privacy gags */`;
}

/**
 * Absolute windows for keyboard typing SFX:
 * 1) demo-reconstruct chat/ide/notes (auto; aligns with timelineFor typeStart=0.3)
 * 2) authored beat.typingSfx[] for live screen-work ChatGPT/Claude composers
 */
function collectTypingSfxWindows(beats) {
  const out = [];
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if ((beat.mode || "") === "demo-reconstruct") {
      const kind = demoKindForId(beat.digression?.id || beat.needs?.catalogId || "");
      if (kind !== "pricing") {
        const t0 = Number(beat.t0) || 0;
        const t1 = Number(beat.t1) || t0;
        const dur = Math.max(0.5, t1 - t0);
        const typeDur = +Math.min(1.5, Math.max(0.55, dur * 0.42)).toFixed(3);
        const mountStart = i === 0 ? t0 : Math.max(0, +(t0 - XFADE * 0.5).toFixed(3));
        const at = +(mountStart + 0.3).toFixed(3);
        out.push({
          id: `typing-${beat.id}`,
          at,
          until: +(at + typeDur).toFixed(3),
          beatId: beat.id,
        });
      }
    }
    const authored = beat.typingSfx;
    if (!Array.isArray(authored)) continue;
    for (const w of authored) {
      if (!w || w.at == null || w.until == null) continue;
      const at = +Number(w.at).toFixed(3);
      const until = +Number(w.until).toFixed(3);
      if (!(until > at)) continue;
      const id = String(w.id || `typing-live-${beat.id}-${out.length}`).replace(/[^a-z0-9_-]/gi, "");
      out.push({ id, at, until, beatId: beat.id });
    }
  }
  return out;
}

function rootTypingSfxHtml(windows, trackStart, opts = {}) {
  if (!windows.length) return "";
  const src = opts.src || "assets/sfx/keyboardtyping.mp3";
  const volume = opts.volume != null ? Number(opts.volume) : 0.42;
  // House clip is short (~2.8s); tile across longer live typing windows.
  const mediaLen = Math.max(0.4, opts.mediaLen != null ? Number(opts.mediaLen) : 2.8);
  const clips = [];
  let track = trackStart;
  for (const w of windows) {
    let t = +Number(w.at).toFixed(3);
    const until = +Number(w.until).toFixed(3);
    let seg = 0;
    while (t < until - 0.05) {
      const dur = +Math.min(mediaLen, Math.max(0.2, until - t)).toFixed(3);
      const id = seg === 0 ? w.id : `${w.id}-t${seg}`;
      clips.push({ id, at: t, dur, track: track++ });
      t = +(t + dur).toFixed(3);
      seg++;
    }
  }
  return clips
    .map(
      (c) => `
      <audio
        id="${esc(c.id)}"
        class="clip"
        src="${esc(src)}"
        data-start="${c.at}"
        data-duration="${c.dur}"
        data-media-start="0"
        data-track-index="${c.track}"
        data-volume="${volume}"
      ></audio>`,
    )
    .join("\n");
}

async function loadDemoMockup(catalogId, bid, label = "Demo") {
  const id = MOCKUP_IDS.has(catalogId) ? catalogId : "fallback";
  const file = path.join(MOCKUP_DIR, `${id}.html`);
  let html;
  try {
    html = await readFile(file, "utf8");
  } catch {
    html = await readFile(path.join(MOCKUP_DIR, "fallback.html"), "utf8");
  }
  // Strip HTML comments so fragments stay clean inside comps
  html = html.replace(/<!--[\s\S]*?-->/g, "").trim();
  return html
    .replaceAll("{{bid}}", bid)
    .replaceAll("{{label}}", esc(label));
}

/**
 * Beat comps are graphics overlays only — transparent so root cam/screen show through.
 * Do not embed assets/cam.mp4 or assets/screen.mp4 here (shared once on index.html).
 */
function shellHtml(id, duration, body, timelineJs) {
  const fonts = softStudio.fontsUrl || SOFT_STUDIO_DEFAULTS.fontsUrl;
  const bodyFont = softStudio.bodyFont || SOFT_STUDIO_DEFAULTS.bodyFont;
  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="${esc(fonts)}" rel="stylesheet" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body {
        margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: transparent;
        font-family: ${bodyFont};
      }
    </style>
  </head>
  <body>
    <div
      id="root"
      data-composition-id="${esc(id)}"
      data-start="0"
      data-duration="${duration}"
      data-width="1920"
      data-height="1080"
      class="clip"
      style="position:relative;width:1920px;height:1080px;overflow:hidden;background:transparent;"
    >
${body}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
${timelineJs}
      window.__timelines["${esc(id)}"] = tl;
    </script>
  </body>
</html>
`;
}

/** Left stage — cream soft-studio wash; right edge fades so root cam float shows through. */
function leftStagePanel(bid, dur, track) {
  return softStudioStageLayer(bid, dur, track);
}

/**
 * Soft floating open-window crop on white stage (no titlebar) + cam.
 * Screen-work / glass: white stage + float. Soft-studio explainers/demo: float hidden, tall soft cam.
 * Shadow sits on #root-screen-wrap; clip/radius on #root-screen-frame (no edge ring).
 */
function rootMediaHtml(durationSec, privacyFrostInner = "", screenWork = SCREEN_WORK_DEFAULTS, initialLayout = "tall") {
  const frame = screenWork.frame || SCREEN_WORK_DEFAULTS.frame;
  const pip = screenWork.pip || SCREEN_WORK_DEFAULTS.pip;
  const tallCam = softStudio.cam || SOFT_STUDIO_DEFAULTS.cam;
  const tallShadow = softStudio.camShadow || SOFT_STUDIO_DEFAULTS.camShadow;
  const bloomOn = softStudio.bloom === true;
  const crop = screenWork.windowCrop;
  const cropLayer = screenCropLayerStyle(crop);
  const videoLayout = screenVideoLayoutStyle(crop);
  const screenSrc = screenWork.screenSrc || "assets/screen.mp4";
  const pipOn = initialLayout === "pip";
  const stageOp = pipOn ? 1 : 0;
  const floatOp = pipOn ? 1 : 0;
  const bloomOp = pipOn || !bloomOn ? 0 : 1;
  const camBox = pipOn
    ? {
        right: pip.right,
        top: pip.top,
        width: pip.width,
        height: pip.height,
        radius: `${pip.radius}px`,
        shadow: "0 4px 10px rgba(0,0,0,0.05), 0 18px 40px rgba(0,0,0,0.14)",
      }
    : {
        right: tallCam.right,
        top: tallCam.top,
        width: tallCam.width,
        height: tallCam.height,
        radius: `${tallCam.radius}px`,
        shadow: tallShadow,
      };
  const screenInner = cropLayer
    ? `
          <div id="root-screen-crop" style="${cropLayer}">
            <video
              id="root-screen"
              class="clip"
              data-start="0"
              data-duration="${durationSec}"
              data-media-start="0"
              data-track-index="1"
              src="${esc(screenSrc)}"
              muted
              playsinline
              style="${videoLayout}"
            ></video>
          </div>
${privacyFrostInner}`
    : `
          <video
            id="root-screen"
            class="clip"
            data-start="0"
            data-duration="${durationSec}"
            data-media-start="0"
            data-track-index="1"
            src="${esc(screenSrc)}"
            muted
            playsinline
            style="${videoLayout}"
          ></video>
${privacyFrostInner}`;

  return `
      <div id="root-screen-stage" style="
        position:absolute;inset:0;opacity:${stageOp};pointer-events:none;z-index:0;
        background:#ffffff;
      "></div>

      <div id="root-screen-wrap" style="
        position:absolute;left:${frame.left}px;top:${frame.top}px;
        width:${frame.width}px;height:${frame.height}px;
        border-radius:${frame.radius}px;opacity:${floatOp};z-index:1;
        box-shadow:
          0 4px 12px rgba(0,0,0,0.04),
          0 24px 64px rgba(0,0,0,0.14);
      ">
        <div id="root-screen-frame" style="
          position:absolute;inset:0;border-radius:${frame.radius}px;overflow:hidden;
          background:#1a1a1a;
        ">${screenInner}
        </div>
      </div>

      <div id="root-cam-bloom" style="
        position:absolute;right:-80px;top:-80px;width:1400px;height:1240px;z-index:2;
        background:
          radial-gradient(ellipse 55% 48% at 72% 40%, rgba(59,110,255,0.85) 0%, transparent 68%),
          radial-gradient(ellipse 48% 58% at 48% 50%, rgba(107,77,255,0.5) 0%, transparent 72%),
          radial-gradient(ellipse 42% 52% at 22% 46%, rgba(59,110,255,0.28) 0%, transparent 74%);
        filter:blur(56px);pointer-events:none;opacity:${bloomOp};
      "></div>

      <div id="root-cam-frame" style="
        position:absolute;right:${camBox.right}px;top:${camBox.top}px;width:${camBox.width}px;height:${camBox.height}px;z-index:3;
        border-radius:${camBox.radius};overflow:hidden;
        box-shadow:${camBox.shadow};
        background:#0A0A0A;
      ">
        <video
          id="root-cam"
          class="clip"
          data-start="0"
          data-duration="${durationSec}"
          data-media-start="0"
          data-track-index="2"
          src="assets/cam.mp4"
          muted
          playsinline
          style="width:100%;height:100%;object-fit:cover;object-position:center top;"
        ></video>
      </div>
`;
}

/** Morph root cam/screen layout at each beat.t0 (tall stage ↔ PiP / on-screen explainer). */
function rootLayoutTimeline(beats, screenWork = SCREEN_WORK_DEFAULTS) {
  if (!beats.length) return `      /* no layout keyframes */`;
  const pip = screenWork.pip || SCREEN_WORK_DEFAULTS.pip;
  const tallCam = softStudio.cam || SOFT_STUDIO_DEFAULTS.cam;
  const tallShadow = softStudio.camShadow || SOFT_STUDIO_DEFAULTS.camShadow;
  const bloomOn = softStudio.bloom === true;
  const lines = [
    `      const camFrame = document.querySelector("#root-cam-frame");`,
    `      const screenWrap = document.querySelector("#root-screen-wrap");`,
    `      const screenStage = document.querySelector("#root-screen-stage");`,
    `      const bloom = document.querySelector("#root-cam-bloom");`,
    `      const tall = {`,
    `        right: ${tallCam.right}, top: ${tallCam.top}, width: ${tallCam.width}, height: ${tallCam.height},`,
    `        borderRadius: "${tallCam.radius}px",`,
    `        boxShadow: ${JSON.stringify(tallShadow)},`,
    `      };`,
    `      const pip = {`,
    `        right: ${pip.right}, top: ${pip.top}, width: ${pip.width}, height: ${pip.height},`,
    `        borderRadius: "${pip.radius}px",`,
    `        boxShadow: "0 4px 10px rgba(0,0,0,0.05), 0 18px 40px rgba(0,0,0,0.14)",`,
    `      };`,
    `      const bloomEnabled = ${bloomOn ? "true" : "false"};`,
    `      function applyLayout(layout, at, dur) {`,
    `        const isPip = layout === "pip";`,
    `        const geom = isPip ? pip : tall;`,
    `        const bloomTarget = isPip || !bloomEnabled ? 0 : 1;`,
    `        if (dur < 0.01) {`,
    `          if (camFrame) gsap.set(camFrame, geom);`,
    `          if (screenWrap) gsap.set(screenWrap, { opacity: isPip ? 1 : 0 });`,
    `          if (screenStage) gsap.set(screenStage, { opacity: isPip ? 1 : 0 });`,
    `          if (bloom) gsap.set(bloom, { opacity: bloomTarget });`,
    `          return;`,
    `        }`,
    `        if (camFrame) tl.to(camFrame, { ...geom, duration: dur, ease: "power2.inOut" }, at);`,
    `        if (screenWrap) tl.to(screenWrap, { opacity: isPip ? 1 : 0, duration: dur, ease: "power2.inOut" }, at);`,
    `        if (screenStage) tl.to(screenStage, { opacity: isPip ? 1 : 0, duration: dur, ease: "power2.inOut" }, at);`,
    `        if (bloom) tl.to(bloom, { opacity: bloomTarget, duration: dur, ease: "power2.inOut" }, at);`,
    `      }`,
  ];
  const first = beats[0];
  lines.push(`      // Seed from first beat (instant gsap.set — no black flash)`);
  lines.push(`      applyLayout(${JSON.stringify(visualLayoutForBeat(first))}, 0, 0);`);
  for (let i = 1; i < beats.length; i++) {
    const b = beats[i];
    const prev = beats[i - 1];
    const layout = visualLayoutForBeat(b);
    const prevLayout = visualLayoutForBeat(prev);
    if (layout === prevLayout) continue;
    const at = +Number(b.t0).toFixed(3);
    lines.push(`      applyLayout(${JSON.stringify(layout)}, ${at}, 0.45);`);
  }
  return lines.join("\n");
}

function explainerBody(beat, n, dur, t0, words = []) {
  const accent = softStudio.accent || SOFT_STUDIO_DEFAULTS.accent;
  const type = softStudio.type || SOFT_STUDIO_DEFAULTS.type;
  const headingFont = softStudio.headingFont || SOFT_STUDIO_DEFAULTS.headingFont;
  const eyebrow = eyebrowFromBeat(beat, n);
  const kicker = displayText(beat.overlay?.title || "konsep");
  const bid = beat.id;
  const onScreen = isOnScreenExplainer(beat);
  const bullets = keywordBullets(beat, dur);
  const nodes = conceptNodes(beat);
  const hlClass = `${bid}-hl`;
  const hlLabels = [];
  const bulletPrimaryHlIndex = [];
  const textShadow = onScreen
    ? "text-shadow:0 2px 18px rgba(0,0,0,0.85), 0 0 4px rgba(0,0,0,0.9);"
    : "";
  const bulletColor = onScreen ? "rgba(255,255,255,0.92)" : "#2a2a2a";
  const bulletHtml = bullets
    .map((phrase, i) => {
      const before = hlLabels.length;
      const phraseHtml = phraseToHighlightHtml(phrase, hlClass, hlLabels, accent);
      bulletPrimaryHlIndex.push(before < hlLabels.length ? before : -1);
      return `
          <div id="${bid}-bullet-${i}" class="${bid}-bullet" style="
            display:flex;align-items:flex-start;gap:14px;margin-top:${i === 0 ? 0 : 18}px;
            font-weight:700;font-size:${onScreen ? 28 : 26}px;line-height:1.25;color:${bulletColor};max-width:900px;
            opacity:0;${textShadow}
          ">
            <span style="flex:0 0 10px;width:10px;height:10px;margin-top:12px;border-radius:999px;background:${accent};"></span>
            <span>${phraseHtml}</span>
          </div>`;
    })
    .join("");
  const bounceAts = bounceScheduleForLabels(hlLabels, words, beat.t0, beat.t1);
  const bulletAts = bulletPrimaryHlIndex.map((hi, i) => {
    const say = hi >= 0 ? bounceAts[hi] : null;
    if (say != null) return +Math.max(0.85, say - 0.22).toFixed(3);
    const d = Math.max(0.5, beat.t1 - beat.t0);
    return +(Math.max(0.85, d * 0.22) + ((i + 1) / (bullets.length + 1)) * d * 0.5).toFixed(3);
  });

  void t0;
  void n;

  if (onScreen) {
    // Glass cards over live screen — no opaque stage / concept diagram
    const body = `
      <div id="${bid}-stage-content" class="clip" data-start="0" data-duration="${dur}" data-track-index="0"
        style="position:absolute;left:48px;top:56px;width:1180px;max-width:1180px;pointer-events:none;">
        <div id="${bid}-card" style="
          display:inline-block;max-width:1100px;padding:28px 36px 32px;
          border-radius:20px;background:rgba(5,7,10,0.42);
          box-shadow:0 16px 48px rgba(0,0,0,0.35);
          backdrop-filter:blur(2px);
        ">
          <div id="${bid}-eyebrow" style="font-weight:800;font-size:16px;letter-spacing:0.16em;color:${accent};text-transform:uppercase;${textShadow}">
            ${esc(eyebrow)}
          </div>
          <div id="${bid}-headline-row" style="display:flex;align-items:center;gap:14px;margin-top:12px;margin-bottom:22px;">
            <div id="${bid}-kicker" style="font-family:${headingFont};font-weight:500;font-size:36px;line-height:1.15;color:#fff;${textShadow}">
              ${esc(kicker)}
            </div>
          </div>
          <div id="${bid}-bullets">${bulletHtml}</div>
        </div>
      </div>
`;
    return { body, bounceAts, bulletAts };
  }

  const nodeHtml = nodes
    .map(
      (label, i) => `
          <div id="${bid}-c-node-${i}" style="
            flex:1;padding:20px;border-radius:20px;background:#fff;
            box-shadow:0 10px 30px rgba(0,0,0,0.06);font-weight:800;font-size:17px;color:${type};
          ">
            <em style="display:block;font-style:normal;color:${accent};font-size:11px;letter-spacing:0.14em;margin-bottom:8px;">0${i + 1}</em>
            ${esc(label)}
          </div>`,
    )
    .join("");

  const body = `
      ${leftStagePanel(bid, dur, 0)}

      <div id="${bid}-stage-content" class="clip" data-start="0" data-duration="${dur}" data-track-index="2"
        style="position:absolute;left:80px;top:160px;width:1000px;max-width:1000px;">
        <div id="${bid}-eyebrow" style="font-weight:800;font-size:16px;letter-spacing:0.16em;color:${accent};text-transform:uppercase;">
          ${esc(eyebrow)}
        </div>
        <div id="${bid}-kicker" style="
          font-family:${headingFont};font-weight:500;font-size:56px;line-height:1.1;color:${type};
          margin:18px 0 28px;max-width:14ch;
        ">${esc(kicker)}</div>
        <div id="${bid}-concept" style="display:flex;gap:14px;margin-bottom:40px;">
          ${nodeHtml}
        </div>
        <div id="${bid}-bullets">${bulletHtml}</div>
      </div>
`;
  return { body, bounceAts, bulletAts };
}

function screenBody(beat, n, dur, t0) {
  const eyebrow = eyebrowFromBeat(beat, n);
  const title = esc(headlineFromBeat(beat));
  const showBand = dur >= 2.5;
  const bid = beat.id;
  const headingFont = softStudio.headingFont || SOFT_STUDIO_DEFAULTS.headingFont;
  // Overlay only — screen + cam PiP live on root index
  // Privacy frost is rooted on index (blurred screen crop), not here
  void t0;
  return `
      ${
        showBand
          ? `<div id="top-band" class="clip" data-start="0" data-duration="${dur}" data-track-index="0"
        style="position:absolute;left:48px;top:28px;max-width:1100px;pointer-events:none;">
        <div id="${bid}-eyebrow" style="font-weight:800;font-size:14px;letter-spacing:0.14em;color:#C45C26;text-transform:uppercase;">
          ${esc(eyebrow)}
        </div>
        <div id="${bid}-headline" style="margin-top:6px;font-family:${headingFont};font-weight:500;font-size:28px;line-height:1.2;color:#1a1a1a;">
          ${title}
        </div>
      </div>`
          : `<!-- screen-work overlay: root owns screen + cam PiP -->`
      }
`;
}

async function demoBody(beat, n, dur, t0) {
  const accent = softStudio.accent || SOFT_STUDIO_DEFAULTS.accent;
  const type = softStudio.type || SOFT_STUDIO_DEFAULTS.type;
  const headingFont = softStudio.headingFont || SOFT_STUDIO_DEFAULTS.headingFont;
  const mockRadius = softStudio.mockRadius ?? SOFT_STUDIO_DEFAULTS.mockRadius;
  const mockShadow = softStudio.mockShadow || SOFT_STUDIO_DEFAULTS.mockShadow;
  const eyebrow = eyebrowFromBeat(beat, n);
  const title = esc(headlineFromBeat(beat));
  const bid = beat.id;
  const catalogId = beat.digression?.id || beat.needs?.catalogId || "";
  const label =
    beat.overlay?.eyebrow ||
    beat.digression?.hint ||
    catalogId ||
    "Demo";
  const mockHtml = await loadDemoMockup(catalogId, bid, label);
  void t0;
  return `
      ${leftStagePanel(bid, dur, 0)}

      <div id="${bid}-aside-label" class="clip" data-start="0" data-duration="${dur}" data-track-index="2"
        style="position:absolute;left:80px;top:48px;max-width:1100px;">
        <div id="${bid}-eyebrow" style="font-weight:800;font-size:14px;letter-spacing:0.14em;color:${accent};text-transform:uppercase;">
          ${esc(eyebrow)}
        </div>
        <div id="${bid}-headline" style="margin-top:4px;font-family:${headingFont};font-weight:500;font-size:38px;color:${type};">${title}</div>
      </div>

      <!-- Mock stage: soft-float product DOM — cam lives on root -->
      <div id="${bid}-mock-stage" class="clip" data-start="0" data-duration="${dur}" data-track-index="3" style="
        position:absolute;left:80px;top:130px;width:1160px;height:820px;
        border-radius:${mockRadius}px;overflow:hidden;
        box-shadow:${mockShadow};
        background:#111;
      ">
        ${mockHtml}
      </div>
`;
}

function timelineFor(mode, dur = 8, bid = "beat", opts = {}) {
  if (mode === "screen-work") {
    return `      if (document.querySelector("#top-band")) {
        tl.from("#top-band", { opacity: 0, y: -12, duration: 0.4, ease: "power2.out" }, 0.1);
      }`;
  }
  if (mode === "demo-reconstruct") {
    const kind = opts.demoKind || "chat";
    const typeDur = Math.min(1.5, Math.max(0.55, dur * 0.42)).toFixed(2);
    const cursorMove = Math.min(1.1, Math.max(0.35, dur * 0.28)).toFixed(2);
    const typeEnd = (0.3 + Number(typeDur)).toFixed(2);
    const rippleAt = (Number(typeEnd) + Number(cursorMove) * 0.85).toFixed(2);
    const replyAt = (Number(rippleAt) + 0.2).toFixed(2);
    const caretRepeats = Math.max(2, Math.floor(dur * 2));

    if (kind === "pricing") {
      const hopAt = Math.min(1.2, Math.max(0.45, dur * 0.35)).toFixed(2);
      const pulseAt = (Number(hopAt) + 0.15).toFixed(2);
      return `      if (document.querySelector("#${bid}-mock-stage")) {
        tl.from("#${bid}-mock-stage", { opacity: 0, y: 18, scale: 0.98, duration: 0.4, ease: "power2.out" }, 0.04);
      }
      if (document.querySelector("#${bid}-plan-free")) {
        tl.from(["#${bid}-plan-free", "#${bid}-plan-featured", "#${bid}-plan-max", "#${bid}-plan-team"].filter((s) => document.querySelector(s)), {
          opacity: 0, y: 22, duration: 0.45, stagger: 0.1, ease: "power2.out",
        }, 0.2);
      }
      if (document.querySelector("#${bid}-demo-cursor")) {
        tl.fromTo("#${bid}-demo-cursor", { x: -160, y: -90 }, { x: 0, y: 0, duration: ${hopAt}, ease: "power2.inOut" }, 0.35);
      }
      if (document.querySelector("#${bid}-cursor-ripple")) {
        tl.fromTo("#${bid}-cursor-ripple", { scale: 0.35, opacity: 0.95 }, { scale: 2.6, opacity: 0, duration: 0.5, ease: "power2.out" }, ${pulseAt});
      }
      if (document.querySelector("#${bid}-plan-featured")) {
        tl.to("#${bid}-plan-featured", {
          scale: 1.04,
          boxShadow: "0 0 36px rgba(245,166,35,0.35)",
          duration: 0.45,
          yoyo: true,
          repeat: 1,
          ease: "power2.out",
        }, ${pulseAt});
      }
      if (document.querySelector("#${bid}-plan-cta")) {
        tl.to("#${bid}-plan-cta", { scale: 0.96, duration: 0.12, yoyo: true, repeat: 1, ease: "power1.inOut" }, ${pulseAt});
      }`;
    }

    // chat + ide + notes: type into composer, cursor to send, reply fade-in
    return `      if (document.querySelector("#${bid}-mock-stage")) {
        tl.from("#${bid}-mock-stage", { opacity: 0, y: 18, scale: 0.98, duration: 0.4, ease: "power2.out" }, 0.04);
      }
      if (document.querySelector("#${bid}-composer-text")) {
        tl.set("#${bid}-type-caret", { opacity: 1 }, 0.28);
        tl.fromTo("#${bid}-composer-text", { maxWidth: 0 }, { maxWidth: 560, duration: ${typeDur}, ease: "none" }, 0.3);
        tl.to("#${bid}-type-caret", { opacity: 0, duration: 0.12, repeat: ${caretRepeats}, yoyo: true, ease: "none" }, 0.45);
      }
      if (document.querySelector("#${bid}-demo-cursor")) {
        tl.fromTo("#${bid}-demo-cursor", { x: -180, y: -100 }, { x: 0, y: 0, duration: ${cursorMove}, ease: "power2.inOut" }, ${typeEnd});
      }
      if (document.querySelector("#${bid}-cursor-ripple")) {
        tl.fromTo("#${bid}-cursor-ripple", { scale: 0.35, opacity: 0.95 }, { scale: 2.6, opacity: 0, duration: 0.5, ease: "power2.out" }, ${rippleAt});
      }
      if (document.querySelector("#${bid}-send")) {
        tl.to("#${bid}-send", { scale: 0.9, duration: 0.12, yoyo: true, repeat: 1, ease: "power1.inOut" }, ${rippleAt});
      }
      if (document.querySelector("#${bid}-reply")) {
        tl.fromTo("#${bid}-reply", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.45, ease: "power2.out" }, ${replyAt});
      }`;
  }
  // explainer-stage: bullets + highlight bounce synced to spoken word times
  const bounceAts = Array.isArray(opts.bounceAts) ? opts.bounceAts : [];
  const bulletAts = Array.isArray(opts.bulletAts) ? opts.bulletAts : [];
  const bulletJs = bulletAts
    .map(
      (at, i) => `      if (document.querySelector("#${bid}-bullet-${i}")) {
        tl.fromTo("#${bid}-bullet-${i}",
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: 0.4, ease: "power2.out" },
          ${Number(at).toFixed(3)});
      }`,
    )
    .join("\n");
  const bounceJs = bounceAts
    .map(
      (at, i) => `      if (document.querySelector("#${bid}-hl-${i}")) {
        tl.to("#${bid}-hl-${i}", {
          scale: 1.14,
          duration: 0.32,
          yoyo: true,
          repeat: 1,
          ease: "back.out(2)",
          transformOrigin: "50% 50%",
        }, ${Number(at).toFixed(3)});
      }`,
    )
    .join("\n");
  return `      ["#${bid}-c-node-0","#${bid}-c-node-1","#${bid}-c-node-2"].forEach((sel, i) => {
        if (document.querySelector(sel)) {
          tl.from(sel, { opacity: 0, y: 16, scale: 0.92, duration: 0.45, ease: "power2.out" }, 0.15 + i * 0.12);
        }
      });
      if (document.querySelector("#${bid}-stage-content")) {
        tl.from("#${bid}-eyebrow", { opacity: 0, x: -12, duration: 0.35, ease: "power2.out" }, 0.28);
        if (document.querySelector("#${bid}-kicker")) {
          tl.from("#${bid}-kicker", { opacity: 0, y: 14, duration: 0.45, ease: "power2.out" }, 0.36);
        }
        if (document.querySelector("#${bid}-headline-row")) {
          tl.from("#${bid}-headline-row", { opacity: 0, x: -12, duration: 0.35, ease: "power2.out" }, 0.42);
        }
      }
      // Speech-synced bullet appear + highlight bounce
${bulletJs || `      /* no bullet schedule */`}
${bounceJs || `      /* no highlight bounce schedule */`}
      if (document.querySelector("#${bid}-c-node-1") && ${dur} > 3) {
        tl.to("#${bid}-c-node-1", { scale: 1.04, duration: 0.55, yoyo: true, repeat: 1, ease: "sine.inOut", transformOrigin: "50% 50%" }, 1.4);
      }`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.out) {
    console.log("Usage: node scripts/build-compositions.mjs --out projects/<slug>");
    process.exit(args.help ? 0 : 1);
  }
  const projectDir = path.resolve(args.out);
  const stPath = path.join(projectDir, "SCREEN_TALK.json");
  await access(stPath);
  displayText = await loadDisplayText(projectDir);
  const framework = await loadFrameworkConfig();
  const screenTalk = JSON.parse(await readFile(stPath, "utf8"));
  softStudio = resolveSoftStudio(framework, screenTalk);
  const beats = applyExplainerOverlayDefaults(screenTalk.beats || [], {
    maxGlassSec: framework.explainerOverlay?.maxGlassSec,
  });
  screenTalk.beats = beats;
  const missingBullets = beats.filter(
    (b) =>
      (b.mode || "") === "explainer-stage" &&
      (!Array.isArray(b.overlay?.bullets) || !b.overlay.bullets.length),
  );
  if (missingBullets.length) {
    console.warn(
      `\nWARN: ${missingBullets.length} explainer beat(s) missing overlay.bullets — Gate 0.5 incomplete:`,
    );
    for (const b of missingBullets) {
      console.warn(`  - ${b.id} (${b.t0}-${b.t1}s) → author complete bullets in SCREEN_TALK.json`);
    }
    console.warn(
      "  See skills/screen-talk/references/copy-and-aliases.md (or user said skip copy).\n",
    );
  }
  const durationSec = Number(screenTalk.durationSec || beats.at(-1)?.t1 || 0);
  let words = [];
  try {
    const trPath = path.join(projectDir, screenTalk.transcript || "transcript.json");
    words = JSON.parse(await readFile(trPath, "utf8"));
    if (!Array.isArray(words)) words = [];
  } catch {
    words = [];
  }

  const compsDir = path.join(projectDir, "compositions");
  await mkdir(compsDir, { recursive: true });

  const mounts = [];
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    const n = i + 1;
    const t0 = +Number(beat.t0).toFixed(3);
    const t1 = +Number(beat.t1).toFixed(3);
    const dur = +Math.max(0.5, t1 - t0).toFixed(3);
    const mode = beat.mode || "explainer-stage";
    const id = beat.id;

    let body;
    let bounceAts = [];
    let bulletAts = [];
    let demoKind = "chat";
    if (mode === "screen-work") {
      body = screenBody(beat, n, dur, t0);
    } else if (mode === "demo-reconstruct") {
      body = await demoBody(beat, n, dur, t0);
      demoKind = demoKindForId(beat.digression?.id || beat.needs?.catalogId || "");
    } else {
      const built = explainerBody(beat, n, dur, t0, words);
      body = built.body;
      bounceAts = built.bounceAts;
      bulletAts = built.bulletAts;
    }

    const html = shellHtml(id, dur, body, timelineFor(mode, dur, id, { bounceAts, bulletAts, demoKind }));
    await writeFile(path.join(compsDir, `${id}.html`), html, "utf8");

    // Mild overlap for A↔B crossfade feel
    // Tracks 0–2 reserved on index: cam-audio, root-screen, root-cam
    const start = i === 0 ? t0 : Math.max(0, +(t0 - XFADE * 0.5).toFixed(3));
    const mountDur = +(dur + (i === 0 || i === beats.length - 1 ? XFADE * 0.5 : XFADE)).toFixed(3);
    mounts.push({ id, start, mountDur, track: i + 3 });
  }

  const mountHtml = mounts
    .map(
      (m) => `      <div
        id="layer-${esc(m.id)}"
        class="clip"
        data-composition-id="${esc(m.id)}"
        data-composition-src="compositions/${esc(m.id)}.html"
        data-start="${m.start}"
        data-duration="${m.mountDur}"
        data-track-index="${m.track}"
      ></div>`,
    )
    .join("\n");

  let screenWork = resolveScreenWork(framework, screenTalk);
  try {
    screenWork = await bakeScreenFloatCrop(projectDir, screenWork);
  } catch (err) {
    console.warn(`WARN: could not bake screen-float crop (${err.message}) — falling back to CSS crop`);
  }
  const privacyMasks = remapPrivacyMasksForBake(
    collectPrivacyMasks(beats, {
      defaultBlur: framework.privacy?.defaultBlur,
    }),
    screenWork.bakedCrop,
  );
  const privacyFrostHtml = rootPrivacyFrostHtml(privacyMasks, beats.length + 3, screenWork);
  const privacyGagJs = privacyGagTimeline(privacyMasks);
  const typingWindows = collectTypingSfxWindows(beats);
  const demoSfx = framework.demoSfx || {};
  const sfxRel = demoSfx.typing || "design/sfx/keyboardtyping.mp3";
  const sfxSrc = path.isAbsolute(sfxRel) ? sfxRel : path.join(ROOT, sfxRel);
  const sfxBase = path.basename(sfxSrc);
  const typingSfxHtml = rootTypingSfxHtml(
    typingWindows,
    beats.length + 3 + Math.max(2, privacyMasks.length * 2),
    { src: `assets/sfx/${sfxBase}`, volume: demoSfx.volume ?? 0.42 },
  );

  // Ensure typing SFX asset exists in the project
  try {
    const sfxDestDir = path.join(projectDir, "assets", "sfx");
    const sfxDest = path.join(sfxDestDir, sfxBase);
    await mkdir(sfxDestDir, { recursive: true });
    await writeFile(sfxDest, await readFile(sfxSrc));
  } catch (err) {
    if (typingWindows.length) {
      console.warn(`WARN: could not copy typing SFX (${err.message})`);
    }
  }

  const initialLayout = visualLayoutForBeat(beats[0] || {});
  const rootBg = initialLayout === "pip" ? "#ffffff" : softStudio.stage || SOFT_STUDIO_DEFAULTS.stage;
  const fonts = softStudio.fontsUrl || SOFT_STUDIO_DEFAULTS.fontsUrl;
  const bodyFont = softStudio.bodyFont || SOFT_STUDIO_DEFAULTS.bodyFont;
  const projectName = path.basename(projectDir);
  const index = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>${esc(projectName)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="${esc(fonts)}" rel="stylesheet" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body {
        margin: 0; width: 1920px; height: 1080px; overflow: hidden; background: ${rootBg};
        font-family: ${bodyFont};
      }
      #root {
        position: relative; width: 1920px; height: 1080px; overflow: hidden; background: ${rootBg};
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
      <audio
        id="cam-audio"
        class="clip"
        src="assets/cam.mp4"
        data-start="0"
        data-duration="${durationSec}"
        data-media-start="0"
        data-track-index="0"
        data-volume="1"
      ></audio>
${rootMediaHtml(durationSec, privacyFrostHtml, screenWork, initialLayout)}
${typingSfxHtml}
${mountHtml}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const tl = gsap.timeline({ paused: true });
${rootLayoutTimeline(beats, screenWork)}
${privacyGagJs}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;

  await writeFile(path.join(projectDir, "index.html"), index, "utf8");

  // Stamp hyperframes + status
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
    workflow: "screen-talk",
    format: "1920x1080",
    skill: "screen-talk",
    sharedRootMedia: true,
    builtAt: new Date().toISOString(),
    beats: beats.length,
  };
  await writeFile(hfPath, JSON.stringify(hf, null, 2), "utf8");

  await writeFile(
    path.join(projectDir, "PROJECT_STATUS.json"),
    JSON.stringify(
      {
        name: projectName,
        workflow: "screen-talk",
        stage: "built",
        beats: beats.length,
        blockedNeeds: 0,
        compositions: beats.length,
        sharedRootMedia: true,
        builtAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );

  console.log(`Built ${beats.length} compositions → ${compsDir}`);
  console.log(`Root index.html duration=${durationSec}s (shared cam/screen at root)`);
  console.log(`Next: cd ${path.relative(ROOT, projectDir)} && npx hyperframes lint && npx hyperframes check`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
