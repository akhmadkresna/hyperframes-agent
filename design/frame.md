# frame.md — Screen-Talk (camera inversion)

Invert the house design for the frame. Atoms stay sacred; composition stays free. Numbers come from the script / transcript.

## Camera truths

- Canvas is always **1920×1080** (16:9). Webcam source is always **portrait**.
- Three shots:
  1. **explainer-stage** — speaker as soft-float tall cam on the right; graphics own the cream left stage.
  2. **screen-work** — soft floating open-window crop on white (no bezel / titlebar); speaker is a soft-shadow PiP (no orange border).
  3. **demo-reconstruct** — same soft-float cam chrome as explainer; left stage is a **stylized product mockup DOM** (chat / pricing / IDE), not a screenshot.

## Shot: explainer-stage

- Subject sits in the right third in a tall soft-float rect (~480×900, radius 36) — soft shadow only, **no blue bloom**.
- Left cream stage carries the thesis: terracotta eyebrow → Fraunces headline → white concept cards → keyword bullets.
- Motion: card entrance, title fade-up, speech-synced bullets + highlight bounce — seek-safe GSAP only.

## Shot: screen-work

- Screen floats as a soft rounded window on a **white stage** (no Mac chrome / traffic lights / laptop bezel).
- Prefer authored `screenWork.windowCrop` so only the open app window fills the float.
- Shadow on the wrap; clip/radius on the inner frame (avoids a hard edge ring).
- Titles live in a top safe band (dark type on white, terracotta eyebrow).
- PiP is a soft rounded cam stamp with soft shadow only — **not** an orange-stroked UI chip.
- Prefer clarity of cursor / UI over decorating the screen.

## Shot: demo-reconstruct

- Same tall soft-float cam + cream soft-studio stage as explainer.
- Left stage is a **soft-float stylized HTML mockup** of the digression product (chat composer, pricing cards, IDE agent panel).
- Motion targets real nodes: typing into the composer, cursor hop, plan highlight — not a screenshot + overlay bar.

## Audio

- Narration / mic always from the cam file. Screen audio stays muted unless the brief says otherwise.

## Forbidden on camera

- Dark blueprint / blue bloom stages for explainer or demo
- Light clinical Swiss boards
- Landscape webcam without letterbox warning
- Soft oval vignette on explainer cam; hard orange edge on screen-work PiP (wrong chrome swap)
- Orange PiP stroke / top tick on screen-work
- Dark atmosphere stage behind screen-work (white stage is locked)
