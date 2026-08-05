# frame.md — Camera-play A-roll v1.1 (16:9)

Single landscape talking-head. Energy comes from **cuts + shot states**, not soft zooms alone.

## Canvas truths

- Canvas **1920×1080**. Source `assets/aroll.mp4`. Audio from the same file, chopped with picture.
- Edited timeline may be shorter than source (silence removed).
- Focal default `(cx: 0.5, cy: 0.42)`.

## Shot grammar

| State | Scale | Feel |
| --- | --- | --- |
| wide | 1.00× | Rest |
| medium | 1.15× | Default talk |
| close | 1.28× | Heat / punch |

Hard-cut between states (new clip + CSS scale). Do not ease between W/M/C.

## Hard rules

- Cap peak ≤ **1.35×** on 1080p.
- Animate / set scale on **wrapper**, never layout props on `<video>`.
- Prefer sentence-boundary shot changes ~every 3–5s.
- No B-roll / captions in v1.1.

## Forbidden

- Portrait screen-talk chrome
- Soft-only “living frame” as the whole edit
- Punching discourse fillers (`jadi`, `oke`, …)
