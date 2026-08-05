# Demo mockup DOM contract

House shells live in `design/mockups/demo/<catalog-id>.html`. Placeholders: `{{bid}}`, `{{label}}`.

## Composer / send (LOCKED)

Chat, IDE agent panel, and notes that type **must**:

1. Composer root: `position:relative; width:100%; box-sizing:border-box; …`
2. Growing text: `#{{bid}}-composer-text` as `inline-block` with GSAP `maxWidth` (not a flex sibling that shrinks the bar)
3. Caret: `#{{bid}}-type-caret` beside the text
4. Send control **pinned to the right**:
   - Outer `#{{bid}}-send-slot` → `position:absolute; right:…; top:50%; transform:translateY(-50%)`
   - Inner `#{{bid}}-send` → the ↑ button (GSAP `scale` only on this node — never on the slot)

**Forbidden:** flex row where text `flex:1` / growing `maxWidth` pushes the ↑ icon along with typing.

## Motion ids (beat-scoped)

| Id | Role |
| --- | --- |
| `#{{bid}}-composer-text` | Type reveal |
| `#{{bid}}-type-caret` | Blink during type |
| `#{{bid}}-send` | Click scale |
| `#{{bid}}-demo-cursor` | Cursor hop (GSAP x/y) |
| `#{{bid}}-cursor-ripple` | Click ripple |
| `#{{bid}}-reply` | Reply fade-in |

## Typing SFX (framework default)

Builder auto-plays `design/sfx/keyboardtyping.mp3` → `projects/<slug>/assets/sfx/keyboardtyping.mp3` on chat / ide / notes typing windows (not pricing). Config: `config/framework.json` → `demoSfx`.

Replace the house file to change the sound globally; do not invent per-project sine clicks.

## New catalog shells

1. Add `design/mockups/demo/<id>.html` obeying this contract  
2. Register id in `catalog/digressions.json` + `MOCKUP_IDS` in `scripts/build-compositions.mjs`  
3. Prefer demo-reconstruct for “store secret / fake product UI” asides (e.g. `google-keep`)
