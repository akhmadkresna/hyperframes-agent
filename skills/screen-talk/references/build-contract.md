# Build contract

## Must

- Read and trust `SCREEN_TALK.json` beat `mode`, `t0`/`t1`, `cam.placement`, `overlay.onScreen` / `overlay.bullets` when authored.
- Prefer `node scripts/build-compositions.mjs --out projects/<slug>` — shared root cam/screen + locked house chrome (keyword bullets, left-bleed bloom, demo mockup motion). Beats are overlay-only (no per-beat `<video>`).
- **Privacy:** when live screen shows PII, author `privacy.masks` (fixed frost ROIs) and/or remount secret UIs to `demo-reconstruct` — see `references/privacy.md`. Builder emits root frosted `screen.mp4` crops (not opaque hatches). Optional `privacy.gag` / `mask.gag`: `"progress"`.
- **Typing SFX:** demo-reconstruct chat/ide/notes auto-play house `design/sfx/keyboardtyping.mp3` (`config/framework.json` → `demoSfx`). Live ChatGPT/Claude composers: author beat `typingSfx: [{ at, until }]`.
- Start from house recipes; keep chrome identical to `design/DESIGN.md` + `references/layouts.md`.
- Explainer: **stage** (concept diagram + bullets) or **glass on-screen** cards — see `references/layouts.md` A1/A2. Prefer authored `overlay.bullets` (complete sentences); never ship `BEAT NN` eyebrows.
- After analyze, short non-intro explainers auto-get `overlay.onScreen: true` (≤15s). Override in `SCREEN_TALK.json` when the heuristic is wrong — **especially** if glass would re-show PII after a frost ends.
- Demo: inject catalog mockup DOM; beat-scoped cursor/typing/highlights on **real nodes**, hooked to that beat’s GSAP timeline. Composer/send contract: `design/mockups/demo/README.md`.
- Use cam for audio; mute screen unless user overrides.
- Keep enhance stubs empty unless adapter (or user) filled geometry.
- Whisper display aliases: framework generics in `scripts/display-text.mjs`; footage-specific only in `projects/<slug>/config/display-aliases.json`.
- **Before first build:** complete Gate 0.5 in `references/copy-and-aliases.md` (aliases + authored explainer `overlay.bullets`).
- Run lint/check before Studio handoff; after rebuilds use `node scripts/studio-preview.mjs --out projects/<slug>` (single Studio — never `--force-new`).

## Must not

- Invent `enhance.roi`, `cursorPath`, or `highlights` when null/empty (v1).
- Switch to clinical Swiss, warm-paper, or experimental stock themes.
- Swap Layout A/B chrome (no round vignette on A; no feather PiP on B).
- Use duplicate global ids (`#demo-cursor`) across nested digression comps.
- Require live URL / `hyperframes capture` screenshots for digression beats.
- Ignore portrait cam (letterbox if forced landscape; warn in summary).
- Re-analyze sources silently mid-build.
- Ship explainer cards from raw transcript chop without Gate 0.5 (unless user skipped copy).
- Bake another project’s product sentences into house scripts — values stay per-project; process is house law.
- Let chat/IDE send ↑ ride along with typed text (must stay pinned to composer right).
- End a privacy frost while the next beat still shows the same PII under glass `onScreen`.

## Digression / demo-reconstruct

- Catalog-driven asides only (`catalog/digressions.json`).
- Digressions are **auto-ready** (`needs.kind: demo-mockup`) — build uses `design/mockups/demo/<id>.html`.
- Prefer mockup remount for “store secret / fake product UI” asides (e.g. `google-keep`).
- Optional: `apply-needs.mjs --skip` demotes to explainer-stage.
- Never invent ROIs on screen.mp4 for digressions; motion targets mockup nodes only.
