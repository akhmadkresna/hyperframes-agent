#!/usr/bin/env node
/**
 * Framework defaults (cam language, whisper, …).
 * Loaded by analyze / new-project; override via CLI flags when needed.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "config", "framework.json");

const FALLBACK = {
  version: 1,
  cam: {
    language: "id",
    languageName: "Bahasa Indonesia",
  },
  transcribe: {
    engine: "whisper",
    model: "small",
    language: "id",
    avoidEnglishOnlyModels: true,
  },
  explainerOverlay: {
    maxGlassSec: 15,
  },
  privacy: {
    defaultBlur: 22,
    defaultGag: "progress",
  },
  demoSfx: {
    typing: "design/sfx/keyboardtyping.mp3",
    volume: 0.42,
  },
  screenWork: {
    whiteStage: true,
    titlebar: false,
    pipBorder: false,
    bakeWindowCrop: true,
    frame: { left: 230, top: 110, width: 1460, height: 860, radius: 48 },
    pip: { right: 64, top: 634, width: 260, height: 390, radius: 20 },
    windowCrop: null,
  },
  softStudio: {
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
  },
};

export async function loadFrameworkConfig() {
  try {
    const raw = await readFile(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return {
      ...FALLBACK,
      ...parsed,
      screenWork: {
        ...FALLBACK.screenWork,
        ...(parsed.screenWork || {}),
        frame: { ...FALLBACK.screenWork.frame, ...(parsed.screenWork?.frame || {}) },
        pip: { ...FALLBACK.screenWork.pip, ...(parsed.screenWork?.pip || {}) },
      },
      softStudio: {
        ...FALLBACK.softStudio,
        ...(parsed.softStudio || {}),
        cam: { ...FALLBACK.softStudio.cam, ...(parsed.softStudio?.cam || {}) },
      },
      path: CONFIG_PATH,
    };
  } catch {
    return { ...FALLBACK, path: CONFIG_PATH };
  }
}

export function resolveTranscribeOpts(framework, cli = {}) {
  const t = framework.transcribe || FALLBACK.transcribe;
  let model = cli.whisperModel || t.model || "small";
  // Cam is always Bahasa Indonesia — never default to *.en models.
  if (t.avoidEnglishOnlyModels !== false && /\.en$/i.test(model)) {
    model = model.replace(/\.en$/i, "") || "small";
  }
  return {
    engine: cli.engine || t.engine || "whisper",
    whisperModel: model,
    language: cli.language || t.language || framework.cam?.language || "id",
  };
}
