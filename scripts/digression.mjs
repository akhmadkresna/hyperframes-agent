#!/usr/bin/env node
/**
 * Digression detection against catalog/digressions.json
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DEFAULT_CATALOG = path.join(ROOT, "catalog", "digressions.json");

export async function loadDigressionCatalog(catalogPath = DEFAULT_CATALOG) {
  const raw = await readFile(catalogPath, "utf8");
  return JSON.parse(raw);
}

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function hasPrimaryTopic(text, primaryTopics) {
  const n = normalize(text);
  return (primaryTopics || []).some((t) => n.includes(normalize(t)));
}

/**
 * @returns {{ id, hint, suggestedUrl, keyword, score } | null}
 */
export function matchDigression(text, catalog) {
  const n = normalize(text);
  if (!n || n.length < 4) return null;

  let best = null;
  for (const entry of catalog.entries || []) {
    for (const kw of entry.keywords || []) {
      const k = normalize(kw);
      if (!k) continue;
      if (!n.includes(k)) continue;
      const score = k.length;
      if (!best || score > best.score) {
        best = {
          id: entry.id,
          hint: entry.hint,
          suggestedUrl: entry.suggestedUrl || null,
          keyword: kw,
          score,
          requireAside: !!entry.requireAside,
        };
      }
    }
  }
  if (!best) return null;

  // If entry wants aside-only and text is dominated by primary product, skip
  if (best.requireAside && hasPrimaryTopic(n, catalog.primaryTopics)) {
    // still allow if digression keyword is clearly present AND primary also present
    // (e.g. "unlike odoo, on chatgpt we...") - keep match
  }

  return best;
}

/**
 * Find digression time windows from word-level transcript.
 * Groups consecutive matching words into windows, coalesces same-id
 * gaps (pricing asides often have one keyword then a long explanation),
 * then pads / expands to a usable capture length.
 */
export function findDigressionWindows(words, catalog, opts = {}) {
  const pad = opts.padSec ?? 0.4;
  const minDur = opts.minDurSec ?? 2.0;
  const coalesceGap = opts.coalesceGapSec ?? 32;
  const expandBefore = opts.expandBeforeSec ?? 1.2;
  const expandAfter = opts.expandAfterSec ?? 2.8;
  const maxAside = opts.maxAsideSec ?? 45;
  if (!Array.isArray(words) || !words.length) return [];

  const hits = [];
  for (let i = 0; i < words.length; i++) {
    // local context: ±6 words
    const from = Math.max(0, i - 6);
    const to = Math.min(words.length, i + 7);
    const slice = words.slice(from, to);
    const ctx = slice.map((w) => w.text ?? w.word ?? "").join(" ");
    const match = matchDigression(ctx, catalog);
    if (!match) continue;
    // Only anchor on words that belong to the matched keyword
    // (avoids ±6 context extending the window into the next topic).
    const token = normalize(words[i].text ?? words[i].word ?? "").replace(
      /[^a-z0-9]+/g,
      "",
    );
    const kwTokens = normalize(match.keyword)
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]+/g, ""))
      .filter(Boolean);
    if (!token || !kwTokens.includes(token)) continue;
    const w = words[i];
    const t0 = Number(w.start ?? w.begin ?? 0);
    const t1 = Number(w.end ?? t0);
    hits.push({ t0, t1, match });
  }

  if (!hits.length) return [];

  hits.sort((a, b) => a.t0 - b.t0);
  const windows = [];
  for (const h of hits) {
    const last = windows[windows.length - 1];
    if (
      last &&
      last.match.id === h.match.id &&
      h.t0 - last.t1 <= coalesceGap
    ) {
      last.t1 = Math.max(last.t1, h.t1);
      // Prefer higher-score / more specific keyword
      if (h.match.score > last.match.score) last.match = h.match;
      continue;
    }
    windows.push({
      t0: h.t0,
      t1: h.t1,
      match: h.match,
    });
  }

  return windows
    .map((w) => {
      let t0 = Math.max(0, w.t0 - pad - expandBefore);
      let t1 = w.t1 + pad + expandAfter;
      if (t1 - t0 > maxAside) t1 = t0 + maxAside;
      return {
        t0: +t0.toFixed(3),
        t1: +t1.toFixed(3),
        match: w.match,
      };
    })
    .filter((w) => w.t1 - w.t0 >= minDur);
}

