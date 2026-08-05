# Copy + display aliases (mandatory before first build)

These two jobs are **framework defaults** for every new project. They are *not* optional polish.

Footage-specific *values* stay in the project; the *checklist* is house law.

## Why

Auto transcript chop produces broken on-screen lines (“sangat menarik mungkin untuk”, `UDU19`, `resurs`). Viewers see cards — cards must be complete and correctly spelled.

## Gate — after analyze, before `build-compositions`

Do **both** on every project (unless user says “build raw / skip copy”):

### 1) Display aliases (whisper → screen spelling)

1. Skim `transcript.json` / beat `transcriptSlice.text` for product / brand mishears.
2. Write or update `projects/<slug>/config/display-aliases.json`:

```json
{
  "version": 1,
  "aliases": {
    "MISHEAR": "Correct Name",
    "OTHER TYPO": "Fixed form"
  }
}
```

3. Put **only footage-specific** pairs here. Generics (`resurs→research`, `API-G→API key`, …) already live in `scripts/display-text.mjs` — do not duplicate.

Template: `config/display-aliases.example.json`.

### 2) Explainer card copy (`overlay.*`)

For **every** `mode: explainer-stage` beat, author in `SCREEN_TALK.json`:

| Field | Rule |
| --- | --- |
| `overlay.eyebrow` | Topic ALL CAPS — never `BEAT 01` |
| `overlay.title` | Short complete kicker |
| `overlay.bullets` | 1–3 **complete** lines (ID or EN as spoken). No truncated tails. |
| `overlay.onScreen` | Usually leave unset (heuristic). Set only to override glass vs stage. |

**Bullet quality bar**

- Reads as a finished thought if spoken alone
- Prefer `Keyword — clause` when it helps scan
- Fix product names via aliases, then write the human line
- Reject endings like: `untuk`, `yang`, `kita`, `dan`, `sudah`, `masih`

Example:

```json
"overlay": {
  "eyebrow": "RESEARCH",
  "title": "Belajar dari sumber",
  "bullets": [
    "Agent research ke website yang relevan",
    "Lanjut tes satu use case sederhana"
  ],
  "wantCards": true,
  "takeaway": null
}
```

Glass vs stage is already framework-automatic (`explainerOverlay.maxGlassSec`). You only set `onScreen` when the heuristic is wrong.

## Check before build

```bash
# Builder prints WARN for explainers missing overlay.bullets
node scripts/build-compositions.mjs --out projects/<slug>
```

Also read `COPY_TODO.md` if present (written by analyze) — clear every row before draft QA.

## Do not

- Hardcode another project’s Odoo/ChatGPT sentences into house scripts
- Ship auto-chopped transcript fragments as final card copy
- Skip aliases when the VO clearly mangles a product name
