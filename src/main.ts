import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';
import { COLORS, HEIGHT, WIDTH } from './theme';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: COLORS.background,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: { antialias: true, roundPixels: false },
  input: { activePointers: 1 },
  scene: [GameScene],
});

// Handy for poking at the game from the browser console during development.
if (import.meta.env.DEV) {
  (window as unknown as { __gridlock: Phaser.Game }).__gridlock = game;
}
