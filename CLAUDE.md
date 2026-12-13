# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Wizard's chess: a hand-drawn chess game played with the cursor, against a friend or an AI "wizard". Vite + TypeScript (strict, `noUnusedLocals`/`noUnusedParameters`) + chess.js for the rules. No framework.

## Commands

```bash
npm run dev            # Vite dev server
npm run build          # tsc --noEmit (type check) then vite build
npm run preview        # serve the production build
npm test               # vitest run (tests/**/*.test.ts)
npx vitest run tests/notation.test.ts -t "check"   # one file / one describe or test by name
npm run assets:black   # regenerate assets/pieces/black/*.svg from the white set
npm run assets:raster  # re-render the filtered SVGs to WebP (run after editing any art)
```

There is no lint script; `tsc --noEmit` (part of `build`) is the type check.

## Current state

`index.html` is the game (`src/main.ts`); `gallery.html` is the asset gallery (`src/gallery.ts`, fed by `listAssets()`). The pieces are ivory marble with gold trim and navy star capes, drawn by hand.

## UI

- `src/main.ts` is the controller: the board is centered with the Full screen button under it; the status and match line sit below (scroll to reach; there is no on-screen move list). Full screen adds `html.big` (CSS hides everything but the board) and uses the Fullscreen API where available. It also handles click-to-move selection, the promotion picker, and end-of-game banner. There is no voice input (it was removed). Every command and setting lives in the command palette (`src/ui/palette.ts`, Cmd/Ctrl+K or the panel button); add new ones to the list built in `main.ts`. Opponent and side changes are held in `next` and apply on New game (immediately if no move has been made); the wizard's level applies at once. It only reads `game.chess` and calls `Game` methods. In dev, `window.__wizard` exposes `{ game, board }`.
- `src/ui/board.ts` (`BoardView`) draws pieces over `assets/board/board.svg` (grid spans 20–820 of 840), with file/rank labels in the margin outside the board, handles pointer input on movable pieces (`canDrag`; `onPress` shows the moves as soon as a piece is pressed, `onTap` for a release without dragging, `onDrop` for a drag; pointer capture means the square click handlers never see these, and a dropped move settles from where it was let go instead of sliding), and animates each `Move` with the Web Animations API, then calls `render()` to settle on the real position. Moves are queued in `main.ts` so a fast wizard reply waits for the previous animation. Animations are skipped while the tab is hidden.
- `src/ui/fx.ts` choreographs captures after the reference sheet's attack/destroy strips: the attacker marches up, swaps to its attack pose (`pieceUrl(color, type, 'attack')`), strikes in its own way (pawn spear thrust, knight rears and crashes down, rook topples onto its side and rolls over the victim like a rolling pin, flattening it, then springs upright (it uses its tower drawing, not the attack pose), bishop bolt, queen spell of three braided beams and a rune ring, king sword slash), the victim cracks and splits with shards and dust (the queen's victim instead glows and crumbles from the top into drifting dust, `disintegrate`), then the attacker steps into the square. The camera zooms the `.board` element in on the fight during the approach (its frame clips it), the wind-up, strike and shatter run in slow motion (`SLOW_MO`; every duration goes through `T()`), and it pulls back as the attacker settles. The queen's whole capture, camera included, runs at `QUEEN_PACE` (twice the speed). The board shake uses the `translate` property so it stacks on the camera's `transform`. `FACES` records which way each attack drawing faces; it is mirrored to face the victim. `prefers-reduced-motion` gets a short fade instead. `playPromotion` (called by `BoardView` after the move lands, for either side and the wizard) zooms in on the pawn, which trembles with gold light, cracks and shatters into a heap of rubble (`rubble()`), then the new piece rises out of the heap (clip-path reveal) as the stones tumble off; after a capturing promotion the camera stays close between the two scenes (`releaseCamera` pulls it back if the position changed in between). `playSurrender` (`BoardView.surrender()`, called from `main.ts` on checkmate before the banner) closes in on the mated king, swaps him to `king-unarmed.svg` with `king-sword.svg` overlaid in the same place, and the sword slips, wavers, falls straight forward (drawn by squashing its height, `swordPose`) and clangs flat at his feet; he stays that way (`layDownSword`) until the position changes. `src/ui/sfx.ts` synthesizes the tap, whoosh, thud, crack and clang sounds with WebAudio; `sfx.unlock()` (called in `main.ts`) creates and resumes the audio context on every press and key so sounds played after animations aren't blocked. `BoardView` taps when a quiet move lands, and `landSound` (`src/ui/move-sound.ts`) cracks for a capture that skips its scene (hidden tab, missing victim); `tests/sound.test.ts` covers a capture by every piece and colour.
- `src/ui/captured.ts` draws each side's lost pieces beside the board as ink-edged silhouettes in their own stone colour (ivory or grey, so the side is clear without labels) with a pair of footprints in the opening scene's ink (Marauder's Map style): White's on the left, Black's on the right (swapped while the board is flipped, `.board-row.flipped`, so the bottom player's captures are always on the right), rebuilt from the move history once each capture has played out. `layoutCaptured()` in `main.ts` sizes them (`--shadow`) and moves them into a row under the board (`.board-row.cramped`) when the sides are too narrow.
- `src/ui/intro.ts` plays the opening scene over the page on every load (and from the palette), silently, after the Marauder's Map: a crumpled map (`assets/textures/crumpled.svg`) in a wobbly double ink border fills the screen, the wand (`decor/wand`) is the mouse cursor (tip on the pointer) and nothing starts until the map is clicked (or Enter/Space; the faint oath "I solemnly swear that I am up to no good" over a rippling tap spot invites it), then the title and each line of `LINES` bleed up through the paper (written once with `writeInk`, then revealed by the `.bleed` blur/clip animation) while inked footprints with name labels wander the margins (`src/ui/footsteps.ts`). Then the ink fades, two hand-drawn paper rolls appear at the seam and the map's halves roll apart to uncover the board (`src/ui/scroll-roll.ts` draws the rolls and border in three pen passes that are cycled for a boiling line). Skip or Esc jumps to the unfurl; reduced motion fades the lines in and fades to the board. Sizes can arrive late on phones (before styles apply, as the toolbar settles, on rotation), so a `ResizeObserver` (`fitToPage`) redraws the border and rolls and re-inks the lines whenever the page changes size, shrinking the hand until the lines fit; under 900px wide the footprints use the strips above and below the text instead of the side margins. Styles are in `src/styles/intro.css`.
- `src/ui/ink.ts` writes text by hand (the opening scene's lines): text is laid out in Hershey's single-stroke script (`src/ui/hershey-script.ts`), letters are joined into continuous pen paths (i-dots, t-bars and apostrophes go in after each word), smoothed, timed (slower in curves, pauses on pen lifts, whole piece scaled to `seconds`) and drawn as broad-nib quads appended to SVG paths frame by frame. Fresh ink starts darker and settles (`.fresh` in `game.css`). Transparent SVG text (`.ink-text`, one `<text>` per line, a `<tspan>` stretched over each word) makes the writing selectable. `writeInk` returns `drawTo(t)` for stepping it by hand; reduced motion draws it at once.

## Architecture

**`Game` (`src/game/game.ts`) is the only owner of state.** It wraps a single `chess.js` `Chess` instance plus settings (`opponent: 'wizard' | 'friend'`, `humanSide`, AI `level`). UI code should never mutate `game.chess` directly — call `play()`, `undo()`, `resign()`, `reset()` and subscribe with `on()` to these events:
- `move` (with `by: 'human' | 'wizard'`) — a single animatable move; render and animate from the `Move` object (it carries `captured`, `flags`, `promotion`, `san`).
- `sync` — the position changed without one animatable move (undo, new game); redraw from `game.chess`.
- `thinking` — the wizard is searching.
- `over` — game ended; `outcome()` computes the result (resignation is tracked separately from chess.js).

Gate input with `canHumanMove()` (false while the AI is thinking, the game is over, or it's the wizard's turn). `play()` defaults promotion to a queen.

**AI turn flow:** after each move `afterMove()` checks the outcome and, if it's the wizard's turn, sends the FEN to a Web Worker (`aiClient.ts` → `ai.worker.ts` → `chooseMove` in `ai.ts`) so search never blocks animations. Replies are padded to at least `MIN_THINK_MS`. A `generation` counter bumps on undo/reset so stale worker replies are discarded. When playing the wizard, `undo()` takes back a full turn (back to the human's move); undoing to the start while the human is black makes the wizard open again.

**AI (`ai.ts`):** negamax + alpha-beta, MVV-LVA ordering, optional capture-only quiescence, piece-square tables. Difficulty is in `LEVELS` (First-year / Prefect / Headmaster): search depth, quiescence on/off, and `slackCp` — it picks randomly among root moves within that many centipawns of the best, which is what makes lower levels beatable. `chooseMove` takes an injectable `random` for deterministic tests.

**Notation (`notation.ts`):** `describeMove` produces plain English ("Bishop takes pawn on e5, check") for the status line under the board.

## Assets

`src/assets.ts` is the single source of truth for images: it globs `assets/**/*.{svg,png,webp}` and keys each file by path **without extension**, preferring PNG/WebP over SVG. Artists can drop `knight.png` beside the placeholder `knight.svg` with no code change. Use `assetUrl('decor/owl')` / `pieceUrl(color, type)` rather than importing files directly.

Each piece has an idle drawing (`knight.svg`) and an attack pose (`knight-attack.svg`) used in captures; the gallery shows both. The black piece set is **generated**: `scripts/build-black-set.mjs` palette-swaps the white SVGs (crimson/gold → emerald/silver, stone tones darkened). Edit `assets/pieces/white/*.svg` and run `npm run assets:black`; don't hand-edit the black SVGs (raster overrides placed in `black/` are fine).

**Rendered art:** Safari (so every iPhone) draws SVGs that use an SVG filter, like the ink wobble, at 1x and blurs them. `scripts/build-raster.mjs` (`npm run assets:raster`, Chromium via Playwright) renders the filtered SVGs in `board`, `pieces`, `decor` and `fx` to a WebP beside each, which `assets.ts` then prefers, so **an edited SVG doesn't show until you re-run it**. `assets/raster-manifest.json` holds the source hashes, and `tests/raster.test.ts` fails on a stale or missing image. The SVGs stay the source. The gallery shows the image in use and the SVG's code on the back. `preloadAnimationArt()` fetches attack poses and shards up front, since these files are no longer small enough to be inlined.
