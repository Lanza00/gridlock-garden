# Gridlock Garden

<p align="center">
  <a href="https://lanza00.github.io/gridlock-garden/">
    <img alt="Play Gridlock Garden" src="https://img.shields.io/badge/%E2%96%B6%20PLAY-GRIDLOCK%20GARDEN-fbf6ec?style=for-the-badge&labelColor=5f9a66">
  </a>
</p>

A cosy block-placement puzzle game. Drag pastel garden tiles onto an 8×8 bed, fill whole rows or columns, and watch them bloom away in a burst of petals.

Built with **TypeScript**, **Phaser 3**, **Vite** and **Vitest**.

<!-- TODO: add a screenshot or GIF, e.g. save it as docs/screenshot.png and uncomment the line below -->
<!-- ![Gridlock Garden screenshot](docs/screenshot.png) -->

## Inspiration

Gridlock Garden is inspired by the block-puzzle genre popularised by **Block Blast**: place pieces on a grid, fill rows and columns, and keep going as long as pieces fit. It is an original fan project built for learning and my portfolio. It is not affiliated with, endorsed by, or connected to the makers of Block Blast. All code, art, sound and the garden theme are original.

## Install it as an app

Gridlock Garden is a Progressive Web App (PWA): you can install it like an app, launch it from your home screen in full screen, and play offline.

- **Android (Chrome):** open the game, tap **⬇ Install app** at the bottom of the screen (or the browser menu ⋮ → **Install app** / **Add to Home screen**).
- **iPhone / iPad (Safari):** open the game, tap the **Share** button, then **Add to Home Screen**.
- **Desktop (Chrome / Edge):** click **⬇ Install app**, or the install icon in the address bar.

Updates install automatically the next time you open the game while online.

## How to play

- You get three pieces at a time. Drag one onto the board; a ghost preview shows where it will land, and rows/columns it would complete glow.
- A piece only drops if every cell fits. Otherwise it springs back to the tray.
- Fill a full row or column to clear it. Rows and columns clear at the same time, so crossing lines are worth a lot.
- When all three pieces are used you get a new set. At least one piece in every set fits, and about half the time one of them can complete a line. Once the board is more than half full, every set includes a piece that can complete a line (when any piece could). The game ends when none of your remaining pieces fit.
- **Undo (once per game):** rewinds the board, pieces and score to before your last move. It also works from the game over screen, so you can rescue a game that just ended.
- **Hint:** tap ✿ Hint and a good spot for one of your pieces pulses on the board (moves that clear lines come first).
- **Haptics:** on phones that support it, placing a piece gives a short tap and clearing lines gives a stronger buzz. The ♪ toggle turns off sound and vibration together.
- **Home screen:** the game opens on a start menu with Play, Continue (your unfinished game is saved automatically, even if you close the tab), and buttons for the leaderboard, stats, themes, sound and how to play. The 🏠 button goes back to it.
- **Leaderboard (🏆):** at game over, type a nickname and post your score. The Leaders screen shows the top 50 this week and of all time, with your own entry and rank highlighted. It's powered by Supabase. Without a connection the game still works and the leaderboard says it's offline.
- **Themes (🎨):** Spring Garden, Night Garden, Autumn and Winter. Your first visit follows your device's light/dark setting; after you pick one it's remembered.
- **Stats (📊):** games played, best and average score, lines cleared, best combo, biggest single clear, pieces placed, and a chart of your last 10 scores. A game you rescue with undo is only counted once. Stats can be reset (with a confirmation).

### Scoring

| Action | Points |
| --- | --- |
| Placing a piece | 1 per cell |
| Clearing lines in one move | 1 → 10, 2 → 30, 3 → 60, 4 → 100 … |
| Combo (each clear adds 1; it breaks after 6 moves in a row with no clear) | line points × 1, 1.25, 1.5, 1.75 … up to ×10 (combo 37) |
| Clearing the whole board ("Garden cleared!") | +300 |

Your best score is saved in the browser (`localStorage`). Sound effects are synthesized with the Web Audio API, so there are no audio files; the ♪ button mutes them.

