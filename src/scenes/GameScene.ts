import Phaser from 'phaser';
import { Sfx } from '../audio';
import { BOARD_SIZE } from '../logic/board';
import { Game, TRAY_SIZE, type PlaceResult } from '../logic/game';
import { clearPattern, gameOverPattern, placePattern } from '../logic/haptics';
import type { Cell, Piece } from '../logic/pieces';
import { loadBest, safeLocalStorage, saveBest } from '../logic/storage';
import { BOARD_PAD, CELL, COLORS, CSS, FONT, GAP, HEIGHT, TILE_COLORS, TILE_SHADES, WIDTH } from '../theme';

const STEP = CELL + GAP;
const BOARD_PX = BOARD_SIZE * STEP - GAP + BOARD_PAD * 2;
const BOARD_X = (WIDTH - BOARD_PX) / 2;
const BOARD_Y = 200;
const GRID_X = BOARD_X + BOARD_PAD;
const GRID_Y = BOARD_Y + BOARD_PAD;
const TRAY_Y = 835;
const SLOT_W = BOARD_PX / TRAY_SIZE;
const TRAY_SCALE = 0.5;
/** How far above the pointer a dragged piece floats, so a finger does not hide it. */
const LIFT_TOUCH = 90;
const LIFT_MOUSE = 24;

interface Drag {
  index: number;
  container: Phaser.GameObjects.Container;
  lift: number;
  row: number;
  col: number;
  valid: boolean;
}

/** Renders the pure `Game` state and turns pointer input into moves. */
export class GameScene extends Phaser.Scene {
  private state!: Game;
  private sfx!: Sfx;
  private readonly store = safeLocalStorage();

  private tiles: (Phaser.GameObjects.Image | null)[][] = [];
  private trayPieces: (Phaser.GameObjects.Container | null)[] = [];
  private ghosts: Phaser.GameObjects.Image[] = [];
  private lineHighlight!: Phaser.GameObjects.Graphics;
  private drag: Drag | null = null;

  private scoreText!: Phaser.GameObjects.Text;
  private bestText!: Phaser.GameObjects.Text;
  private muteText!: Phaser.GameObjects.Text;
  private undoText!: Phaser.GameObjects.Text;
  private hintImages: Phaser.GameObjects.Image[] = [];
  private hintTimer?: Phaser.Time.TimerEvent;
  private displayedScore = 0;
  private scoreTween?: Phaser.Tweens.Tween;
  private overlay?: Phaser.GameObjects.Container;

  constructor() {
    super('game');
  }

  create(): void {
    this.state = new Game({ best: loadBest(this.store) });
    this.sfx = new Sfx(this.store);
    this.displayedScore = 0;

    this.makeTextures();
    this.drawBoard();
    this.createHud();

    this.tiles = Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
    this.lineHighlight = this.add.graphics().setDepth(5);
    this.ghosts = Array.from({ length: 9 }, () =>
      this.add.image(0, 0, 'tile-0').setAlpha(0.45).setVisible(false).setDepth(4),
    );

    this.hintImages = Array.from({ length: 9 }, () =>
      this.add.image(0, 0, 'tile-0').setVisible(false).setDepth(4),
    );

    this.buildTray(true);
    this.updateUndoButton();

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
  }

  // ---------------------------------------------------------------- textures

  private makeTextures(): void {
    if (this.textures.exists('tile-0')) return;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    const r = 10;

    TILE_COLORS.forEach((color, i) => {
      g.clear();
      g.fillStyle(TILE_SHADES[i], 1);
      g.fillRoundedRect(0, 0, CELL, CELL, r);
      g.fillStyle(color, 1);
      g.fillRoundedRect(0, 0, CELL, CELL - 5, r);
      g.fillStyle(0xffffff, 0.35);
      g.fillRoundedRect(6, 5, CELL - 22, 7, 4);
      // A little four-petal flower stamped on every tile.
      const cx = CELL / 2;
      const cy = CELL / 2 + 1;
      g.fillStyle(0xffffff, 0.55);
      for (const [dx, dy] of [[0, -6], [6, 0], [0, 6], [-6, 0]]) g.fillCircle(cx + dx, cy + dy, 4.5);
      g.fillStyle(TILE_SHADES[i], 1);
      g.fillCircle(cx, cy, 3.5);
      g.generateTexture(`tile-${i}`, CELL, CELL);
    });

    g.clear();
    g.fillStyle(COLORS.slotShade, 1);
    g.fillRoundedRect(0, 0, CELL, CELL, r);
    g.fillStyle(COLORS.slot, 1);
    g.fillRoundedRect(0, 2, CELL, CELL - 2, r);
    g.generateTexture('slot', CELL, CELL);

    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillEllipse(8, 5, 16, 10);
    g.generateTexture('petal', 16, 10);

    g.destroy();
  }