function sliceText(words, t0, t1) {
  if (!Array.isArray(words)) return "";
  return words
    .filter((w) => {
      const s = Number(w.start ?? 0);
      const e = Number(w.end ?? s);
      return e > t0 && s < t1;
    })
    .map((w) => w.text ?? w.word ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Apply digressions onto activity-derived beats.
 * - Prefer converting idle/explainer beats on keyword hit
 * - Also convert short screen-work asides
 * - Split beats when word-windows overlap only part of a beat
 * - Coalesce fragmented same-aside beats afterward
 */
export function applyDigressions(beats, words, catalog, durationSec) {
  const windows = findDigressionWindows(words, catalog);
  let next = beats.map((b) => ({ ...b }));

  // 1) Whole-beat keyword match
  for (const beat of next) {
    const text = beat.transcriptSlice?.text || "";
    const match = matchDigression(text, catalog);
    if (!match) continue;
    const dur = beat.t1 - beat.t0;
    const allowOnScreenWork = dur <= 45 || match.id.includes("pricing");
    if (beat.mode === "screen-work" && !allowOnScreenWork) continue;
    stampDemoReconstruct(beat, match);
  }

  // 2) Window-based split / stamp
  if (windows.length) {
    next = overlayWindows(next, windows, words, durationSec);
  }

  // 3) Collapse same-aside fragments + micro screen flicker into one beat
  next = coalesceBeats(next);

  return next.map((b, i) => ({
    ...b,
    id: `b${String(i + 1).padStart(2, "0")}`,
  }));
}

function stampDemoReconstruct(beat, match) {
  beat.mode = "demo-reconstruct";
  beat.layout = "demo-reconstruct";
  beat.primary = "graphics";
  beat.reason = `digression:${match.id} keyword="${match.keyword}"`;
  beat.cam = {
    orientation: "portrait",
    placement: "right-vignette",
  };
  beat.digression = {
    id: match.id,
    keyword: match.keyword,
    hint: match.hint,
  };
  // Mockup DOM is catalog-driven — no live URL / capture gate
  delete beat.capture;
  beat.needs = {
    status: "ready",
    kind: "demo-mockup",
    hint: match.hint,
    suggestedUrl: match.suggestedUrl ?? null,
    userUrl: null,
    catalogId: match.id,
  };
  beat.hf = {
    rules: ["coordinate-target-zoom", "camera-cursor-tracking", "cursor-click-ripple"],
    blueprint: "cursor-ui-demo",
    borrow: "product-launch-video",
  };
  beat.explainer = {
    concept: match.hint,
    visual: "diagram",
    assets: [],
  };
  beat.overlay = {
    ...(beat.overlay || {}),
    eyebrow: match.id.replace(/-/g, " ").toUpperCase(),
    title: match.hint,
    wantCards: true,
  };
}

function digressionId(beat) {
  return (
    beat?.digression?.id ||
    beat?.needs?.catalogId ||
    (typeof beat?.capture?.outDir === "string"
      ? beat.capture.outDir.replace(/^capture\//, "")
      : null) ||
    null
  );
}

function mergeBeatRange(keep, absorbed) {
  keep.t0 = +Math.min(keep.t0, absorbed.t0).toFixed(3);
  keep.t1 = +Math.max(keep.t1, absorbed.t1).toFixed(3);
  const tA = keep.transcriptSlice?.text || "";
  const tB = absorbed.transcriptSlice?.text || "";
  keep.transcriptSlice = {
    start: keep.t0,
    end: keep.t1,
    text: `${tA} ${tB}`.replace(/\s+/g, " ").trim(),
  };
  for (const key of ["needs", "capture", "digression"]) {
    const a = keep[key];
    const b = absorbed[key];
    if (!b) continue;
    if (!a) {
      keep[key] = b;
      continue;
    }
    if (key === "needs" || key === "capture") {
      const rank = (x) =>
        x?.status === "captured" || x?.status === "ready"
          ? 2
          : x?.status === "skipped"
            ? 1
            : 0;
      if (rank(b) > rank(a)) keep[key] = b;
    }
  }
  if (keep.mode === "demo-reconstruct" || absorbed.mode === "demo-reconstruct") {
    const match = {
      id: digressionId(keep) || digressionId(absorbed),
      keyword: keep.digression?.keyword || absorbed.digression?.keyword || "",
      hint:
        keep.digression?.hint ||
        absorbed.digression?.hint ||
        keep.overlay?.title ||
        "",
      suggestedUrl:
        keep.capture?.suggestedUrl ||
        absorbed.capture?.suggestedUrl ||
        keep.needs?.suggestedUrl ||
        null,
    };
    if (match.id) {
      const prevNeeds = keep.needs;
      stampDemoReconstruct(keep, match);
      // Keep resolved skip; otherwise stamp's ready demo-mockup wins
      if (prevNeeds?.status === "skipped") keep.needs = prevNeeds;
    }
  }
  return keep;
}

/**
 * Collapse fragmented asides into one beat per digression id.
 * Fixes plans like: micro screen-work → chatgpt(1s) → chatgpt(4s).
 */
export function coalesceBeats(beats, opts = {}) {
  const microScreenSec = opts.microScreenSec ?? 3.5;
  const microExplainerSec = opts.microExplainerSec ?? 2.5;
  const mergeGapSec = opts.mergeGapSec ?? 0.75;
  let list = (beats || []).map((b) => ({ ...b })).sort((a, b) => a.t0 - b.t0);
  if (list.length < 2) return list;

  let changed = true;
  let guard = 0;
  while (changed && guard++ < 40) {
    changed = false;
    const next = [];
    for (let i = 0; i < list.length; i++) {
      const cur = list[i];
      const prev = next[next.length - 1];
      if (!prev) {
        next.push(cur);
        continue;
      }
      const gap = cur.t0 - prev.t1;
      if (gap > mergeGapSec) {
        next.push(cur);
        continue;
      }

      const prevDig = digressionId(prev);
      const curDig = digressionId(cur);
      const prevDur = prev.t1 - prev.t0;
      const curDur = cur.t1 - cur.t0;

      if (
        prev.mode === "demo-reconstruct" &&
        cur.mode === "demo-reconstruct" &&
        prevDig &&
        prevDig === curDig
      ) {
        mergeBeatRange(prev, cur);
        changed = true;
        continue;
      }

      if (
        prev.mode === "screen-work" &&
        prevDur <= microScreenSec &&
        cur.mode === "demo-reconstruct" &&
        curDig
      ) {
        next[next.length - 1] = mergeBeatRange(cur, prev);
        changed = true;
        continue;
      }

      if (
        prev.mode === "demo-reconstruct" &&
        prevDig &&
        cur.mode === "screen-work" &&
        curDur <= microScreenSec
      ) {
        mergeBeatRange(prev, cur);
        changed = true;
        continue;
      }

      const following = list[i + 1];
      if (
        prev.mode === "demo-reconstruct" &&
        prevDig &&
        cur.mode === "explainer-stage" &&
        curDur <= microExplainerSec &&
        following?.mode === "demo-reconstruct" &&
        digressionId(following) === prevDig
      ) {
        mergeBeatRange(prev, cur);
        changed = true;
        continue;
      }

      // Orphan micro explainer glued to previous beat (activity cut leftovers)
      if (
        cur.mode === "explainer-stage" &&
        curDur <= 1.2 &&
        (prev.mode === "explainer-stage" || prev.mode === "demo-reconstruct")
      ) {
        mergeBeatRange(prev, cur);
        changed = true;
        continue;
      }

      next.push(cur);
    }
    list = next;
  }

  return list.map((b, i) => ({
    ...b,
    id: `b${String(i + 1).padStart(2, "0")}`,
  }));
}

function overlayWindows(beats, windows, words, durationSec) {
  // Cut timeline into pieces preferring digression windows
  const cuts = [];
  for (const b of beats) {
    const covering = windows.filter(
      (w) => w.t1 > b.t0 + 0.3 && w.t0 < b.t1 - 0.3,
    );
    if (!covering.length) {
      cuts.push(b);
      continue;
    }
    let cursor = b.t0;
    const sorted = [...covering].sort((a, c) => a.t0 - c.t0);
    for (const w of sorted) {
      const a0 = Math.max(b.t0, w.t0);
      const a1 = Math.min(b.t1, w.t1);
      if (a0 > cursor + 0.4) {
        cuts.push(cloneBeatRange(b, cursor, a0, words));
      }
      if (a1 - a0 >= 1.2) {
        const dig = cloneBeatRange(b, a0, a1, words);
        stampDemoReconstruct(dig, w.match);
        dig.transcriptSlice = {
          start: a0,
          end: a1,
          text: sliceText(words, a0, a1),
        };
        cuts.push(dig);
      }
      cursor = Math.max(cursor, a1);
    }
    if (b.t1 > cursor + 0.4) {
      cuts.push(cloneBeatRange(b, cursor, b.t1, words));
    }
  }
  return cuts.filter((b) => b.t1 - b.t0 >= 0.5 && b.t1 <= durationSec + 0.01);
}

function cloneBeatRange(beat, t0, t1, words) {
  const text = sliceText(words, t0, t1);
  const copy = {
    ...beat,
    t0: +t0.toFixed(3),
    t1: +t1.toFixed(3),
    transcriptSlice: { start: t0, end: t1, text },
    needs: undefined,
    digression: undefined,
    capture: undefined,
  };
  // reset demo fields if parent was demo
  if (copy.mode === "demo-reconstruct") {
    copy.mode = "explainer-stage";
    copy.layout = "explainer-stage";
    copy.primary = "graphics";
    copy.reason = "split_remainder";
    copy.cam = { orientation: "portrait", placement: "right-vignette" };
    copy.hf = { rules: [], blueprint: null, borrow: "faceless-explainer" };
  }
  return copy;
}

// CLI smoke
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const text = process.argv.slice(2).join(" ") || "we used to use chatgpt for this";
  loadDigressionCatalog().then((cat) => {
    console.log(JSON.stringify(matchDigression(text, cat), null, 2));
  });
}
