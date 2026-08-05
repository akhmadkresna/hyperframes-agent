# Sample brief — screen-talk

## Create a project (agent prompt)

> new project email verification tip

Agent runs `npm run new -- "email verification tip"` → you get `projects/email-verification-tip/footage/`.

Drop:

- `footage/cam.mp4`
- `footage/screen.mp4`

Then:

> analyze this project

or:

```powershell
npm run analyze -- --out projects/email-verification-tip
```

## Build prompt

> Using `/screen-talk`, build this project from `SCREEN_TALK.json` and `DESIGN.md`.
> Trust adapter modes and timings. Use layout recipes only — no clinical Swiss, no freestyle chrome.
> Dense rich content on every `explainer-stage` beat. Then lint, check, and open Studio preview.

Expected project files after analyze:

- `SCREEN_TALK.json`
- `STORYBOARD.md`
- `DESIGN.md` / `frame.md`
- `transcript.json`
- `footage/` (sources) + `assets/` (working copies)
- `design/recipes/*.html`