  private drawBoard(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.06);
    g.fillRoundedRect(BOARD_X, BOARD_Y + 6, BOARD_PX, BOARD_PX, 22);
    g.fillStyle(COLORS.board, 1);
    g.fillRoundedRect(BOARD_X, BOARD_Y, BOARD_PX, BOARD_PX, 22);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const { x, y } = this.cellCenter(r, c);
        this.add.image(x, y, 'slot');
      }
    }
    // Soft tray backdrop.
    g.fillStyle(0xffffff, 0.45);
    g.fillRoundedRect(BOARD_X, TRAY_Y - 95, BOARD_PX, 190, 22);
  }

  // --------------------------------------------------------------------- HUD

  private createHud(): void {
    this.add
      .text(WIDTH / 2, 44, 'Gridlock Garden', { fontFamily: FONT, fontSize: '26px', color: CSS.accent, fontStyle: 'bold' })
      .setOrigin(0.5);

    this.scoreText = this.add
      .text(WIDTH / 2, 118, '0', { fontFamily: FONT, fontSize: '64px', color: CSS.text, fontStyle: 'bold' })
      .setOrigin(0.5);

    this.bestText = this.add
      .text(WIDTH / 2, 166, '', { fontFamily: FONT, fontSize: '20px', color: CSS.textSoft })
      .setOrigin(0.5);
    this.updateBest();

    const restart = this.makeButton(48, 44, '↻', () => this.restart());
    restart.setFontSize(30);

    this.muteText = this.makeButton(WIDTH - 48, 44, '', () => {
      this.sfx.toggleMute();
      this.updateMuteLabel();
    });
    this.updateMuteLabel();

    this.undoText = this.makeButton(64, 118, '↶ Undo', () => this.undoMove());
    this.makeButton(WIDTH - 64, 118, '✿ Hint', () => this.showHint());
  }

  private updateUndoButton(): void {
    const ok = this.state.canUndo();
    this.undoText.setAlpha(ok ? 1 : 0.4);
    this.undoText.setText(this.state.undosLeft > 0 ? '↶ Undo' : '↶ Used');
  }

  private makeButton(x: number, y: number, label: string, onClick: () => void): Phaser.GameObjects.Text {
    const t = this.add
      .text(x, y, label, {
        fontFamily: FONT,
        fontSize: '22px',
        color: CSS.text,
        backgroundColor: '#efe4cd',
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setInteractive({ useHandCursor: true });
    t.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      this.sfx.unlock();
      onClick();
    });
    return t;
  }

  private updateMuteLabel(): void {
    this.muteText.setText(this.sfx.muted ? '♪ off' : '♪ on');
    this.muteText.setAlpha(this.sfx.muted ? 0.6 : 1);
  }

  private updateBest(): void {
    this.bestText.setText(`Best ${this.state.best}`);
  }

  private animateScore(): void {
    this.scoreTween?.stop();
    const from = this.displayedScore;
    const to = this.state.score;
    this.scoreTween = this.tweens.addCounter({
      from,
      to,
      duration: Math.min(600, 120 + (to - from) * 8),
      ease: 'Cubic.easeOut',
      onUpdate: (tw) => {
        this.displayedScore = Math.round(tw.getValue() ?? to);
        this.scoreText.setText(String(this.displayedScore));
      },
    });
    this.tweens.add({ targets: this.scoreText, scale: { from: 1.15, to: 1 }, duration: 250, ease: 'Back.easeOut' });
  }

  // -------------------------------------------------------------------- tray

  private cellCenter(r: number, c: number): { x: number; y: number } {
    return { x: GRID_X + c * STEP + CELL / 2, y: GRID_Y + r * STEP + CELL / 2 };
  }

  private pieceSize(piece: Piece): { w: number; h: number } {
    return { w: piece.shape.width * STEP - GAP, h: piece.shape.height * STEP - GAP };
  }

  private trayHome(index: number, piece: Piece): { x: number; y: number } {
    const { w, h } = this.pieceSize(piece);
    return { x: BOARD_X + SLOT_W * (index + 0.5) - (w * TRAY_SCALE) / 2, y: TRAY_Y - (h * TRAY_SCALE) / 2 };
  }

  private buildTray(animate: boolean): void {
    this.trayPieces.forEach((c) => c?.destroy());
    this.trayPieces = this.state.tray.map((piece, i) => {
      if (!piece) return null;
      const container = this.add.container(0, 0).setDepth(10);
      for (const [r, c] of piece.shape.cells) {
        container.add(this.add.image(c * STEP + CELL / 2, r * STEP + CELL / 2, `tile-${piece.color}`));
      }
      const home = this.trayHome(i, piece);
      container.setPosition(home.x, home.y).setScale(TRAY_SCALE);
      if (animate) {
        container.x += WIDTH;
        this.tweens.add({ targets: container, x: home.x, duration: 380, delay: i * 70, ease: 'Back.easeOut' });
      }
      return container;
    });
    this.refreshTrayFit();
  }

  /** Dim pieces that cannot fit anywhere right now. */
  private refreshTrayFit(): void {
    this.trayPieces.forEach((c, i) => c?.setAlpha(this.state.pieceFits(i) ? 1 : 0.35));
  }

  // ------------------------------------------------------------------- input

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    this.sfx.unlock();
    if (this.drag || this.overlay || this.state.over) return;
    if (pointer.y < TRAY_Y - 110 || pointer.y > TRAY_Y + 110) return;
    const index = Phaser.Math.Clamp(Math.floor((pointer.x - BOARD_X) / SLOT_W), 0, TRAY_SIZE - 1);
    const container = this.trayPieces[index];
    if (!container || !this.state.tray[index]) return;

    this.hideHint();
    this.tweens.killTweensOf(container);
    this.drag = {
      index,
      container,
      lift: pointer.wasTouch ? LIFT_TOUCH : LIFT_MOUSE,
      row: -1,
      col: -1,
      valid: false,
    };
    container.setDepth(30).setAlpha(1);
    this.tweens.add({ targets: container, scale: 1, duration: 110, ease: 'Quad.easeOut' });
    this.sfx.pickUp();
    this.onPointerMove(pointer);
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    const drag = this.drag;
    if (!drag) return;
    const piece = this.state.tray[drag.index]!;
    const { w, h } = this.pieceSize(piece);
    const x = pointer.x - w / 2;
    const y = pointer.y - h - drag.lift;
    drag.container.setPosition(x, y);

    const col = Math.round((x - GRID_X) / STEP);
    const row = Math.round((y - GRID_Y) / STEP);
    if (row === drag.row && col === drag.col) return;
    drag.row = row;
    drag.col = col;
    drag.valid = this.state.canPlace(drag.index, row, col);
    this.updateGhost(drag, piece);
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    const drag = this.drag;
    if (!drag) return;
    // Fast flicks can release without a final move event, so snap to the release point.
    this.onPointerMove(pointer);
    this.drag = null;
    this.hideGhost();

    const piece = this.state.tray[drag.index]!;
    const result = drag.valid ? this.state.place(drag.index, drag.row, drag.col) : null;
    if (!result) {
      this.returnToTray(drag, piece);
      return;
    }
    drag.container.destroy();
    this.trayPieces[drag.index] = null;
    this.applyResult(result, piece);
  }

  private returnToTray(drag: Drag, piece: Piece): void {
    const home = this.trayHome(drag.index, piece);
    const overBoard = drag.container.y + 40 < BOARD_Y + BOARD_PX;
    if (overBoard) this.sfx.invalid();
    this.tweens.add({
      targets: drag.container,
      x: home.x,
      y: home.y,
      scale: TRAY_SCALE,
      duration: 220,
      ease: 'Quad.easeOut',
      onComplete: () => {
        drag.container.setDepth(10);
        this.refreshTrayFit();
      },
    });
  }

  private updateGhost(drag: Drag, piece: Piece): void {
    this.hideGhost();
    if (!drag.valid) return;
    piece.shape.cells.forEach(([dr, dc], i) => {
      const { x, y } = this.cellCenter(drag.row + dr, drag.col + dc);
      this.ghosts[i].setTexture(`tile-${piece.color}`).setPosition(x, y).setVisible(true);
    });
    // Glow the rows/columns this drop would complete.
    const lines = this.state.previewLines(drag.index, drag.row, drag.col);
    const g = this.lineHighlight;
    g.fillStyle(0xffffff, 0.45);
    const span = BOARD_SIZE * STEP - GAP;
    for (const r of lines.rows) g.fillRoundedRect(GRID_X - 3, GRID_Y + r * STEP - 3, span + 6, CELL + 6, 12);
    for (const c of lines.cols) g.fillRoundedRect(GRID_X + c * STEP - 3, GRID_Y - 3, CELL + 6, span + 6, 12);
  }

  private hideGhost(): void {
    this.ghosts.forEach((gh) => gh.setVisible(false));
    this.lineHighlight.clear();
  }

  // ------------------------------------------------------------------ moves

  private applyResult(result: PlaceResult, piece: Piece): void {
    this.sfx.place();
    this.hideHint();

    for (const [r, c] of result.placedCells) {
      const { x, y } = this.cellCenter(r, c);
      const img = this.add.image(x, y, `tile-${piece.color}`).setDepth(2).setData('color', piece.color);
      img.setScale(0.75);
      this.tweens.add({ targets: img, scale: 1, duration: 160, ease: 'Back.easeOut' });
      this.tiles[r][c] = img;
    }

    const center = this.centerOf(result.placedCells);
    const lineCount = result.lines.rows.length + result.lines.cols.length;
    if (lineCount === 0) this.sfx.vibrate(placePattern());
    if (lineCount > 0) {
      this.bloomClear(result.clearedCells, center);
      this.sfx.bloom(lineCount, result.streak);
      this.sfx.vibrate(clearPattern(lineCount, result.streak));
      this.cameras.main.shake(120, 0.002 * Math.min(lineCount, 4));
    }

    this.popup(`+${result.score.total}`, center.x, center.y - 10, lineCount > 0 ? 40 : 28, CSS.text);
    if (result.streak >= 2) {
      this.popup(`Combo x${result.streak}!`, WIDTH / 2, BOARD_Y + BOARD_PX / 2 - 30, 44, CSS.accent, 150);
    } else if (lineCount >= 2) {
      this.popup(lineCount >= 3 ? 'Full bloom!' : 'Double bloom!', WIDTH / 2, BOARD_Y + BOARD_PX / 2 - 30, 40, CSS.accent, 150);
    }
    if (result.boardCleared) {
      this.popup('Garden cleared! +100', WIDTH / 2, BOARD_Y + BOARD_PX / 2 + 30, 32, CSS.accent, 300);
    }

    this.animateScore();
    if (result.newBest) {
      saveBest(this.store, this.state.best);
      this.updateBest();
    }

    if (result.refilled) this.buildTray(true);
    else this.refreshTrayFit();
    this.updateUndoButton();

    if (result.gameOver) this.time.delayedCall(lineCount > 0 ? 900 : 600, () => this.showGameOver());
  }

  private centerOf(cells: Cell[]): { x: number; y: number } {
    const pts = cells.map(([r, c]) => this.cellCenter(r, c));
    return {
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    };
  }

  /** Cleared tiles shrink and spin away in a wave from the drop point, each bursting into petals. */
  private bloomClear(cells: Cell[], origin: { x: number; y: number }): void {
    for (const [r, c] of cells) {
      const img = this.tiles[r][c];
      this.tiles[r][c] = null;
      if (!img) continue;
      const color = (img.getData('color') as number) ?? 0;
      const dist = Phaser.Math.Distance.Between(origin.x, origin.y, img.x, img.y);
      const delay = 80 + dist * 0.6;
      img.setDepth(3);
      this.tweens.add({
        targets: img,
        scale: 0,
        angle: 90,
        alpha: 0.4,
        delay,
        duration: 260,
        ease: 'Back.easeIn',
        onStart: () => this.petalBurst(img.x, img.y, color),
        onComplete: () => img.destroy(),
      });
    }
  }

  private petalBurst(x: number, y: number, color: number): void {
    for (let i = 0; i < 5; i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(30, 70);
      const petal = this.add
        .image(x, y, 'petal')
        .setTint(i % 2 ? TILE_COLORS[color] : TILE_SHADES[color])
        .setDepth(15)
        .setAngle(Phaser.Math.Between(0, 360))
        .setScale(Phaser.Math.FloatBetween(0.6, 1.1));
      this.tweens.add({
        targets: petal,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist + 25,
        angle: petal.angle + Phaser.Math.Between(-180, 180),
        alpha: 0,
        duration: Phaser.Math.Between(500, 800),
        ease: 'Cubic.easeOut',
        onComplete: () => petal.destroy(),
      });
    }
  }

  private popup(text: string, x: number, y: number, size: number, color: string, delay = 0): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: FONT,
        fontSize: `${size}px`,
        color,
        fontStyle: 'bold',
        stroke: '#fbf6ec',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(40)
      .setAlpha(0)
      .setScale(0.6);
    this.tweens.chain({
      targets: t,
      tweens: [
        { alpha: 1, scale: 1, duration: 180, delay, ease: 'Back.easeOut' },
        { y: y - 50, alpha: 0, duration: 650, delay: 350, ease: 'Quad.easeIn' },
      ],
      onComplete: () => t.destroy(),
    });
  }

  // -------------------------------------------------------------- game over

  private showGameOver(): void {
    if (this.overlay) return;
    this.sfx.gameOver();
    this.sfx.vibrate(gameOverPattern());
    const canRescue = this.state.canUndo();
    const panelH = canRescue ? 390 : 330;
    const newBest = this.state.score > 0 && this.state.score >= this.state.best;

    const dim = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x5b4a3a, 0.35).setOrigin(0).setInteractive();
    const panel = this.add.graphics();
    panel.fillStyle(0x000000, 0.08);
    panel.fillRoundedRect(70, 316, WIDTH - 140, panelH, 28);
    panel.fillStyle(COLORS.background, 1);
    panel.fillRoundedRect(70, 310, WIDTH - 140, panelH, 28);

    const title = this.add
      .text(WIDTH / 2, 365, 'No room to grow', { fontFamily: FONT, fontSize: '32px', color: CSS.text, fontStyle: 'bold' })
      .setOrigin(0.5);
    const score = this.add
      .text(WIDTH / 2, 440, String(this.state.score), { fontFamily: FONT, fontSize: '68px', color: CSS.text, fontStyle: 'bold' })
      .setOrigin(0.5);
    const best = this.add
      .text(WIDTH / 2, 505, newBest ? 'New best score!' : `Best ${this.state.best}`, {
        fontFamily: FONT,
        fontSize: '22px',
        color: newBest ? CSS.accent : CSS.textSoft,
        fontStyle: newBest ? 'bold' : 'normal',
      })
      .setOrigin(0.5);

    const btnBg = this.add.graphics();
    btnBg.fillStyle(COLORS.accent, 1);
    btnBg.fillRoundedRect(WIDTH / 2 - 110, 545, 220, 62, 31);
    const btnText = this.add
      .text(WIDTH / 2, 576, 'Plant again', { fontFamily: FONT, fontSize: '26px', color: CSS.white, fontStyle: 'bold' })
      .setOrigin(0.5);
    const hit = this.add
      .zone(WIDTH / 2, 576, 220, 62)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.restart());

    const items: Phaser.GameObjects.GameObject[] = [dim, panel, title, score, best, btnBg, btnText, hit];
    if (canRescue) {
      const rescue = this.add
        .text(WIDTH / 2, 650, '↶ Undo last move (1 left)', {
          fontFamily: FONT,
          fontSize: '20px',
          color: CSS.accent,
          fontStyle: 'bold',
          padding: { x: 12, y: 8 },
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.undoMove());
      items.push(rescue);
    }
    this.overlay = this.add.container(0, 0, items).setDepth(100).setAlpha(0);
    this.tweens.add({ targets: this.overlay, alpha: 1, duration: 300 });

    if (newBest) {
      for (let i = 0; i < 6; i++) {
        this.time.delayedCall(i * 120, () =>
          this.petalBurst(Phaser.Math.Between(120, WIDTH - 120), Phaser.Math.Between(330, 420), i % TILE_COLORS.length),
        );
      }
    }
  }

  // ------------------------------------------------------------ undo & hint

  private undoMove(): void {
    if (this.drag || !this.state.undo()) return;
    this.overlay?.destroy();
    this.overlay = undefined;
    this.hideHint();
    this.syncBoardTiles();
    this.buildTray(false);
    this.scoreTween?.stop();
    this.displayedScore = this.state.score;
    this.scoreText.setText(String(this.state.score));
    saveBest(this.store, this.state.best);
    this.updateBest();
    this.updateUndoButton();
    this.sfx.pickUp();
    this.popup('Rewound!', WIDTH / 2, BOARD_Y + BOARD_PX / 2, 36, CSS.accent);
  }

  /** Rebuilds every tile sprite from the logic board (used after an undo). */
  private syncBoardTiles(): void {
    this.tiles.flat().forEach((t) => {
      if (t) {
        this.tweens.killTweensOf(t);
        t.destroy();
      }
    });
    this.tiles = this.state.board.map((row, r) =>
      row.map((v, c) => {
        if (v === 0) return null;
        const { x, y } = this.cellCenter(r, c);
        return this.add.image(x, y, `tile-${v - 1}`).setDepth(2).setData('color', v - 1);
      }),
    );
  }

  private showHint(): void {
    if (this.drag || this.overlay) return;
    const hint = this.state.findHint();
    if (!hint) return;
    this.hideHint();
    const piece = this.state.tray[hint.trayIndex]!;
    piece.shape.cells.forEach(([dr, dc], i) => {
      const { x, y } = this.cellCenter(hint.row + dr, hint.col + dc);
      const img = this.hintImages[i].setTexture(`tile-${piece.color}`).setPosition(x, y).setVisible(true).setAlpha(0.15);
      this.tweens.add({ targets: img, alpha: 0.7, duration: 380, yoyo: true, repeat: 3, ease: 'Sine.easeInOut' });
    });
    const container = this.trayPieces[hint.trayIndex];
    if (container) {
      this.tweens.add({ targets: container, scale: TRAY_SCALE * 1.15, duration: 190, yoyo: true, repeat: 3, ease: 'Sine.easeInOut' });
    }
    this.hintTimer = this.time.delayedCall(3100, () => this.hideHint());
  }

  private hideHint(): void {
    this.hintTimer?.remove();
    this.hintTimer = undefined;
    for (const img of this.hintImages) {
      this.tweens.killTweensOf(img);
      img.setVisible(false);
    }
    this.trayPieces.forEach((c) => {
      if (c && this.drag?.container !== c && c.scale > TRAY_SCALE) {
        this.tweens.killTweensOf(c);
        c.setScale(TRAY_SCALE);
      }
    });
  }

  private restart(): void {
    this.overlay?.destroy();
    this.overlay = undefined;
    this.drag = null; // its container is destroyed by buildTray below
    this.hideGhost();

    this.tiles.flat().forEach((t) => t?.destroy());
    this.tiles = Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));

    this.hideHint();
    this.state.reset();
    this.updateUndoButton();
    this.scoreTween?.stop();
    this.displayedScore = 0;
    this.scoreText.setText('0');
    this.updateBest();
    this.buildTray(true);
  }
}
