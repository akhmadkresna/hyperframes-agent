#!/usr/bin/env node
/**
 * Framework defaults for explainer card presentation.
 *
 * Short non-intro explainers → glass cards over live screen (PiP cam).
 * Long / opening explainers → full blueprint stage + tall cam.
 *
 * Explicit overlay.onScreen in SCREEN_TALK.json always wins.
 */

export const DEFAULT_MAX_GLASS_SEC = 15;

/**
 * @param {object[]} beats
 * @param {{ maxGlassSec?: number }} [opts]
 */
export function applyExplainerOverlayDefaults(beats, opts = {}) {
  const maxGlassSec = Number(opts.maxGlassSec ?? DEFAULT_MAX_GLASS_SEC);
  if (!Array.isArray(beats)) return beats;

  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    if ((b.mode || "explainer-stage") !== "explainer-stage") continue;

    b.overlay = b.overlay || {
      eyebrow: null,
      title: null,
      wantCards: true,
      takeaway: null,
    };

    const authored = typeof b.overlay.onScreen === "boolean";
    const dur = Math.max(0, Number(b.t1) - Number(b.t0));
    // Intro (first beat) and long concept holds stay on stage.
    const onScreen = authored
      ? b.overlay.onScreen
      : i > 0 && dur > 0 && dur <= maxGlassSec;

    if (!authored) b.overlay.onScreen = onScreen;

    b.cam = {
      orientation: "portrait",
      placement: onScreen ? "pip-br" : "right-vignette",
    };
  }
  return beats;
}
