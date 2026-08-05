# Review gates

## Gate 0 — After analyze (chat)

- [ ] Read `AGENT_REPLY.md` and **paste it into the chat reply to the user**
- [ ] If `NEEDS.md` has blocked rows, wait — do not build those beats yet (digression mockups are usually auto-ready)
- [ ] `PROJECT_STATUS.json` stage is `analyzed` (ready) or `needs-input` (wait)

## Gate 0.5 — Copy + aliases (framework default)

Mandatory before first build (unless user says **skip copy**). Follow `references/copy-and-aliases.md`.

- [ ] Skim transcript for product mishears → `projects/<slug>/config/display-aliases.json` (footage-only; no duplicate of core aliases)
- [ ] Every `explainer-stage` beat has authored `overlay.eyebrow`, `overlay.title`, `overlay.bullets` (complete sentences — no `BEAT NN`, no truncated tails)
- [ ] `COPY_TODO.md` empty / cleared
- [ ] Glass vs stage: leave `onScreen` unset unless overriding the ≤15s heuristic
- [ ] If frost/PII masks exist: confirm no glass `onScreen` beat re-exposes the same fields after frost `until` (see `references/privacy.md`)

## Gate 1 — Plan

- [ ] `SCREEN_TALK.json` present and beats cover `0 … durationSec`
- [ ] `STORYBOARD.md` frames mirror beats (`status: outline` → `built` → `animated`)
- [ ] `DESIGN.md` / recipes present (house signature)
- [ ] No unresolved blocked needs (or user explicitly skipped → explainer fallback)

User may approve storyboard before heavy build when `storyboard: yes` in `BRIEF.md`.

## Gate 2 — Build

- [ ] Gate 0.5 done (or user skipped copy)
- [ ] Prefer `node scripts/build-compositions.mjs --out projects/<slug>`
- [ ] Builder shows **no** `missing overlay.bullets` warnings (or warnings accepted by user)
- [ ] Each beat has `compositions/<id>.html` (or equivalent sub-comps)
- [ ] Root `index.html` sequences the piece
- [ ] Layout chrome matches references (keyword bullets + concept on A; cursor/typing on mockup C)
- [ ] Demo composers: ↑ send pinned right (`design/mockups/demo/README.md`); typing SFX present for chat/ide/notes

```bash
npx hyperframes lint
npx hyperframes check
```

## Gate 2.5 — Privacy (when live screen has PII)

- [ ] Secrets / API key / Keep-style moments remounted to `demo-reconstruct` when narrative allows
- [ ] Remaining PII covered by `privacy.masks` with absolute `at`/`until` spanning the full form/key window
- [ ] Frost is real blur (not opaque hatch); optional `gag: "progress"` fades after toast
- [ ] Tail mask or `onScreen: false` so glass explainers do not re-show PII
- [ ] Still QA at frost edges before draft render

## Gate 3 — Studio tweak

**One Studio only.** Never run a second preview (HyperFrames will jump to 3003 and double RAM/GPU). Do **not** use `--force-new` — that starts another server while the first keeps running.

### Authoring proxies (required for usable Studio)

Chrome cannot scrub long **HEVC** cam/screen well. Before Studio review:

```bash
npm run make:proxies -- --out projects/<slug>
# installs H.264 30fps into assets/; keeps HEVC in assets/source/
```

If Studio still can’t play (gradual load / stuck scrub): **skip Studio** — review via draft render instead (Gate 3b).

```bash
# Preferred — kills any existing Studio, then starts exactly one on :3002
node scripts/studio-preview.mjs --out projects/<slug>
# or: npm run studio -- --out projects/<slug>

# Stop / list
npm run studio:stop
npm run studio:list
```

After rebuilds, restart via the wrapper (kill + one start). Human adjusts tracks / timeline / PiP. Agent resumes from files; no re-analyze unless sources change.

### Gate 3b — Draft review when Studio is unusable

Full timeline Studio often fails on long nested screen-talk projects (each beat loads cam/screen again). Prefer:

```bash
npm run studio:stop
# Fast visual QA of the whole piece (or a beat):
npx hyperframes render --gpu -q draft -o renders/draft.mp4
# Single beat:
npx hyperframes render --gpu -q draft -c compositions/b01.html -o renders/draft-b01.mp4
```

Watch `renders/draft.mp4` in a normal player. Tweaks → rebuild comps → draft again. Studio is usable after shared-root rebuild + H.264 proxies; still prefer draft for full-length QA.

## Gate 4 — Release

```bash
npx hyperframes render --gpu --output renders/release.mp4
```

Windows native recommended (D3D11 browser GPU + NVENC). Verify with `npx hyperframes doctor` first. Optional: restore HEVC from `assets/source/` before release if you want max source quality (draft/Studio stay on proxies).
