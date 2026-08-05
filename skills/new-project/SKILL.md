---
name: new-project
description: >
  Scaffold a new HyperFrames project with a footage/ drop folder.
  Default: screen-talk (portrait cam.mp4 + screen.mp4).
  Also: camera-play A-roll via --workflow a-roll (landscape aroll.mp4).
  Trigger on "new project", "create project", "scaffold project",
  "start a screen-talk", "new a-roll project", "new camera-play project".
---

# New project

When the user asks for a **new project**:

## 1. Pick workflow + name

- **screen-talk** (default) — webcam + screen tutorial
- **camera-play / a-roll** — if they say a-roll, camera play, talking-head zoom, single cam

If unclear and they only said "new project", default to screen-talk (or ask once).

Slugify the name to kebab-case under `projects/`.

## 2. Run

Screen-talk:

```powershell
node scripts/new-project.mjs <project-name>
```

A-roll camera-play:

```powershell
node scripts/new-project.mjs <project-name> --workflow a-roll
```

## 3. Tell the user where to put footages

### screen-talk

```
projects/<slug>/footage/cam.mp4
projects/<slug>/footage/screen.mp4
```

### camera-play

```
projects/<slug>/footage/aroll.mp4   ← 16:9 talking head + mic
```

## 4. After they drop files

Screen-talk:

```powershell
node scripts/analyze.mjs --out projects/<slug>
```

Then paste `AGENT_REPLY` and continue with `/screen-talk` if nothing is blocked.

A-roll:

```powershell
node scripts/analyze-aroll.mjs --out projects/<slug>
```

Then paste `AGENT_REPLY` and continue with `/a-roll` (optional taste edit of `CAMERA_PLAY.json` first).

Do **not** invent footage.
