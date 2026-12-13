<div align="center">

# Wizard's Chess

Hand-drawn wizard's chess you play with your cursor, against a friend or the computer.

[![MIT](https://img.shields.io/badge/license-MIT-191919?style=flat-square)](LICENSE)
[![built with: Vite + TypeScript](https://img.shields.io/badge/built%20with-Vite%20%2B%20TypeScript-191919?style=flat-square)](https://vite.dev)
[![rules: chess.js](https://img.shields.io/badge/rules-chess.js-191919?style=flat-square)](https://github.com/jhlywa/chess.js)
[![Live site](https://img.shields.io/badge/live-wizards--chess--eta.vercel.app-191919?style=flat-square&logo=vercel&logoColor=white)](https://wizards-chess-eta.vercel.app)

**Made by [@madsinmaking](https://www.instagram.com/madsinmaking/) on Instagram →**

<a href="https://www.instagram.com/madsinmaking/"><img src="docs/instagram.svg" height="28" alt="Instagram @madsinmaking"></a>

### [▶ Try it live](https://wizards-chess-eta.vercel.app)

<a href="https://wizards-chess-eta.vercel.app"><img src="docs/screenshot.jpg" width="720" alt="Wizard's Chess"></a>

</div>

## Run your own copy

1. **Install Node.js.** Get the LTS version from [nodejs.org](https://nodejs.org) if you don't have it (check with `node -v`).

2. **Get the code.** Clone it:

   ```bash
   git clone https://github.com/madisonho/wizards-chess.git
   cd wizards-chess
   ```

   Or click the green **Code** button above, choose **Download ZIP**, and unzip it.

3. **Install and start it.**

   ```bash
   npm install
   npm run dev
   ```

   Then open the address it prints (usually http://localhost:5173).

4. **Put it online (optional).** Import the repo on [Vercel](https://vercel.com/new). It detects Vite, so the default settings work.

## Stack

- [Vite](https://vite.dev/) + TypeScript
- [chess.js](https://github.com/jhlywa/chess.js) for the rules and move generation
- Vitest for tests

## Project layout

```
assets/    hand-drawn SVGs: board, pieces, effects, decor, textures
scripts/   build-black-set.mjs, which recolours the white pieces into the black set
src/game/  game state, notation helpers, and the computer opponent (runs in a web worker)
tests/     unit tests
```

## Artwork

The pieces are drawn once, in `assets/pieces/white`. After editing them, run `npm run assets:black` to regenerate the black set so both sides share the same line art. Don't edit `assets/pieces/black` by hand.

## Credits

- Chess rules and move generation: [chess.js](https://github.com/jhlywa/chess.js) (BSD 2-Clause).
- Inspired by [Ballpoint Gambit](https://ballpoint-gambit.vercel.app/).
- This is a fan project, inspired by the chess game in *Harry Potter*. It isn't affiliated with or endorsed by Warner Bros. or J.K. Rowling.

## License

[MIT](LICENSE). Made by [@madsinmaking](https://www.instagram.com/madsinmaking/). If you post something made with this, please tag so that I can see!
