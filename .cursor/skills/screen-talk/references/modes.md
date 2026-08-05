# Mode routing

Adapter emits modes from screen activity + digression catalog.

| Signal | Mode / layout | Cam placement | Primary |
| --- | --- | --- | --- |
| Active screen (no digression) | `screen-work` | `pip-br` | screen |
| Idle / low energy | `explainer-stage` | `right-vignette` | graphics |
| Transcript digression (Claude pricing, ChatGPT aside, …) | `demo-reconstruct` | `right-vignette` | graphics |

## Digressions

Catalog: `catalog/digressions.json` (copied into each project).

- Cam VO language: **Bahasa Indonesia** (`config/framework.json`). Keywords cover ID phrases (`pakai chatgpt`, `harga claude`, …) plus EN product names / whisper mishears (`jgbt`, `udu`, `cloud code`).
- Keyword match on transcript → `demo-reconstruct` with `needs.status: ready`, `kind: demo-mockup`
- After detection, **coalesce** same-aside fragments: consecutive `demo-reconstruct` with the same catalog id become **one beat**; micro `screen-work` (≤~3.5s) glued to that aside is absorbed (avoids chatgpt×3 flicker from activity splits).
- Build injects `design/mockups/demo/<id>.html` (catalog shells + fallback; includes `google-keep` for store-key asides) — **no live URL / screenshot capture**
- Optional skip: `node scripts/apply-needs.mjs --out <project> --beat b0N --skip` → `explainer-stage`

## HyperFrames skill borrow map

| Mode | Borrow |
| --- | --- |
| `explainer-stage` | `/faceless-explainer` + animation/creative |
| `screen-work` | `/general-video` + overlay pacing |
| `demo-reconstruct` | `/product-launch-video` motion taste on **mockup DOM** (typing, cursor, highlights); recipe `design/recipes/demo-reconstruct.html` |

### Demo-reconstruct motion (framework default)

- Cursor + ripple + composer typing must live on the **beat composition timeline** (`window.__timelines[beatId]`), not only as static HTML.
- Use **beat-scoped ids** (`b15-composer-text`, `b15-demo-cursor`) so nested mounts do not collide.
- Composer/send DOM contract is locked — `design/mockups/demo/README.md` (↑ stays on the right; typing SFX from `demoSfx`).
- Animate real mock nodes — not Ken Burns on a PNG.
- One digression id → **one** beat (coalesced), not three micro-cuts.

### Live screen PII

When screen-work (or glass on-screen) shows phone/email/name/keys: follow `references/privacy.md` (fixed frost masks and/or remount to demo).

Do **not** switch house chrome to clinical Swiss.
