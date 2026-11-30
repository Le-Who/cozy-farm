# Cozy Farm: D1 portrait touch, soil before seeds

One standalone browser recipe. It does not run at import during the normal game suite and does not change the game. It complements, rather than repeats, the already checked desktop D1/D14 flow. **This sibling was syntax-checked only; no touch PASS, screenshots, build, or deployment yet.**

## Inputs and run

- Game: `Le-Who/cozy-farm@c92c467d9227382ef13a88276cd5c4881bacf647`, parent `5952acdbaea98c26c3b29a64b48458e378ed2fd9`. The script verifies Git blob hashes of the exact game logic, canvas layout, CSS, save keys, and fixture before serving.
- Authenticated desktop driver: `3823f89cf838447e10a9f52aac8d9aa6c8814242`, `game/tests/browser/d14-release/desktop-d1-d14-till.mjs` blob `654b0ea1f522094b7ac7dcb32321f2b6cab26f6c`. Same baseline and two ordinary D1 actions inherited from focused test blob `ae9bf3edaa467a5418a0ff21c6dc43f1e7bca7b4` and `commission-player.ts` blob `138f0d9115cacb78240f85ea2443eb94acc782a7`: select beetroot, sow its last seed in already tilled #13. Test starts at Home, D1, 21 coins, target #0 still bare, two wheat seeds and no beetroot. This is a model-earned start, not a two-action browser replay.
- Needs full exact local checkout with assets and its installed dependencies, existing Playwright and Chromium. An ephemeral localhost server and fresh local context replace neither the site nor a personal profile. Viewport 412×915 CSS at DPR2 (824×1830 device pixels), Chromium `isMobile` with `hasTouch`, ordinary animation. Browser sandbox stays on; external requests are blocked. Vite cache and evidence go only to the output directory.

```sh
EARLY_GAME_ROOT=/absolute/path/to/exact/game \
PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core/index.mjs \
CHROMIUM_PATH=/absolute/path/to/chromium \
EARLY_FIELD_OUTPUT=/absolute/path/to/fresh-artifact-dir \
node --test touch-d1-till.mjs
```

For a headed run use a full Chromium executable and `EARLY_FIELD_HEADED=1`. No install, browser launch, real save access, or remote write is part of preparing this recipe.

## Exact pass criteria

1. Record the live CSS/media match, canvas bounds and buffer, viewport/DPR, visible portrait CTA, pointer target and screenshot before input. The existing Home layout must activate the field camera itself. If no supported portrait control is present, mark **INCOMPLETE** without a workaround. No CSS overrides, forced clicks or hidden control calls.
2. At the measured, enabled and unobstructed CTA centre, send one trusted touch to **«Вскопать землю»**. Only #0 is tilled, +3 ordinary tutorial coins, no seed consumed, no chooser, exactly one primary v7 write. The same context now offers **«Выбрать семена»**.
3. Verify the canvas route independently. In the live auto-field camera measure a single candidate centre using the pinned native layout. Diagnostic mouse hover is read-only; require the actual canvas hit test and the live hint for the **unique** tilled plot in this fixture (no other tilled plots before the tap). Record relative coordinates only after that check, then send a genuine touch to that point. If mapping fails, keep the observed till result but mark the rest **INCOMPLETE**; do not guess coordinates or tap a different control. The same bed opens ten seed tiles, with one previewed crop (which does not have to be the selected field seed), with zero extra writes.
4. Tap owned wheat preview, then **«Выбрать пшеницу»**; confirm token `sc1|home|1|wheat|0|…`. Viewing writes nothing; selecting writes once and closes to original still-tilled #0. Finally tap **«Посеять: пшеница»**. Exactly one wheat seed is consumed, exactly one additional write. No automatic purchase or sow. Whole-save snapshots must match ordinary reducers at each stage; the test checks that all five behavioral actions were trusted touch events. No reward beyond the normal tutorial till coins.

`touch-d1-report.json` records complete/failed/incomplete status, ordered steps, JavaScript errors and pointer ownership, not just an exit code. View screenshots 00–05 and distinguish genuine Chromium touch emulation from physical device or Safari testing.
