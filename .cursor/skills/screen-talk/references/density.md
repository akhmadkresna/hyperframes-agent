# Density — overlay / takeaway pacing

## Explainer-stage (LOCKED — sparse keyword bullets + concept)

- **Default:** concept diagram + **2–3 short keyword-led bullets** (not 5 caption lines).
- Each bullet ≤ ~6 words, form like `Odoo Studio — tanpa koding`. Highlight product terms in orange.
- Motion: **bullets appear when spoken** (whisper word timings), then **bounce highlights on the keyword**. Never dump all bullets up front; never per-word type-on.
- Prefer clauses with product keywords; drop filler openers (“oke guys…”, “pada video…”).
- Long holds (>15s): still max 3 bullets; enrich with diagram / highlight bounce — not more text.
- `overlay.wantCards: true` → same sparse bullets, never a transcript card stack.

```
bulletCount:
  dur < 25s → 2
  else → 3
```

## Screen-work / demo-reconstruct

Reuse talking-head-recut **pacing math** only for optional top-band titles:

```
basePace by durationSec:
  ≤30 → 7s/title
  ≤60 → 10
  ≤180 → 10
  ≤600 → 16
  else → 28

densityMultiplier:
  high (numbers / staccato) → ×0.7
  medium → ×1.0
  low → ×1.5
```

- Layout B: sparse top-band; do not wallpaper the screen.
- Layout C: title from digression hint; mockup DOM + cursor/typing are the visual, not text cards.

## Long holds

If a single beat >15s, enrich **visual** layers (glow bleed, concept diagram, highlight bounce, mockup reply/card pulse) while keeping the same `mode` — do not dump transcript onto the stage.
