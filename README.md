# HyperFrames Agent Framework

Agent-driven pipelines → HyperFrames Studio → release MP4.

## Workflows

| Workflow | Inputs | Adapter plan | Skill |
| --- | --- | --- | --- |
| **screen-talk** (default) | portrait `cam.mp4` + `screen.mp4` | `SCREEN_TALK.json` | `/screen-talk` |
| **camera-play** (A-roll) | landscape `aroll.mp4` | `CAMERA_PLAY.json` | `/a-roll` |

### Screen-talk house look

Locked in `config/framework.json` (`softStudio` + `screenWork`):

1. **explainer-stage / demo-reconstruct** — cream soft-studio stage, Fraunces headings, terracotta accents, soft-float tall cam (no blue bloom)  
2. **screen-work** — soft floating open-window on white stage, soft-shadow PiP (no orange border)  


### Camera-play (v1)

Single 16:9 talking head with transcript-driven **punch / ratchet / push** digital zooms. No B-roll yet.

Clinical Swiss and other HyperFrames stock themes are **out of scope**.

## Requirements (Windows native recommended)

- Node.js **22+**
- **FFmpeg** / ffprobe on PATH (`winget install ffmpeg`)
- HyperFrames CLI via npx (`npx hyperframes doctor`)
- Local **whisper.cpp + CUDA** (no Whisper API) — see setup below
- Chrome Headless Shell (`npx hyperframes browser ensure`)
- RTX / NVIDIA optional but use `--gpu` for NVENC encode

**Cam audio is always Bahasa Indonesia** (`config/framework.json` → whisper `--language id`, multilingual `small` model — never `*.en`). Override only if needed: `--language xx`.

## Windows setup (CUDA whisper + Chrome)

```powershell
# One-shot: CUDA whisper.cpp prebuild + Chrome Headless Shell + User env
powershell -ExecutionPolicy Bypass -File scripts/setup-windows.ps1
# Open a NEW terminal, then:
npx hyperframes doctor
```

Uses official `whisper-cublas-12.4.0` Windows binaries. Sets `HYPERFRAMES_WHISPER_PATH` to `tools/whisper/Release/whisper-cli.exe`.

## Smoke path (screen-talk)

```powershell
# 0. Health
npm run doctor

# 1. New project (footage drop folder)
# Prefer node on Windows PowerShell (npm.ps1 can drop flags):
node scripts/new-project.mjs my-talk
#    or: npm.cmd run new -- my-talk
#
#    Place files:
#      projects/my-talk/footage/cam.mp4      (portrait webcam + mic)
#      projects/my-talk/footage/screen.mp4   (same length)

# 2. Adapter (crucial)
node scripts/analyze.mjs --out projects/my-talk
#    Skip whisper:
#    node scripts/analyze.mjs --out projects/my-talk --skip-transcribe
#    Explicit paths:
#    node scripts/analyze.mjs --cam path\to\cam.mp4 --screen path\to\screen.mp4 --out projects/my-talk

# 3. Agent build — in Cursor, open projects/my-talk and run /screen-talk
#    See examples/sample-brief.md
#    Prompt "new project" anytime → /new-project skill

# 4. Studio tweak (exactly one Studio — kills duplicates first)
npm run studio -- --out projects/my-talk
# → http://localhost:3002
# Stop: npm run studio:stop

# 5. Release
npx hyperframes render --gpu --output renders/release.mp4
```

## Smoke path (camera-play A-roll)

```powershell
node scripts/new-project.mjs my-aroll --workflow a-roll
# Place: projects/my-aroll/footage/aroll.mp4  (16:9 talking head)

node scripts/analyze-aroll.mjs --out projects/my-aroll
# Skim CAMERA_PLAY.json, then:
node scripts/build-camera-play.mjs --out projects/my-aroll
# Or prompt /a-roll in Cursor

npm run studio -- --out projects/my-aroll
npx hyperframes render --gpu --output renders/release.mp4
```

### Agent prompts

| You say | Agent does |
| --- | --- |
| `new project` / `new project email tip` | `/new-project` → `node scripts/new-project.mjs …` |
| `new a-roll project` / `new camera-play` | `/new-project` → `… --workflow a-roll` |
| `analyze this project` | `node scripts/analyze.mjs --out projects/<slug>` then paste AGENT_REPLY |
| `analyze this a-roll` | `node scripts/analyze-aroll.mjs --out projects/<slug>` then paste AGENT_REPLY |
| `here is the URL …` / `skip b02` | `node scripts/apply-needs.mjs --out … --beat … --url/skip` |
| `/screen-talk` | Build HyperFrames from `SCREEN_TALK.json` |
| `/a-roll` | Build HyperFrames from `CAMERA_PLAY.json` |

## Repo map

| Path | Role |
| --- | --- |
| `scripts/new-project.mjs` | `npm run new` — scaffold + `footage/` (`--workflow a-roll` supported) |
| `scripts/analyze.mjs` | Screen-talk ingest → `SCREEN_TALK.json` |
| `scripts/analyze-aroll.mjs` | A-roll ingest → `CAMERA_PLAY.json` zoom map |
| `scripts/camera-play-map.mjs` | Draft punch / ratchet / push from word timings |
| `scripts/build-compositions.mjs` | Screen-talk HyperFrames comps |
| `scripts/build-camera-play.mjs` | A-roll HyperFrames + GSAP scale |
| `scripts/digression.mjs` | Catalog keyword digression detect |
| `scripts/apply-needs.mjs` | Skip digression → explainer (`--skip`); `--url`/`--capture` deprecated |
| `catalog/digressions.json` | Aside topics (ChatGPT, Claude pricing, …) |
| `scripts/scaffold.mjs` | Shared screen-talk project dirs + design + BRIEF |
| `design/` | Screen-talk `DESIGN.md`, `frame.md`, recipes |
| `design/camera-play/` | A-roll framing rules |
| `schemas/screen-talk.schema.json` | Screen-talk beat contract |
| `schemas/camera-play.schema.json` | Camera-play event contract |
| `skills/new-project/` | Agent: "new project" |
| `skills/screen-talk/` | Agent: build from screen-talk plan |
| `skills/a-roll/` | Agent: build from camera-play plan |

## Adapter outputs

After analyze, the project contains:

- `assets/cam.mp4`, `assets/screen.mp4`
- `SCREEN_TALK.json` — authoritative beat plan  
- `STORYBOARD.md` — outline frames for Studio review  
- `transcript.json`, `activity.json`, `probe.json`  
- `DESIGN.md`, `frame.md`, `design/recipes/`  

## License

Project scaffolding for local use with [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0).
