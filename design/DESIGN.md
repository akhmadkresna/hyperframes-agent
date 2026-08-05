# DESIGN.md — Screen-Talk house signature

Brand cheat sheet for every screen-talk project.

**Explainer + demo locked look (soft studio):** `config/framework.json` → `softStudio` + recipes `design/recipes/explainer-stage.html` / `demo-reconstruct.html`  
Mockups: `design/mockups/layout-abc-options/2a-explainer.html` + `2c-demo.html`

**Screen-work agreed look (framework-locked):** `config/framework.json` → `screenWork` + recipe `design/recipes/screen-work.html`  
Mockup: `design/mockups/screen-work-float/render-agreed.html`

**Do not use** clinical Swiss, dark blueprint stages, or experimental HyperFrames stock themes.

## Visual Theme

Soft studio tutorial. Cream stages + soft-float cam/panels (same language as Layout B white float). Fraunces headings, DM Sans body, terracotta accents. No blue bloom, no blueprint grid.

## Quick Reference

### Colors

| Role | HEX | Notes |
| --- | --- | --- |
| Soft-studio stage | `#F3F1EC` | Layout A/C atmosphere (cream wash) |
| Soft wash | `#F7F5F0` → `#EDE9E1` | Subtle vertical depth |
| Type primary | `#1a1a1a` | Headlines / body on cream |
| Type muted | `#6a655c` | Secondary labels |
| Accent terracotta | `#C45C26` | Eyebrows, keyword highlights (A/C) |
| Screen-work stage | `#FFFFFF` | Soft float on white — Layout B |
| Card / mock surface | `#FFFFFF` / `#111` | White concept cards; dark mock panels |

### Typography

| Role | Family | Weight | Notes |
| --- | --- | --- | --- |
| Eyebrow | DM Sans | 800 | ALL CAPS, terracotta, tracked |
| Headline | Fraunces | 500 | Soft-studio display |
| Bullets / UI | DM Sans | 700–800 | Keyword highlights in terracotta |
| Concept node | DM Sans | 800 | White soft-float cards |

## Component Stylings

### Layout A — `explainer-stage` (LOCKED soft studio)

- Canvas: 1920×1080
- BG: cream soft-studio wash; right edge fades so cam float reads cleanly
- Left: terracotta eyebrow + **Fraunces** title + **3 white soft cards** (concept nodes) + **2–3 keyword bullets**
- Right: portrait cam tall soft-float (~480×900, `border-radius: 36px`), soft drop shadow only
- **No** blue/purple bloom; **no** orange cam border; **no** soft oval vignette
- Motion: nodes enter, title fades up, bullets appear when spoken, bounce highlights
- Glass on-screen short explainers: dark glass card over live white screen-work (PiP cam)

### Layout B — `screen-work`

- Soft **floating open-window crop** on a **white stage** (rounded ~48px, soft drop shadow on a wrap separate from the clipped frame — no hairline/edge ring) — **no titlebar / traffic lights / laptop bezel**
- Screen video may use authored `screenWork.windowCrop` `{x,y,w,h}` (source pixels) so desk/taskbar are cropped out
- Portrait cam PiP bottom-right: ~260×390, `border-radius: 20px`, **soft shadow only** — **no orange stroke / top tick**
- Optional sparse top-band title (Fraunces / dark type on white, terracotta eyebrow)
- Do not cover cursor / interaction zone with PiP (fixed BR in v1)
- Glass on-screen explainers share this floating screen chrome
- Agreed mockup: `design/mockups/screen-work-float/render-agreed.html`

### Layout C — `demo-reconstruct` (LOCKED soft studio — no laptop bezel)

- Same cream soft-studio stage + tall soft-float cam as Layout A
- Soft-float mock panel (~1160×820, radius ~40) with stylized product DOM from `design/mockups/demo/<catalog-id>.html`
- Motion on real nodes: composer typing + caret, cursor hop + click ripple, reply fade-in; pricing cards get featured-plan pulse
- Beat-scoped ids (`#b03-composer-text`, `#b03-plan-featured`, …) so nested comps don't collide
- Catalog digressions are **auto-ready** (`needs.kind: demo-mockup`); no live URL / `hyperframes capture` gate
- Title: terracotta eyebrow + Fraunces headline only

### Shared

- Audio always from cam track
- Transitions A↔B: short crossfade (~0.4–0.6s); B uses white stage (A/C use cream)

## Spacing & Layout

- Base unit: 8px
- Stage padding (Layout A): ~80 from left; content max-width ~1000px
- Cam tall: right ~64px, top ~80px; radius 36px
- PiP margin (B): ~56–64px from right/bottom

## Iteration Guide

### Do

- Keep soft-float shadows (wrap ≠ clip) — no hard edge rings
- Prefer diagrams / motion over extra text on explainer
- Keep bullets short (keyword-led); appear as units, then bounce highlights
- Keep portrait cam orientation; soft radius, never oval vignette

### Don't

- Dark blueprint / blue bloom stages for A/C
- Round soft vignette on explainer cam
- Orange/yellow stroke under or around explainer cam
- Walls of transcript text on Layout A
- Clinical Swiss themes
- Invent zoom/ROI/cursor when `enhance` stubs are empty
