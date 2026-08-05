/**
 * Camera-play v1.1 edit plan: silence cuts + fake multi-cam (W/M/C) + emphasis.
 * Times in `clips` / `shots` / `events` are on the **edited** timeline unless named src*.
 */

const LIST_MARKERS = [
  /^(pertama|kedua|ketiga|keempat|kelima)$/i,
  /^(satu|dua|tiga|empat|lima)$/i,
  /^(first|second|third|fourth|fifth)$/i,
  /^(one|two|three|four|five)$/i,
  /^[1-5][\.\)]?$/,
];

/** Real emphasis — not discourse glue. */
const EMPHASIS_WORDS = new Set(
  `penting banget justru ternyata intinya pokoknya critical never always kunci
   rahasia literally actually wait stop ingat ingatlah faktanya solusi problem
   masalah berbahaya lambat melambatkan sengaja ketauan update software cpu
   baterai apple iphone ipon ganti hp`.split(/\s+/).filter(Boolean),
);

const FILLERS = new Set(
  `eh um uh ya oke okay gitu gituh gitu-gitu seperti misalnya maksudnya nah
   jadi kemudian terus lalu tapi dan atau yang ini itu ada dari untuk dengan
   pada ke di nya sih kok lah wah the a an to of in on is are we you they
   this that and or but so guys kali`.split(/\s+/).filter(Boolean),
);

const SHOT_SCALE = {
  wide: 1.0,
  medium: 1.15,
  close: 1.28,
};

