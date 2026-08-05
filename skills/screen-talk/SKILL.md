---
name: screen-talk
description: >
  Build a HyperFrames video from synced portrait webcam + screen-recording MP4s using the
  screen-talk adapter plan (SCREEN_TALK.json). Routes each beat to house layouts
  explainer-stage (talk + concept diagram + keyword-highlight bullets), screen-work (soft floating
  open-window crop on white, no titlebar + soft-shadow PiP without orange border), or demo-reconstruct
  (stylized product mockup DOM + cursor/typing).
  Trigger on screen-talk, cam+screen, webcam and screen share, tutorial with PiP.
  For creating an empty project folder first, use /new-project ("new project").
  Does not invent ROIs or cursor paths. Not clinical Swiss. Unclear multi-input footage → read this.
---

# Screen-talk workflow

## 0. No project yet?

If the user has no project directory, run **`/new-project`** first (`node scripts/new-project.mjs <name>`),
have them drop `footage/cam.mp4` + `footage/screen.mp4`, then analyze.

## 1. Adapter

```bash
node scripts/analyze.mjs --out projects/<slug>
```

Cam VO is **Bahasa Indonesia** by default (`config/framework.json` → `--language id`). Digression keywords include ID + EN product names.

### After analyze — mandatory chat reply

When analyze finishes, **paste `AGENT_REPLY.md` into the user-facing response** (also printed under `AGENT_REPLY` in the terminal). That block lists:

- beat plan summary
- **Inputs needed from you** (usually **none** — digressions use catalog mockups; only rare blocked needs)

Also written: `NEEDS.md` / `NEEDS.json`, `COPY_TODO.md`.  
If `blockedNeeds > 0`, do **not** start `/screen-talk` build until resolved or **skip**.

### After analyze — mandatory copy pass (framework default)

Before the first `build-compositions`, complete **`references/copy-and-aliases.md`**:

1. Scan transcript for product mishears → write `projects/<slug>/config/display-aliases.json`
2. Author `overlay.eyebrow` / `title` / `bullets` (complete sentences) on **every** explainer-stage beat

Do this even when `blockedNeeds === 0`. Skip only if the user says “build raw / skip copy”.

## Mandatory reads

| When | Read |
| --- | --- |
| Always | `SCREEN_TALK.json`, `DESIGN.md`, `frame.md`, this skill |
| After analyze | `AGENT_REPLY.md`, `NEEDS.md`, `COPY_TODO.md` — relay + clear copy todos |
| Copy / aliases | `references/copy-and-aliases.md` |
| Layout chrome | `design/recipes/explainer-stage.html`, `design/recipes/screen-work.html`, `design/recipes/demo-reconstruct.html` |
| Demo mockups | `design/mockups/demo/<catalog-id>.html` + `design/mockups/demo/README.md` |
| Mode routing | `references/modes.md` |
| Pixel rules | `references/layouts.md` |
| Privacy / PII | `references/privacy.md` |
| Overlay pacing | `references/density.md` |
| What not to invent | `references/build-contract.md` |
| Gates | `references/review-gates.md` |
| Motion / creative | HyperFrames `/hyperframes-animation`, `/hyperframes-creative`, `/hyperframes-core` |
| Explainer taste | Borrow `/faceless-explainer` patterns only inside Layout A content — keep house chrome |

## 1. Resume state

1. If `BRIEF.md` has `workflow: screen-talk`, stay here — do not reroute to clinical Swiss or stock recut themes.
2. Prefer `SCREEN_TALK.json` over chat history for modes, timings, and cam placement.
3. Do not re-run analyze unless the user supplies new source MP4s.

## 2. Build loop

1. Confirm canvas **1920×1080**, cam **portrait**, audio from **cam**.
2. If any `needs.status === "blocked"`, stop and paste `AGENT_REPLY.md` (rare after mockup redesign).
3. **Copy gate:** finish `COPY_TODO.md` / `references/copy-and-aliases.md` (aliases + explainer `overlay.bullets`) unless user skipped copy.
4. Generate comps with the house builder (preferred):

```bash
node scripts/build-compositions.mjs --out projects/<slug>
```

   That applies locked Layout A/B/C rules from `references/layouts.md` + `density.md` (keyword bullets, glass vs stage explainer, left-bleed bloom, mockup DOM typing/cursor + house typing SFX). Short non-intro explainers default to glass over screen. Builder **WARNs** if explainers still lack `overlay.bullets`. Live-screen PII → `references/privacy.md`.
4. Mode → recipe map (when hand-building):
   - `explainer-stage` → `design/recipes/explainer-stage.html`
   - `screen-work` → `design/recipes/screen-work.html`
   - `demo-reconstruct` → catalog mockup from `design/mockups/demo/<id>.html` inside Layout C chrome; animate real nodes on beat timeline with **beat-scoped ids**. Skip → explainer.
5. **Never** invent `enhance.roi` / `cursorPath` / highlights when empty — see build-contract. **Do** author `privacy.masks` (or remount) when PII is visible on live screen.
6. After rebuild: install proxies if needed (`npm run make:proxies -- --out projects/<slug>`), then **one Studio** via `node scripts/studio-preview.mjs --out projects/<slug>`. Never `preview --force-new`. Builder puts **shared cam/screen on `index.html`** (beats are overlays). If Studio can’t play → draft render (`npx hyperframes render --gpu -q draft`).

## 3. Creative bar

- Primary visual ≥ 40% of canvas; ≥ 3 depth layers.
- Layout A: concept diagram + keyword-highlight bullets — never empty grid + lone caption/headline.
- Layout C: mockup must show readable product UI with visible composer typing / pinned ↑ / cursor / plan highlight on timeline.
- Cam bloom must bleed left into the stage on A/C.
- Match reference PNGs in `design/references/` / mockups.
- Indonesian or English copy as transcript provides.

## 4. Done criteria

Follow `references/review-gates.md`: lint → check → privacy Gate 2.5 when needed → Studio/draft → user tweak → `npx hyperframes render --gpu`.
