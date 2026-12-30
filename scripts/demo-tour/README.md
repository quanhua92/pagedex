# PageDex Feature Tour Video

Records a short, chaptered MP4 tour of PageDex running against a throwaway temporary vault.

## Requirements

- `pnpm build` (done automatically by `run.sh`)
- `ffmpeg` and `ffprobe` on `PATH`
- Chromium installed for `playwright-core` (or Chrome/Edge detected by `test/playwright/helpers/harness.js`)

## Usage

```bash
scripts/demo-tour/run.sh                        # saves ./pagedex-tour-<date>.mp4
scripts/demo-tour/run.sh ~/Movies/pagedex.mp4   # custom output path
TOUR_KEEP=1 scripts/demo-tour/run.sh            # keep intermediate frames for inspection
```

## Chapters

1. **Reading, wikilinks, and hardened Mermaid diagrams**
2. **Editing with unsaved-text protection**
3. **Multi-tab reading and Quick Switcher**
4. **Folder previews and settings**
