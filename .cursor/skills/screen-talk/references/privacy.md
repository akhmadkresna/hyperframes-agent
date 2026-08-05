# Privacy (live screen PII)

House law for screen-talk when webcam + screen footage shows personal data (phone, email, name, API keys, autofill).

## Prefer remount over blur

| Situation | Do this |
| --- | --- |
| Narrating “store the key / Keep / notes vault” | Remount beat to `demo-reconstruct` (`catalog/digressions.json` → e.g. `google-keep`) — **never** show a real secret UI |
| Live Odoo/settings modal revealing an API key string | Remount or frost the key ROI for the whole reveal window |
| Signup / form fields on a **stable** layout | Fixed `privacy.masks` frost ROIs (not tracking blur) |
| Heavy scroll / camera pans of the screen | Probe motion first; tracking blur only if fixed ROIs fail |

## `privacy.masks` (SCREEN_TALK.json)

Author on the beat that owns the timeline window (often `screen-work`):

```json
"privacy": {
  "gag": "progress",
  "masks": [
    {
      "id": "signup-pii",
      "x": 480, "y": 300, "w": 980, "h": 620,
      "at": 90.5,
      "until": 98.5,
      "label": "Private",
      "gag": "progress",
      "blur": 22
    },
    {
      "id": "signup-pii-tail",
      "x": 480, "y": 300, "w": 980, "h": 620,
      "at": 101,
      "until": 104,
      "label": "Private",
      "gag": null
    }
  ]
}
```

- `at` / `until` = **absolute** timeline seconds (builder emits root frost; not beat-local only).
- Frost = clipped **blurred copy** of `screen.mp4` + light wash — never an opaque hatch panel.
- Optional `gag: "progress"` → quest chip (`Hiding PII` → bar → toast), then fades; plain frost stays until `until`.
- Per-mask `"gag": null` overrides beat-level `privacy.gag`.

Builder: `scripts/build-compositions.mjs` → `rootPrivacyFrostHtml` + `privacyGagTimeline`.

## Critical leak: glass `onScreen` after frost ends

If frost ends at beat boundary **and** the next beat is `explainer-stage` with `overlay.onScreen: true`, live screen (and PII) comes back under glass.

**Must:**

1. Extend frost `until` past any remaining form/key frames, **or**
2. Split a **tail** mask when an intervening stage beat hides the screen (`onScreen: false` / stage layout), **or**
3. Force `overlay.onScreen: false` on short explainers that would re-show PII.

Probe frames around the frost edge before draft QA.

## Keep / password vaults / chat composers with secrets

- **Google Keep** (or any notes grid with passwords): frost the **full browser content** ROI for every frame Keep is visible — not a tiny chip. Prefer remount for narrated “simpan key” beats; accidental tab flashes still need full-ROI frost.
- **ChatGPT / Claude composers** with pasted API keys: frost the composer ROI from first secret glyph until the message is gone from the visible composer (extend a **tail** across the next explainer if `onScreen: true`).
- Never leave a one-second Keep flash uncovered between Claude tabs.

## Live typing SFX (`typingSfx`)

Demo-reconstruct chat/ide/notes auto-play house keyboard SFX. For **live** screen-work ChatGPT/Claude typing, author absolute windows on the beat:

```json
"typingSfx": [
  { "id": "claude-type-a", "at": 239.5, "until": 248.5 }
]
```

Builder merges these with demo auto windows (`collectTypingSfxWindows`).

## Motion heuristic

Signup / modal forms with typing/clicks (low scroll) → **fixed ROI**. Do not invent cursor-tracked blur for v1.

## Review

See Gate 2.5 in `references/review-gates.md`.