## Running locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # start the dev server, then open the printed URL
npm test           # run the unit tests once
npm run test:watch # re-run tests on change
npm run build      # type-check and build to dist/
npm run preview    # serve the production build
npm run icons      # regenerate the app icons from public/app-icon.svg
```

## Project structure

```
src/
  logic/          Pure game rules, no Phaser imports (fully unit tested)
    board.ts      Placement checks, line detection, simultaneous row/column clears
    pieces.ts     Shape catalogue generated from base shapes via rotation/mirroring, weighted dealing
    scoring.ts    Line bonus, combo multiplier, board-clear bonus
    game.ts       Game state machine: tray, moves, streaks, refills, undo, hints, game over, best score
    haptics.ts    Vibration patterns for placement, clears and game over
    rng.ts        Injectable / seeded random source for deterministic tests
    leaderboard.ts  Supabase leaderboard client (plain fetch), nickname rules, ranks
    profanity.ts  Nickname filter; word list in profanity-words.json, SQL generated by `npm run gen:sql`
    dealer.ts     Deals each set of pieces: one always fits, ~50% chance of a line-clearing helper (always when crowded)
    save.ts       Auto-save of the unfinished game for Continue (validated on load)
    stats.ts      Lifetime stats: recording games (rescued games replace, not double count), averages, storage
    storage.ts    Safe localStorage wrapper for best score and mute setting
    *.test.ts     Vitest unit tests
  scenes/
    GameScene.ts  Phaser rendering, drag and drop, ghost preview, animations, dialogs (game over, themes, stats)
  audio.ts        Synthesized sound effects and vibration
  themes.ts       All colours: the four theme palettes and how the starting theme is chosen
  layout.ts       Board and screen sizes
  install.ts      "Install app" button support (beforeinstallprompt)
  main.ts         Phaser bootstrap with responsive FIT scaling
public/
  app-icon.svg    Source for all app icons (PNGs generated by `npm run icons`)
```

### Design notes

- **Logic is separate from rendering.** `Game.place()` returns a `PlaceResult` describing everything that happened (cells placed, lines cleared, points, streak, refill, game over). The scene only animates that result, which keeps the rules easy to test without a browser.
- **Deterministic tests.** Randomness is injected, so tests use a seeded PRNG, including a test that plays a full game to completion.
- **No art assets.** Tiles, petals and the board are drawn with Phaser graphics and turned into textures at startup, once per theme. Switching theme rebuilds the scene in the new colours while keeping the game in progress.
- **Installable and offline.** `vite-plugin-pwa` generates the web manifest and a Workbox service worker that precaches the whole game, so it works with no connection and updates itself automatically.
- **Touch and mouse.** On touch screens the dragged piece floats above your finger so you can see where it lands. The canvas scales to fit any screen size.

## Roadmap

Ideas for what's next.

### 🎮 Gameplay

- [ ] **Daily challenge:** the same seeded pieces for everyone each day, with its own leaderboard tab
- [ ] **Achievements:** garden badges such as "Combo ×10", "Clear 4 lines at once", "Score 5,000"
- [ ] **Power-ups (earned, not bought):** e.g. a 🌸 bloom bomb that clears a 3×3 area, or a 🔄 tray reroll, earned from long combos

### ✨ Feel and polish

- [ ] **Line-clear juice:** stronger shake and bigger bursts on multi-line clears, rising sound pitch as combos grow
- [ ] **Background music:** a soft looping garden tune with its own toggle
- [ ] **First-launch tutorial:** 3 quick hands-on steps instead of a text page

### 🛡️ Quality

- [ ] **Score sanity check:** stronger anti-cheat that rejects impossible scores
- [ ] **Accessibility:** a colour-blind friendly theme (patterns on tiles) and a bigger-text option

### 💼 Resume boosters

- [ ] **README polish:** gameplay GIF, screenshots of each theme, test and deploy badges, architecture section (logic vs. rendering)
- [ ] **Android app** with Capacitor
- [ ] **Privacy-friendly analytics** (e.g. Plausible or Umami) to see how many people play

## License

MIT

---

_Gridlock Garden is an independent fan project inspired by Block Blast and is not affiliated with or endorsed by its creators._
