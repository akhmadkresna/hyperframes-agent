---
name: a-roll
description: >
  Build a HyperFrames video from a single 16:9 A-roll MP4 using CAMERA_PLAY.json.
  v1.1.x: silence cuts + W/M/C hard cuts + punches + slow push/pull (zoom in/out).
  v1.2: phrase captions. No B-roll yet (v2).
  Trigger on a-roll, camera play, talking-head zoom, punch-in, jump cut A-roll,
  captions on talking head. For empty project: "new a-roll project" / --workflow a-roll.
  Not screen-talk. Not clinical Swiss.
---

# A-roll camera-play workflow

## 0. No project yet?

```powershell
node scripts/new-project.mjs <name> --workflow a-roll
```

Drop `footage/aroll.mp4` (16:9 talking head + mic), then analyze.

## 1. Adapter

```powershell
node scripts/analyze-aroll.mjs --out projects/<slug>
```

VO language defaults from `config/framework.json` (Bahasa Indonesia). Override: `--language xx`.

### After analyze — mandatory chat reply

Paste `AGENT_REPLY.md` into the user-facing response. It lists:

- zoom-map summary (punch / ratchet / push counts)
- focal defaults
- how to edit `CAMERA_PLAY.json` before build

Also written: `CAMERA_PLAY.json`, `transcript.json`, `STORYBOARD.md`.

## Mandatory reads

| When | Read |
| --- | --- |
| Always | `CAMERA_PLAY.json`, `design/camera-play/frame.md`, this skill |
| Taste | `references/camera-play.md` |
| Motion | HyperFrames `/hyperframes-animation` — animate **wrapper** `scale`, never video layout props |

## 2. Resume state

1. If `BRIEF.md` / `PROJECT_STATUS.json` has `workflow: camera-play`, stay here — do not route to `/screen-talk`.
2. Prefer `CAMERA_PLAY.json` over chat history for events and timings.
3. Do not re-run analyze unless the user supplies a new A-roll MP4 or asks for a fresh map.

## 3. Build loop

1. Confirm canvas **1920×1080**, source **landscape** A-roll, audio from A-roll.
2. Optionally trim/edit events in `CAMERA_PLAY.json` (taste pass).
3. Generate comps:

```powershell
node scripts/build-camera-play.mjs --out projects/<slug>
```

4. Studio: `npm run studio -- --out projects/<slug>`
5. Release: `npx hyperframes render --gpu --output renders/release.mp4`

## What not to invent

- B-roll clips or stock inserts
- Screen-talk layouts / digression mockups
- Crash zooms unless the brief asks
- Peaks above `globals.maxPeak` (default 1.35)
