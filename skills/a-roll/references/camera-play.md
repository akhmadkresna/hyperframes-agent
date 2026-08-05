# Camera-play taste (A-roll v1.2)

| Layer | Version | Job |
| --- | --- | --- |
| Silence cuts + W/M/C hard cuts + punches | v1.1 | Edit energy / fake multi-cam |
| Slow push / pull | v1.1.x | Emotional zoom in / out |
| Phrase captions | v1.2 | Eye motion + readability |
| B-roll | v2 | Illustrate nouns |

## Slow push (zoom in)

- Ease `sine.inOut` over ~5–6s, peak ~**1.13×** on a held medium shot
- Cue on thesis / betrayal lines (`faktanya`, `masalahnya`, `tidak ada pemberitahuan`, …)
- ≤1 push per ~48s; freeze W/M/C hard cuts during the push window
- Pull near outro toward wide

## Captions

- Phrase chunks (~0.5–2.8s), lower-third, white + shadow
- Synced to **edited** timeline (after silence removal)
- Pop in / fade out via GSAP — not burned into source

## Shot scales

| State | Scale |
| --- | --- |
| wide | 1.00× |
| medium | 1.15× |
| close | 1.28× |
| punch | 1.26–1.32× hold |
| push peak | ~1.13× absolute ease target (from medium) |
