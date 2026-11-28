import Phaser from 'phaser';
import { listenForInstallPrompt } from './install';
import { GameScene } from './scenes/GameScene';
import { HEIGHT, WIDTH } from './layout';
import { safeLocalStorage } from './logic/storage';
import { css, loadTheme } from './themes';

listenForInstallPrompt();

// Paint the page in the saved (or system-preferred) theme straight away, before Phaser boots.
const startTheme = loadTheme(safeLocalStorage());
document.body.style.background = css(startTheme.background);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: startTheme.background,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: { antialias: true, roundPixels: false },
  input: { activePointers: 1 },
  // Lets the game place real HTML elements (the nickname box, the scrolling leaderboard).
  dom: { createContainer: true },
  scene: [GameScene],
});

// Handy for poking at the game from the browser console during development.
if (import.meta.env.DEV) {
  (window as unknown as { __gridlock: Phaser.Game }).__gridlock = game;
}
