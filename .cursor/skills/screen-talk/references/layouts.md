# Layout recipes — pixel rules

Canonical refs:
- Explainer (locked soft studio): `design/mockups/layout-abc-options/2a-explainer.html` + `design/recipes/explainer-stage.html`
- Demo (locked soft studio): `design/mockups/layout-abc-options/2c-demo.html` + `design/recipes/demo-reconstruct.html`
- Screen-work: `design/mockups/screen-work-float/render-agreed.html` + `design/recipes/screen-work.html`

Framework tokens: `config/framework.json` → `softStudio` (A/C) + `screenWork` (B).  
Production comps: `scripts/build-compositions.mjs` (implements these rules for every project).

## Shared

| Token | Value |
| --- | --- |
| Canvas | 1920×1080 |
| BG (A/C) | `#F3F1EC` cream soft-studio wash; right edge fades to cam |
| Accent | `#C45C26` terracotta (eyebrows / keyword highlights) |
| Type | DM Sans body + **Fraunces** headings |
| Cam tall | Soft-float ~480×900, radius **36px**, soft shadow — **no bloom** |
| Cam / screen | **Once on `index.html`** (`#root-cam`, `#root-screen`); beat comps are graphics overlays only |
| Audio | cam only (`#cam-audio` on root) |

## Shared root media (required)

- Same 1 cam + 1 screen file — **not** re-embedded in every beat HTML.
- Root GSAP morphs cam tall (A/C) ↔ PiP (B) and toggles screen opacity at each `beat.t0`.
- Beat roots are **transparent**; Layout A/C left stage is ~1180–1420px so the cam column shows through.
- Root bg is cream for tall layouts, white when first beat is PiP.
- Standalone `-c compositions/b01.html` renders overlays only — QA from `index.html` / draft render.

## Layout A — explainer-stage (LOCKED soft studio)

Two presentations of the same layout family:

### A1 — Stage (long / intro concepts)

- Cream soft-studio wash; stage fades transparent toward cam
- Cam: tall soft-float ~480×900, `border-radius: 36px` — **no round vignette**, **no bloom**, **no orange border**
- Type: terracotta eyebrow + **Fraunces** title + **3 white soft cards** (concept nodes) + **2–3 keyword-led bullets**
- Eyebrow = topic label (never `BEAT 01`); title from `overlay.title`

### A2 — Glass on-screen (short interstitials)

- **No** opaque stage panel / concept cards — glass floats over **live screen**
- Root keeps screen visible + cam **PiP** (`overlay.onScreen: true`)
- Semi-transparent card + text-shadow; terracotta keyword bullets
- Default heuristic (analyze + build): first explainer → stage; other explainers with duration ≤ `config/framework.json` → `explainerOverlay.maxGlassSec` (15s) → glass. Explicit `overlay.onScreen` always wins.

### Copy fields (`overlay`)

| Field | Use |
| --- | --- |
| `eyebrow` | Short topic ALL CAPS (e.g. `API KEY`, `RESEARCH`) |
| `title` | Fraunces headline (complete phrase) |
| `bullets` | 1–3 complete lines (preferred over auto transcript chop) |
| `onScreen` | `true` = glass over screen; `false` = full stage |
| `takeaway` | Optional single line / `a \| b` fallback if no `bullets` |

Footage-only whisper fixes: `projects/<slug>/config/display-aliases.json` (see `config/display-aliases.example.json`). Generics live in `scripts/display-text.mjs`.

- Motion: bullets appear when spoken, then **bounce highlight words on the keyword** (whisper timings) — not an immediate dump
- **Not** caption/transcript walls; **not** a single empty headline; **not** truncated tails like “sangat menarik mungkin untuk”
- All element ids beat-scoped when nested (`b01-…`)
- Cam video lives on root (`#root-cam-frame`), not inside the beat

## Layout B — screen-work (LOCKED — framework)

House defaults live in `config/framework.json` → `screenWork` (builder merges framework → project `SCREEN_TALK.json`).

- Soft **floating open-window** on **white stage** (~230/110 inset, ~1460×860, `border-radius: 48px`) — **no titlebar / traffic lights / device bezel**
- Soft shadow on `#root-screen-wrap`; clip/radius on `#root-screen-frame` (no hairline / edge ring)
- Per-project `screenWork.windowCrop` `{x,y,w,h}` (source pixels). With framework `bakeWindowCrop: true` (default), build ffmpeg-bakes `assets/screen-float.mp4` so the float fills edge-to-edge (no CSS-crop letterbox)
- Screen video + privacy frost live **inside** the float (frost ROIs remap into baked crop space)
- PiP BR ~260×390, soft shadow only — **no orange stroke / top tick**
- Sparse top-band titles only (dark Fraunces on white, terracotta eyebrow)
- Glass on-screen explainers reuse this floating screen chrome
- Agreed mockup: `design/mockups/screen-work-float/render-agreed.html`

## Layout C — demo-reconstruct (LOCKED soft studio — no laptop bezel)

- Same A1 soft-studio chrome (cream wash + tall soft-float cam, no bloom)
- Soft-float mock stage (~1160×820, radius ~40) — **no neon box, no laptop/device bezel, no screenshots**
- Inject stylized DOM from `design/mockups/demo/<catalog-id>.html` (fallback chat if unknown id) — contract: `design/mockups/demo/README.md`
- Chat / IDE / notes: type into `#…-composer-text` + caret; **↑ send pinned absolute-right** on `width:100%` composer; cursor → send; reply fade-in
- Typing windows auto-play house SFX (`config/framework.json` → `demoSfx.typing`)
- Pricing: card enter → cursor → featured plan pulse + ripple
- Beat-scoped `#…-demo-cursor` / `#…-cursor-ripple` moved with GSAP **x/y** (never left/top)
- Title: terracotta eyebrow + Fraunces headline only
- Digressions auto-ready (`needs.kind: demo-mockup`) — no URL / capture gate
- Secrets / Keep-style asides: prefer catalog mockup (`google-keep`, …) over live screen

## Forbidden

- Soft oval / round vignette on Layout A/C cam
- Blue bloom / dark blueprint stages for A/C
- Yellow/orange bottom border on A/C cam
- Screenshot / Ken Burns PNG stage for digressions
- Neon green capture frames / raw cropped sticker dumps
- Laptop/device bezel on digression stages
- Titlebar / traffic-light Mac chrome on the floating screen-work window (soft radius + shadow only)
- Orange PiP stroke / top tick on screen-work
- Dark atmosphere behind screen-work (white stage is locked)
- Duplicate global ids (`#demo-cursor`) across nested digression comps
- Soft vignette cam on Layout B
- Clinical Swiss / transcript caption walls on explainer
- Explainer that is only a card/headline with no concept motion
- Composer send ↑ as a flex sibling that travels with growing typed text
- Opaque “PRIVATE” hatch panels instead of real frost blur for PII