function wordText(w) {
  return String(w.text ?? w.word ?? "")
    .replace(/[^\p{L}\p{N}'.-]+/gu, "")
    .trim();
}

function wordRaw(w) {
  return String(w.text ?? w.word ?? "").trim();
}

function wordStart(w) {
  return Number(w.start ?? w.begin ?? 0);
}

function wordEnd(w) {
  return Number(w.end ?? w.start ?? w.begin ?? 0);
}

function isListMarker(text) {
  return LIST_MARKERS.some((re) => re.test(text.toLowerCase()));
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function endsSentence(raw) {
  return /[.!?…]$/.test(raw) || /[.!?…]["')\]]*$/.test(raw);
}

/**
 * Keep ranges in source time by merging words; gaps >= silenceSec become cuts.
 * @returns {{ srcStart: number, srcEnd: number }[]}
 */
export function buildKeepRanges(words, sourceDurationSec, opts = {}) {
  const silenceSec = opts.silenceSec ?? 0.35;
  const pad = opts.padSec ?? 0.04;
  const list = Array.isArray(words) ? words : [];
  if (!list.length) {
    return [{ srcStart: 0, srcEnd: sourceDurationSec }];
  }

  const ranges = [];
  let start = Math.max(0, wordStart(list[0]) - pad);
  let end = wordEnd(list[0]);

  for (let i = 1; i < list.length; i++) {
    const w = list[i];
    const ws = wordStart(w);
    const we = wordEnd(w);
    const gap = ws - end;
    if (gap >= silenceSec) {
      ranges.push({
        srcStart: +start.toFixed(3),
        srcEnd: +Math.min(sourceDurationSec, end + pad).toFixed(3),
      });
      start = Math.max(0, ws - pad);
      end = we;
    } else {
      end = Math.max(end, we);
    }
  }
  ranges.push({
    srcStart: +start.toFixed(3),
    srcEnd: +Math.min(sourceDurationSec, end + pad).toFixed(3),
  });

  // Drop tiny keep shards
  return ranges.filter((r) => r.srcEnd - r.srcStart >= 0.18);
}

/**
 * Map a source timestamp into edited timeline (or null if cut away).
 */
export function srcToEdit(srcT, clips) {
  for (const c of clips) {
    if (srcT >= c.srcStart - 0.001 && srcT <= c.srcEnd + 0.001) {
      return +(c.t0 + (srcT - c.srcStart)).toFixed(3);
    }
  }
  return null;
}

function buildClipsFromKeeps(keeps) {
  const clips = [];
  let t = 0;
  for (let i = 0; i < keeps.length; i++) {
    const k = keeps[i];
    const dur = +(k.srcEnd - k.srcStart).toFixed(3);
    if (dur <= 0) continue;
    const id = `c${String(i + 1).padStart(2, "0")}`;
    clips.push({
      id,
      t0: +t.toFixed(3),
      t1: +(t + dur).toFixed(3),
      srcStart: k.srcStart,
      srcEnd: k.srcEnd,
    });
    t += dur;
  }
  return clips;
}

/**
 * Sentence / phrase boundary markers in source time.
 */
function boundarySourceTimes(words) {
  const list = Array.isArray(words) ? words : [];
  const marks = [];
  for (let i = 0; i < list.length; i++) {
    const raw = wordRaw(list[i]);
    const next = list[i + 1];
    const gap = next ? wordStart(next) - wordEnd(list[i]) : 0;
    if (endsSentence(raw) || (gap >= 0.22 && gap < 0.35)) {
      marks.push(wordEnd(list[i]));
    }
  }
  return marks;
}

/**
 * Assign W/M/C along edited timeline. Prefer changes near sentence ends.
 * Target ~change every targetShotSec (default 4s).
 */
function buildShotPlan(clips, words, opts = {}) {
  const targetShotSec = opts.targetShotSec ?? 4.0;
  const minShotSec = opts.minShotSec ?? 1.6;
  const maxShotSec = opts.maxShotSec ?? 7.5;
  const editedDur = clips.length ? clips[clips.length - 1].t1 : 0;
  if (editedDur <= 0) return [];

  const boundaries = boundarySourceTimes(words)
    .map((src) => srcToEdit(src, clips))
    .filter((t) => t != null && t > 0.4 && t < editedDur - 0.4)
    .sort((a, b) => a - b);

  // Unique boundaries
  const uniq = [];
  for (const t of boundaries) {
    if (!uniq.length || t - uniq[uniq.length - 1] >= 0.35) uniq.push(t);
  }

  const changeAts = [0];
  let cursor = 0;
  while (cursor < editedDur - minShotSec) {
    const ideal = cursor + targetShotSec;
    let best = null;
    let bestDist = Infinity;
    for (const b of uniq) {
      if (b <= cursor + minShotSec) continue;
      if (b > cursor + maxShotSec) break;
      const d = Math.abs(b - ideal);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    const next = best != null ? best : Math.min(editedDur, cursor + targetShotSec);
    if (next <= cursor + 0.05) break;
    changeAts.push(+next.toFixed(3));
    cursor = next;
  }

  // Cycle wide → medium → close → medium → wide… but start medium for energy
  const cycle = ["medium", "close", "medium", "wide", "medium", "close"];
  const shots = [];
  for (let i = 0; i < changeAts.length; i++) {
    const t0 = changeAts[i];
    const t1 = i + 1 < changeAts.length ? changeAts[i + 1] : editedDur;
    const shot = cycle[i % cycle.length];
    // Avoid tiny final shard — merge into previous
    if (t1 - t0 < 0.85 && shots.length) {
      shots[shots.length - 1].t1 = +t1.toFixed(3);
      continue;
    }
    shots.push({
      t0: +t0.toFixed(3),
      t1: +t1.toFixed(3),
      shot,
      scale: SHOT_SCALE[shot],
    });
  }
  return shots;
}

/**
 * Split clips at shot boundaries; each piece gets a fixed shot scale.
 */
function applyShotsToClips(clips, shots) {
  const out = [];
  let n = 0;
  for (const c of clips) {
    const covering = shots.filter((s) => s.t1 > c.t0 + 0.01 && s.t0 < c.t1 - 0.01);
    if (!covering.length) {
      n += 1;
      out.push({
        ...c,
        id: `c${String(n).padStart(2, "0")}`,
        shot: "medium",
        scale: SHOT_SCALE.medium,
      });
      continue;
    }
    for (const s of covering) {
      const t0 = Math.max(c.t0, s.t0);
      const t1 = Math.min(c.t1, s.t1);
      if (t1 - t0 < 0.12) continue;
      const srcStart = +(c.srcStart + (t0 - c.t0)).toFixed(3);
      const srcEnd = +(c.srcStart + (t1 - c.t0)).toFixed(3);
      n += 1;
      out.push({
        id: `c${String(n).padStart(2, "0")}`,
        t0: +t0.toFixed(3),
        t1: +t1.toFixed(3),
        srcStart,
        srcEnd,
        shot: s.shot,
        scale: s.scale,
      });
    }
  }
  return out;
}

function buildEmphasisEvents(words, clips, opts = {}) {
  const maxPerMin = opts.maxPunchesPerMin ?? 6;
  const maxPeak = opts.maxPeak ?? 1.35;
  const editedDur = clips.length ? clips[clips.length - 1].t1 : 0;
  const list = Array.isArray(words) ? words : [];
  const events = [];
  const used = [];

  const tooClose = (t, gap = 2.2) => used.some((u) => Math.abs(u - t) < gap);
  const mark = (t) => used.push(t);

  // Ratchets on edited timeline
  const markers = [];
  for (const w of list) {
    const t = wordText(w);
    if (t && isListMarker(t)) {
      const editT = srcToEdit(wordStart(w), clips);
      if (editT != null) markers.push({ t: editT, text: t });
    }
  }
  let i = 0;
  while (i < markers.length) {
    const cluster = [markers[i]];
    let j = i + 1;
    while (j < markers.length && markers[j].t - cluster[0].t <= 8) {
      cluster.push(markers[j]);
      j++;
    }
    if (cluster.length >= 2 && cluster.length <= 5 && !tooClose(cluster[0].t, 3)) {
      const base = 1.2;
      events.push({
        type: "ratchet",
        steps: cluster.map((c, idx) => [
          +c.t.toFixed(3),
          +clamp(base + idx * 0.05, 1.18, Math.min(1.32, maxPeak)).toFixed(3),
        ]),
        hold: 0.35,
        label: cluster.map((c) => c.text).join("→"),
      });
      for (const c of cluster) mark(c.t);
      i = j;
    } else {
      i += 1;
    }
  }

  const punchBudget = Math.max(3, Math.floor((editedDur / 60) * maxPerMin));
  let punches = 0;
  for (let k = 0; k < list.length; k++) {
    if (punches >= punchBudget) break;
    const w = list[k];
    const text = wordText(w);
    if (!text || text.length < 3) continue;
    const low = text.toLowerCase();
    if (FILLERS.has(low)) continue;

    const srcT = wordStart(w);
    const t = srcToEdit(srcT, clips);
    if (t == null || t < 0.8 || t > editedDur - 0.8) continue;
    if (tooClose(t, 2.4)) continue;

    const prev = list[k - 1];
    const gap = prev ? srcT - wordEnd(prev) : 99;
    const isEmphWord = EMPHASIS_WORDS.has(low);
    const isLongAfterPause = text.length >= 7 && gap >= 0.4;
    const isAcronym = /^[A-Z]{2,}$/.test(text);
    const isNumber = /^\d+([.,]\d+)?%?$/.test(text);

    if (!isEmphWord && !isLongAfterPause && !isAcronym && !isNumber) continue;

    events.push({
      type: "punch",
      t: +t.toFixed(3),
      peak: +clamp(isEmphWord || isAcronym ? 1.32 : 1.26, 1.22, maxPeak).toFixed(3),
      hold: 0.45,
      label: text,
    });
    mark(t);
    punches += 1;
  }

  events.sort((a, b) => {
    const ta = a.t ?? a.steps?.[0]?.[0] ?? 0;
    const tb = b.t ?? b.steps?.[0]?.[0] ?? 0;
    return ta - tb;
  });

  // Drop repeated labels (Apple/baterai spam)
  const seenLabel = new Map();
  return events.filter((e) => {
    if (e.type !== "punch" || !e.label) return true;
    const key = String(e.label).toLowerCase();
    const last = seenLabel.get(key);
    if (last != null && e.t - last < 12) return false;
    seenLabel.set(key, e.t);
    return true;
  });
}

/**
 * Apply punch/ratchet as temporary close overrides by splitting clips.
 */
function applyPunchOverrides(clips, events, maxPeak) {
  let pieces = clips.map((c) => ({ ...c }));
  const punches = [];
  for (const e of events) {
    if (e.type === "punch") {
      punches.push({
        t0: e.t,
        t1: e.t + (e.hold ?? 0.45),
        scale: Math.min(maxPeak, e.peak),
        label: e.label,
      });
    } else if (e.type === "ratchet") {
      const steps = e.steps || [];
      for (let i = 0; i < steps.length; i++) {
        const [t, peak] = steps[i];
        const t1 =
          i + 1 < steps.length
            ? steps[i + 1][0]
            : t + (e.hold ?? 0.35);
        punches.push({ t0: t, t1, scale: Math.min(maxPeak, peak), label: e.label });
      }
    }
  }

  for (const p of punches) {
    const next = [];
    for (const c of pieces) {
      if (p.t1 <= c.t0 + 0.01 || p.t0 >= c.t1 - 0.01) {
        next.push(c);
        continue;
      }
      // before
      if (p.t0 > c.t0 + 0.1) {
        const t1 = p.t0;
        next.push({
          ...c,
          t1,
          srcEnd: +(c.srcStart + (t1 - c.t0)).toFixed(3),
        });
      }
      // punch middle
      const m0 = Math.max(c.t0, p.t0);
      const m1 = Math.min(c.t1, p.t1);
      if (m1 - m0 >= 0.1) {
        next.push({
          id: c.id,
          t0: +m0.toFixed(3),
          t1: +m1.toFixed(3),
          srcStart: +(c.srcStart + (m0 - c.t0)).toFixed(3),
          srcEnd: +(c.srcStart + (m1 - c.t0)).toFixed(3),
          shot: "close",
          scale: p.scale,
          punch: true,
          label: p.label || c.label,
        });
      }
      // after
      if (p.t1 < c.t1 - 0.1) {
        const t0 = p.t1;
        next.push({
          ...c,
          t0: +t0.toFixed(3),
          srcStart: +(c.srcStart + (t0 - c.t0)).toFixed(3),
        });
      }
    }
    pieces = next;
  }

  // Re-id, chain timeline contiguous (half-open: no shared endpoints)
  pieces.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
  // Merge micro shards into previous shot
  const merged = [];
  for (const c of pieces) {
    const dur = c.t1 - c.t0;
    if (merged.length && dur < 0.35 && !c.punch) {
      const prev = merged[merged.length - 1];
      prev.t1 = c.t1;
      prev.srcEnd = c.srcEnd;
      continue;
    }
    if (merged.length && c.punch && dur < 0.2) {
      continue; // drop tiny punch flakes
    }
    merged.push({ ...c });
  }

  const chained = [];
  let tCursor = 0;
  for (const c of merged) {
    const srcDur = Math.max(0.12, +(c.srcEnd - c.srcStart).toFixed(3));
    const t0 = +tCursor.toFixed(3);
    const t1 = +(t0 + srcDur).toFixed(3);
    chained.push({
      ...c,
      id: `c${String(chained.length + 1).padStart(2, "0")}`,
      t0,
      t1,
      srcStart: +c.srcStart.toFixed(3),
      srcEnd: +(c.srcStart + srcDur).toFixed(3),
      scale: +Number(c.scale).toFixed(3),
    });
    tCursor = t1;
  }
  return chained;
}

/** Thesis / intimacy cues for slow push (Bahasa + EN). */
const PUSH_CUES = [
  /faktanya/i,
  /masalahnya/i,
  /penting/i,
  /alasannya/i,
  /intinya/i,
  /bukan.*caranya|masalahnya adalah/i,
  /tidak ada pemberitahuan|tidak ada notifikasi|tidak ada opsi/i,
  /sebelum memutuskan|cek dulu/i,
  /protektif/i,
  /kena denda|class action|gugatan/i,
  /sengaja melambatkan/i,
];

/**
 * Slow zoom-in (push) + optional outro pull on edited timeline.
 * Holds medium during push windows (caller should stabilize shots).
 */
export function buildPushPullEvents(words, clips, opts = {}) {
  const editedDur = clips.length ? clips[clips.length - 1].t1 : 0;
  const minGap = opts.pushMinGapSec ?? 48;
  const pushDur = opts.pushDurationSec ?? 5.5;
  const peak = opts.pushPeak ?? 1.13;
  const maxPushes = opts.maxPushes ?? Math.max(2, Math.floor(editedDur / 90));
  const list = Array.isArray(words) ? words : [];
  const events = [];
  const used = [];

  const tooClose = (t) => used.some((u) => Math.abs(u - t) < minGap);

  // Candidate starts: cue word onset → edited time
  const candidates = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list
      .slice(i, i + 8)
      .map((w) => wordRaw(w))
      .join(" ");
    if (!PUSH_CUES.some((re) => re.test(raw))) continue;
    const srcT = wordStart(list[i]);
    const t = srcToEdit(srcT, clips);
    if (t == null || t < 8 || t > editedDur - pushDur - 2) continue;
    candidates.push({ t, label: wordText(list[i]) || "thesis" });
  }

  // Fallback: evenly spaced mid-body if few cues
  if (candidates.length < 2) {
    const slots = [0.18, 0.42, 0.62, 0.82].map((f) => editedDur * f);
    for (const t of slots) {
      if (t > 10 && t < editedDur - pushDur - 2) {
        candidates.push({ t: +t.toFixed(3), label: "thesis" });
      }
    }
  }

  candidates.sort((a, b) => a.t - b.t);
  for (const c of candidates) {
    if (events.filter((e) => e.type === "push").length >= maxPushes) break;
    if (tooClose(c.t)) continue;
    const t0 = +c.t.toFixed(3);
    const t1 = +(t0 + pushDur).toFixed(3);
    events.push({
      type: "push",
      t0,
      t1,
      peak: +peak.toFixed(3),
      ease: "sine.inOut",
      label: c.label,
    });
    used.push(t0);
  }

  // Outro pull: ease toward wide near end if we have room
  if (editedDur > 40) {
    const t0 = +(editedDur - 8).toFixed(3);
    const t1 = +(editedDur - 1.2).toFixed(3);
    if (t1 > t0 + 3 && !tooClose(t0)) {
      events.push({
        type: "pull",
        t0,
        t1,
        from: peak,
        to: SHOT_SCALE.wide,
        ease: "sine.inOut",
        label: "outro",
      });
    }
  }

  return events;
}

/**
 * Merge shot spans that overlap push windows into a single medium hold.
 */
export function stabilizeShotsForPushes(shots, pushEvents) {
  const pushes = (pushEvents || []).filter((e) => e.type === "push" || e.type === "pull");
  if (!pushes.length || !shots?.length) return shots;

  let result = shots.map((s) => ({ ...s }));
  for (const p of pushes) {
    const t0 = p.t0;
    const t1 = p.t1;
    const next = [];
    for (const s of result) {
      if (s.t1 <= t0 + 0.05 || s.t0 >= t1 - 0.05) {
        next.push(s);
        continue;
      }
      if (s.t0 < t0 - 0.05) {
        next.push({ ...s, t1: +t0.toFixed(3) });
      }
      if (s.t1 > t1 + 0.05) {
        next.push({
          ...s,
          t0: +t1.toFixed(3),
          shot: s.shot,
          scale: s.scale,
        });
      }
    }
    // Insert stable medium hold for the push window
    next.push({
      t0: +t0.toFixed(3),
      t1: +t1.toFixed(3),
      shot: "medium",
      scale: SHOT_SCALE.medium,
    });
    next.sort((a, b) => a.t0 - b.t0);
    // Merge adjacent identical
    result = [];
    for (const s of next) {
      const last = result[result.length - 1];
      if (last && last.shot === s.shot && Math.abs(last.t1 - s.t0) < 0.05) {
        last.t1 = s.t1;
      } else {
        result.push(s);
      }
    }
  }
  return result;
}

/**
 * Phrase captions on edited timeline (v1.2).
 */
export function buildCaptions(words, clips, opts = {}) {
  const maxChars = opts.maxChars ?? 42;
  const minDur = opts.minDur ?? 0.55;
  const maxDur = opts.maxDur ?? 2.8;
  const list = Array.isArray(words) ? words : [];
  const captions = [];
  let buf = [];
  let bufStartSrc = null;

  const flush = () => {
    if (!buf.length) return;
    const text = buf
      .map((w) => wordRaw(w))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const src0 = bufStartSrc ?? wordStart(buf[0]);
    const src1 = wordEnd(buf[buf.length - 1]);
    const t0 = srcToEdit(src0, clips);
    const t1 = srcToEdit(src1, clips);
    buf = [];
    bufStartSrc = null;
    if (t0 == null || t1 == null || !text) return;
    const dur = Math.max(minDur, Math.min(maxDur, t1 - t0 + 0.12));
    captions.push({
      t0: +t0.toFixed(3),
      t1: +(t0 + dur).toFixed(3),
      text,
    });
  };

  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (srcToEdit(wordStart(w), clips) == null) continue;
    if (!buf.length) bufStartSrc = wordStart(w);
    buf.push(w);
    const text = buf.map((x) => wordRaw(x)).join(" ");
    const raw = wordRaw(w);
    const shouldFlush =
      endsSentence(raw) ||
      text.length >= maxChars ||
      (buf.length >= 6 && wordEnd(w) - (bufStartSrc ?? 0) >= 1.6);
    if (shouldFlush) flush();
  }
  flush();

  // Drop overlaps / tiny
  const out = [];
  for (const c of captions) {
    if (c.t1 - c.t0 < 0.35) continue;
    const last = out[out.length - 1];
    if (last && c.t0 < last.t1 - 0.05) {
      last.t1 = Math.max(last.t1, c.t1);
      last.text = `${last.text} ${c.text}`.slice(0, 56);
      continue;
    }
    out.push(c);
  }
  return out;
}

/**
 * Full edit plan v1.1.x + v1.2 captions.
 * Clips = silence keeps. Shots + events (incl. push/pull) + captions.
 */
export function buildEditPlan(words, sourceDurationSec, opts = {}) {
  const maxPeak = opts.maxPeak ?? 1.35;
  const keeps = buildKeepRanges(words, sourceDurationSec, {
    silenceSec: opts.silenceSec ?? 0.35,
    padSec: opts.padSec ?? 0.04,
  });
  const clips = buildClipsFromKeeps(keeps).map((c) => ({
    ...c,
    shot: "medium",
    scale: SHOT_SCALE.medium,
  }));

  let events = buildEmphasisEvents(words, clips, {
    maxPunchesPerMin: opts.maxPunchesPerMin ?? 6,
    maxPeak,
  });

  const pushPull = buildPushPullEvents(words, clips, {
    pushMinGapSec: opts.pushMinGapSec ?? 48,
    pushDurationSec: opts.pushDurationSec ?? 5.5,
    pushPeak: opts.pushPeak ?? 1.13,
    maxPushes: opts.maxPushes,
  });
  events = [...events, ...pushPull].sort((a, b) => {
    const ta = a.t ?? a.t0 ?? a.steps?.[0]?.[0] ?? 0;
    const tb = b.t ?? b.t0 ?? b.steps?.[0]?.[0] ?? 0;
    return ta - tb;
  });

  let shots = buildShotPlan(clips, words, {
    targetShotSec: opts.targetShotSec ?? 4.0,
    minShotSec: opts.minShotSec ?? 1.6,
    maxShotSec: opts.maxShotSec ?? 7.5,
  });
  shots = stabilizeShotsForPushes(shots, pushPull);

  const captions =
    opts.captions === false
      ? []
      : buildCaptions(words, clips, {
          maxChars: opts.captionMaxChars ?? 42,
        });

  const durationSec = clips.length ? clips[clips.length - 1].t1 : 0;
  const silenceRemovedSec = +(sourceDurationSec - durationSec).toFixed(3);
  const shotChanges = Math.max(0, shots.length - 1);
  const counts = summarizeEvents(events);

  return {
    sourceDurationSec: +sourceDurationSec.toFixed(3),
    durationSec: +durationSec.toFixed(3),
    clips,
    shots,
    events,
    captions,
    stats: {
      keepRanges: keeps.length,
      clipCount: clips.length,
      shotChanges,
      silenceRemovedSec,
      silenceRemovedPct: +(
        (silenceRemovedSec / Math.max(0.01, sourceDurationSec)) *
        100
      ).toFixed(1),
      secPerShot: shots.length ? +(durationSec / shots.length).toFixed(2) : null,
      punch: counts.punch,
      ratchet: counts.ratchet,
      push: counts.push,
      pull: counts.pull,
      captions: captions.length,
    },
  };
}

/** @deprecated use buildEditPlan — kept for smoke tests */
export function buildZoomMap(words, durationSec, opts = {}) {
  return buildEditPlan(words, durationSec, opts).events;
}

export function summarizeEvents(events) {
  const counts = { punch: 0, ratchet: 0, push: 0, pull: 0 };
  for (const e of events) {
    if (counts[e.type] != null) counts[e.type] += 1;
  }
  return counts;
}

export { SHOT_SCALE };
