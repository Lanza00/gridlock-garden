import Phaser from 'phaser';
import { Sfx } from '../audio';
import { onInstallAvailable, promptInstall } from '../install';
import { BOARD_PAD, CELL, FONT, GAP, HEIGHT, WIDTH } from '../layout';
import { BOARD_SIZE } from '../logic/board';
import { dragMultiplier, dragPosition, type DragOrigin } from '../logic/drag';
import { Game, TRAY_SIZE, type PlaceResult } from '../logic/game';
import { clearPattern, gameOverPattern, placePattern } from '../logic/haptics';
import type { Cell, Piece } from '../logic/pieces';
import { BOARD_CLEAR_BONUS } from '../logic/scoring';
import { averageScore, emptyStats, loadStats, recordGame, saveStats, type Stats } from '../logic/stats';
import {
  canSubmit,
  cleanNickname,
  findPlayer,
  LeaderboardClient,
  loadNickname,
  loadPostedBest,
  NICKNAME_MAX,
  nicknameProblem,
  readConfig,
  saveNickname,
  savePostedBest,
  type Board,
} from '../logic/leaderboard';
import { loadSavedGame, saveGame } from '../logic/save';
import { loadBest, safeLocalStorage, saveBest } from '../logic/storage';
import { css, loadTheme, saveTheme, THEMES, type Theme, type ThemeId } from '../themes';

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
const PANEL_X = 50;
const PANEL_W = WIDTH - PANEL_X * 2;

interface Drag {
  index: number;
  container: Phaser.GameObjects.Container;
  /** Where the drag began; touch drags move the piece further than the finger (see logic/drag.ts). */
  origin: DragOrigin;
  row: number;
  col: number;
  valid: boolean;
}

/** Data passed to scene.restart so a theme change keeps the game in progress (and the home screen open). */
/** Escapes text before putting it in HTML (nicknames come from other players). */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface SceneData {
  game?: Game;
  home?: boolean;
}

/** Renders the pure `Game` state and turns pointer input into moves. */
export class GameScene extends Phaser.Scene {
  private state!: Game;
  private sfx!: Sfx;
  private theme!: Theme;
  private stats!: Stats;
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
  /** Game over screen. */
  private overlay?: Phaser.GameObjects.Container;
  /** Theme picker or stats dialog. */
  private modal?: Phaser.GameObjects.Container;
  /** Start menu shown on launch and from the home button. */
  private home?: Phaser.GameObjects.Container;
  private homePetals?: Phaser.Time.TimerEvent;
  /** HTML elements (nickname box, scrolling list) that live alongside the game over screen or a dialog. */
  private overlayDom: Phaser.GameObjects.DOMElement[] = [];
  private modalDom: Phaser.GameObjects.DOMElement[] = [];

  private readonly leaderboard = new LeaderboardClient(readConfig(import.meta.env as Record<string, string | undefined>));
  private lbBoard: Board = 'weekly';
  /** Bumped on every leaderboard load, so a slow reply for an old tab is ignored. */
  private lbRequest = 0;
  private posting = false;
  /** The last game posted from this page, so it isn't offered again after an undo. */
  private postedGameId?: string;

  constructor() {
    super('game');
  }

  create(data: SceneData = {}): void {
    this.theme = loadTheme(this.store);
    this.stats = loadStats(this.store);
    const best = loadBest(this.store);
    const saved = data.game ? null : loadSavedGame(this.store);
    this.state = data.game ?? (saved ? Game.fromState(saved, { best }) : new Game({ best }));
    this.home = undefined;
    this.sfx = new Sfx(this.store);
    this.drag = null;
    this.overlay = undefined;
    this.modal = undefined;
    this.overlayDom = [];
    this.modalDom = [];
    this.posting = false;
    this.trayPieces = [];

    this.cameras.main.setBackgroundColor(this.theme.background);
    document.body.style.background = css(this.theme.background);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', css(this.theme.background));

    this.makeTextures();
    this.drawBoard();
    this.createHud();

    this.lineHighlight = this.add.graphics().setDepth(5);
    this.ghosts = Array.from({ length: 9 }, () =>
      this.add.image(0, 0, this.tileKey(0)).setAlpha(0.45).setVisible(false).setDepth(4),
    );
    this.hintImages = Array.from({ length: 9 }, () =>
      this.add.image(0, 0, this.tileKey(0)).setVisible(false).setDepth(4),
    );

    // A theme switch restarts the scene with the same game, so redraw whatever is on the board.
    this.tiles = Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
    this.syncBoardTiles();
    this.displayedScore = this.state.score;
    this.scoreText.setText(String(this.state.score));
    this.buildTray(!data.game);
    this.updateUndoButton();
    if (data.home ?? true) this.showHome(false);

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
  }

  // ---------------------------------------------------------------- textures

  private tileKey(color: number): string {
    return `${this.theme.id}-tile-${color}`;
  }

  private makeTextures(): void {
    const t = this.theme;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    const r = 10;

    if (!this.textures.exists(this.tileKey(0))) {
      t.tiles.forEach((color, i) => {
        g.clear();
        g.fillStyle(t.shades[i], 1);
        g.fillRoundedRect(0, 0, CELL, CELL, r);
        g.fillStyle(color, 1);
        g.fillRoundedRect(0, 0, CELL, CELL - 5, r);
        if (t.glow) {
          g.lineStyle(2, 0xffffff, 0.55);
          g.strokeRoundedRect(2, 2, CELL - 4, CELL - 8, r - 2);
        }
        g.fillStyle(0xffffff, t.shine);
        g.fillRoundedRect(6, 5, CELL - 22, 7, 4);
        this.drawMotif(g, CELL / 2, CELL / 2 + 1, t.shades[i]);
        g.generateTexture(this.tileKey(i), CELL, CELL);
      });

      g.clear();
      g.fillStyle(t.slotShade, 1);
      g.fillRoundedRect(0, 0, CELL, CELL, r);
      g.fillStyle(t.slot, 1);
      g.fillRoundedRect(0, 2, CELL, CELL - 2, r);
      g.generateTexture(`${t.id}-slot`, CELL, CELL);
    }

    if (!this.textures.exists('petal')) {
      g.clear();
      g.fillStyle(0xffffff, 1);
      g.fillEllipse(8, 5, 16, 10);
      g.generateTexture('petal', 16, 10);
    }
    g.destroy();
  }

  /** The small stamp in the middle of each tile: a flower, sparkle, leaf or snowflake. */
  private drawMotif(g: Phaser.GameObjects.Graphics, cx: number, cy: number, shade: number): void {
    const a = Math.min(1, this.theme.shine + 0.2);
    switch (this.theme.motif) {
      case 'flower':
        g.fillStyle(0xffffff, a);
        for (const [dx, dy] of [[0, -6], [6, 0], [0, 6], [-6, 0]]) g.fillCircle(cx + dx, cy + dy, 4.5);
        g.fillStyle(shade, 1);
        g.fillCircle(cx, cy, 3.5);
        break;
      case 'sparkle':
        g.fillStyle(0xffffff, 0.85);
        g.fillTriangle(cx, cy - 10, cx - 3, cy, cx + 3, cy);
        g.fillTriangle(cx, cy + 10, cx - 3, cy, cx + 3, cy);
        g.fillTriangle(cx - 10, cy, cx, cy - 3, cx, cy + 3);
        g.fillTriangle(cx + 10, cy, cx, cy - 3, cx, cy + 3);
        break;
      case 'leaf':
        g.fillStyle(0xffffff, a);
        g.fillEllipse(cx, cy, 10, 18);
        g.lineStyle(2, shade, 1);
        g.lineBetween(cx, cy - 7, cx, cy + 9);
        break;
      case 'snowflake':
        g.lineStyle(2.5, shade, 0.9);
        for (let i = 0; i < 3; i++) {
          const ang = (i * Math.PI) / 3 + Math.PI / 2;
          const dx = Math.cos(ang) * 9;
          const dy = Math.sin(ang) * 9;
          g.lineBetween(cx - dx, cy - dy, cx + dx, cy + dy);
        }
        g.fillStyle(shade, 1);
        g.fillCircle(cx, cy, 2.5);
        break;
    }
  }

  private drawBoard(): void {
    const t = this.theme;
    const g = this.add.graphics();
    g.fillStyle(0x000000, t.dark ? 0.25 : 0.06);
    g.fillRoundedRect(BOARD_X, BOARD_Y + 6, BOARD_PX, BOARD_PX, 22);
    g.fillStyle(t.board, 1);
    g.fillRoundedRect(BOARD_X, BOARD_Y, BOARD_PX, BOARD_PX, 22);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const { x, y } = this.cellCenter(r, c);
        this.add.image(x, y, `${t.id}-slot`);
      }
    }
    // Soft tray backdrop.
    g.fillStyle(t.tray, t.trayAlpha);
    g.fillRoundedRect(BOARD_X, TRAY_Y - 95, BOARD_PX, 190, 22);
  }

  // --------------------------------------------------------------------- HUD

  private createHud(): void {
    const t = this.theme;
    this.add
      .text(WIDTH / 2, 44, 'Gridlock Garden', { fontFamily: FONT, fontSize: '26px', color: css(t.accent), fontStyle: 'bold' })
      .setOrigin(0.5);

    this.scoreText = this.add
      .text(WIDTH / 2, 118, '0', { fontFamily: FONT, fontSize: '64px', color: css(t.text), fontStyle: 'bold' })
      .setOrigin(0.5);

    this.bestText = this.add
      .text(WIDTH / 2, 166, '', { fontFamily: FONT, fontSize: '20px', color: css(t.textSoft) })
      .setOrigin(0.5);
    this.updateBest();

    this.makeButton(44, 44, '🏠', () => this.showHome());
    this.makeButton(106, 44, '↻', () => this.restart()).setFontSize(28);
    this.makeButton(WIDTH - 118, 44, '🎨', () => this.openThemePicker());
    this.muteText = this.makeButton(WIDTH - 46, 44, '', () => {
      this.sfx.toggleMute();
      this.updateMuteLabel();
    });
    this.updateMuteLabel();

    this.undoText = this.makeButton(64, 118, '↶ Undo', () => this.undoMove());
    this.makeButton(WIDTH - 64, 118, '✿ Hint', () => this.showHint());

    // Shown only when the browser offers to install the game as an app.
    const install = this.add
      .text(WIDTH / 2, HEIGHT - 14, '⬇ Install app', {
        fontFamily: FONT,
        fontSize: '17px',
        color: css(t.accent),
        fontStyle: 'bold',
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5, 1)
      .setDepth(20)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });
    install.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      void promptInstall();
    });
    const unsubscribe = onInstallAvailable((available) => install.setVisible(available));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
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
        color: css(this.theme.text),
        backgroundColor: css(this.theme.button),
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

  /** The line under the score: the best score, or the live combo and how long it has left. */
  private updateBest(): void {
    const t = this.theme;
    const left = this.state.comboMovesLeft();
    if (this.state.streak >= 2 && !this.state.over) {
      this.bestText
        .setText(`🔥 Combo ×${this.state.streak} · ${left} ${left === 1 ? 'move' : 'moves'} left`)
        .setColor(css(left <= 2 ? t.text : t.accent))
        .setFontStyle('bold');
    } else {
      this.bestText.setText(`Best ${this.state.best}`).setColor(css(t.textSoft)).setFontStyle('normal');
    }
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
        container.add(this.add.image(c * STEP + CELL / 2, r * STEP + CELL / 2, this.tileKey(piece.color)));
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
    if (this.drag || this.overlay || this.modal || this.home || this.state.over) return;
    if (pointer.y < TRAY_Y - 110 || pointer.y > TRAY_Y + 110) return;
    const index = Phaser.Math.Clamp(Math.floor((pointer.x - BOARD_X) / SLOT_W), 0, TRAY_SIZE - 1);
    const container = this.trayPieces[index];
    if (!container || !this.state.tray[index]) return;

    this.hideHint();
    this.tweens.killTweensOf(container);
    const { w, h } = this.pieceSize(this.state.tray[index]!);
    const lift = pointer.wasTouch ? LIFT_TOUCH : LIFT_MOUSE;
    this.drag = {
      index,
      container,
      origin: {
        pointer: { x: pointer.x, y: pointer.y },
        // Start centred on the finger and floating above it.
        piece: { x: pointer.x - w / 2, y: pointer.y - h - lift },
        multiplier: dragMultiplier(pointer.wasTouch),
      },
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
    const { x, y } = dragPosition(drag.origin, pointer, { width: w, height: h }, { width: WIDTH, height: HEIGHT });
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
      this.ghosts[i].setTexture(this.tileKey(piece.color)).setPosition(x, y).setVisible(true);
    });
    // Glow the rows/columns this drop would complete.
    const lines = this.state.previewLines(drag.index, drag.row, drag.col);
    const g = this.lineHighlight;
    g.fillStyle(this.theme.lineGlow, this.theme.lineGlowAlpha);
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
    const accent = css(this.theme.accent);
    this.sfx.place();
    this.hideHint();

    for (const [r, c] of result.placedCells) {
      const { x, y } = this.cellCenter(r, c);
      const img = this.add.image(x, y, this.tileKey(piece.color)).setDepth(2).setData('color', piece.color);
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

    this.popup(`+${result.score.total}`, center.x, center.y - 10, lineCount > 0 ? 40 : 28, css(this.theme.text));
    if (lineCount > 0 && result.streak >= 2) {
      this.popup(`Combo x${result.streak}!`, WIDTH / 2, BOARD_Y + BOARD_PX / 2 - 30, 44, accent, 150);
    } else if (lineCount >= 2) {
      this.popup(lineCount >= 3 ? 'Full bloom!' : 'Double bloom!', WIDTH / 2, BOARD_Y + BOARD_PX / 2 - 30, 40, accent, 150);
    }
    if (result.boardCleared) {
      this.popup(`Garden cleared! +${BOARD_CLEAR_BONUS}`, WIDTH / 2, BOARD_Y + BOARD_PX / 2 + 30, 34, accent, 300);
      this.gardenClearCelebration();
    }

    this.animateScore();
    if (result.newBest) saveBest(this.store, this.state.best);
    this.updateBest();

    if (result.refilled) this.buildTray(true);
    else this.refreshTrayFit();
    this.updateUndoButton();
    this.autosave();

    if (result.gameOver) {
      this.recordCurrentGame();
      this.time.delayedCall(lineCount > 0 ? 900 : 600, () => this.showGameOver());
    }
  }

  /** Keeps the unfinished game in storage for Continue; a finished game clears it. */
  private autosave(): void {
    saveGame(this.store, this.state.toState());
  }

  /** Saves the current game to the lifetime stats. Re-recording the same game replaces its entry. */
  private recordCurrentGame(): void {
    this.stats = recordGame(this.stats, this.state.summary());
    saveStats(this.store, this.stats);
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
    const t = this.theme;
    for (let i = 0; i < 5; i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const dist = Phaser.Math.Between(30, 70);
      const petal = this.add
        .image(x, y, 'petal')
        .setTint(i % 2 ? t.tiles[color] : t.shades[color])
        .setDepth(15)
        .setAngle(Phaser.Math.Between(0, 360))
        .setScale(Phaser.Math.FloatBetween(0.6, 1.1));
      if (t.additivePetals) petal.setBlendMode(Phaser.BlendModes.ADD);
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

  /** A whole-board petal shower for clearing the garden completely. */
  private gardenClearCelebration(): void {
    const t = this.theme;
    this.cameras.main.flash(250, 255, 255, 255, false);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const { x, y } = this.cellCenter(r, c);
        const delay = 350 + (r + c) * 45;
        this.time.delayedCall(delay, () => this.petalBurst(x, y, (r + c) % t.tiles.length));
      }
    }
  }

  private popup(text: string, x: number, y: number, size: number, color: string, delay = 0): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: FONT,
        fontSize: `${size}px`,
        color,
        fontStyle: 'bold',
        stroke: css(this.theme.background),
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

  // ---------------------------------------------------------------- dialogs

  /** Draws a dimmed backdrop and a rounded panel; returns their objects to put in a container. */
  private panel(top: number, height: number, onBackdrop?: () => void): Phaser.GameObjects.GameObject[] {
    const t = this.theme;
    const dim = this.add.rectangle(0, 0, WIDTH, HEIGHT, t.dim, t.dimAlpha).setOrigin(0).setInteractive();
    if (onBackdrop) dim.on('pointerdown', onBackdrop);
    const g = this.add.graphics();
    g.fillStyle(0x000000, t.dark ? 0.3 : 0.08);
    g.fillRoundedRect(PANEL_X, top + 6, PANEL_W, height, 28);
    g.fillStyle(t.panel, 1);
    g.fillRoundedRect(PANEL_X, top, PANEL_W, height, 28);
    // Swallow taps on the panel so they don't close it.
    const block = this.add.zone(PANEL_X, top, PANEL_W, height).setOrigin(0).setInteractive();
    return [dim, g, block];
  }

  private text(x: number, y: number, value: string, size: number, color: number, bold = false): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, value, { fontFamily: FONT, fontSize: `${size}px`, color: css(color), fontStyle: bold ? 'bold' : 'normal' })
      .setOrigin(0.5);
  }

  /** A pill-shaped button. `filled` uses the accent colour, otherwise the soft button colour. */
  private pill(
    x: number,
    y: number,
    w: number,
    label: string,
    filled: boolean,
    onClick: () => void,
    h = 54,
    fontSize = 22,
  ): Phaser.GameObjects.GameObject[] {
    const t = this.theme;
    const bg = this.add.graphics();
    bg.fillStyle(filled ? t.accent : t.button, 1);
    bg.fillRoundedRect(x - w / 2, y - h / 2, w, h, h / 2);
    const label_ = this.text(x, y, label, fontSize, filled ? t.onAccent : t.text, true);
    const hit = this.add
      .zone(x, y, w, h)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        onClick();
      });
    return [bg, label_, hit];
  }

  private openModal(items: Phaser.GameObjects.GameObject[]): void {
    this.closeModal();
    this.hideHint();
    this.modal = this.add.container(0, 0, items).setDepth(200).setAlpha(0);
    this.tweens.add({ targets: this.modal, alpha: 1, duration: 160 });
  }

  private closeModal(): void {
    this.modal?.destroy();
    this.modal = undefined;
    this.modalDom.forEach((d) => d.destroy());
    this.modalDom = [];
  }

  private closeButton(top: number): Phaser.GameObjects.Text {
    return this.text(PANEL_X + PANEL_W - 34, top + 34, '✕', 26, this.theme.textSoft)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.closeModal());
  }

  // ------------------------------------------------------------ theme picker

  private openThemePicker(): void {
    if (this.drag || this.overlay) return;
    const t = this.theme;
    const top = 170;
    const rowH = 104;
    const height = 110 + THEMES.length * rowH;
    const items = this.panel(top, height, () => this.closeModal());
    items.push(this.text(WIDTH / 2, top + 40, 'Choose a theme', 28, t.text, true), this.closeButton(top));

    THEMES.forEach((theme, i) => {
      const y = top + 90 + i * rowH;
      const x = PANEL_X + 24;
      const w = PANEL_W - 48;
      const selected = theme.id === t.id;
      const card = this.add.graphics();
      card.fillStyle(theme.background, 1);
      card.fillRoundedRect(x, y, w, rowH - 14, 18);
      card.lineStyle(selected ? 4 : 2, selected ? t.accent : t.slotShade, 1);
      card.strokeRoundedRect(x, y, w, rowH - 14, 18);
      const name = this.add
        .text(x + 20, y + 24, theme.name + (selected ? '  ✓' : ''), {
          fontFamily: FONT,
          fontSize: '22px',
          color: css(theme.text),
          fontStyle: 'bold',
        })
        .setOrigin(0, 0.5);
      const swatches = this.add.graphics();
      theme.tiles.forEach((c, k) => {
        const sx = x + 20 + k * 40;
        swatches.fillStyle(theme.shades[k], 1);
        swatches.fillRoundedRect(sx, y + 46, 32, 30, 7);
        swatches.fillStyle(c, 1);
        swatches.fillRoundedRect(sx, y + 46, 32, 27, 7);
      });
      swatches.fillStyle(theme.board, 1);
      swatches.fillRoundedRect(x + w - 74, y + 24, 54, 44, 10);
      swatches.fillStyle(theme.accent, 1);
      swatches.fillCircle(x + w - 47, y + 46, 9);
      const hit = this.add
        .zone(x, y, w, rowH - 14)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation();
          this.applyTheme(theme.id);
        });
      items.push(card, name, swatches, hit);
    });
    this.openModal(items);
  }

  private applyTheme(id: ThemeId): void {
    saveTheme(this.store, id);
    if (id === this.theme.id) {
      this.closeModal();
      return;
    }
    // Rebuild every visual in the new colours while keeping the game in progress.
    this.scene.restart({ game: this.state, home: !!this.home } satisfies SceneData);
  }

  // ------------------------------------------------------------------- stats

  private openStats(confirmReset = false): void {
    if (this.drag) return;
    const t = this.theme;
    const s = this.stats;
    const top = 120;
    const height = 720;
    const items = this.panel(top, height, () => this.closeModal());
    items.push(this.text(WIDTH / 2, top + 40, 'Your garden stats', 28, t.text, true), this.closeButton(top));

    const rows: [string, number][] = [
      ['Games played', s.gamesPlayed],
      ['Best score', Math.max(s.bestScore, this.state.best)],
      ['Average score', averageScore(s)],
      ['Lines cleared', s.totalLines],
      ['Best combo', s.bestCombo],
      ['Biggest single clear', s.biggestClear],
      ['Gardens cleared', s.gardensCleared],
      ['Pieces placed', s.totalPieces],
    ];
    const left = PANEL_X + 34;
    const right = PANEL_X + PANEL_W - 34;
    rows.forEach(([label, value], i) => {
      const y = top + 100 + i * 38;
      items.push(
        this.add.text(left, y, label, { fontFamily: FONT, fontSize: '21px', color: css(t.textSoft) }).setOrigin(0, 0.5),
        this.add
          .text(right, y, value.toLocaleString(), { fontFamily: FONT, fontSize: '22px', color: css(t.text), fontStyle: 'bold' })
          .setOrigin(1, 0.5),
      );
    });

    // Last 10 scores as a small bar chart, oldest on the left.
    const chartTop = top + 430;
    const chartH = 120;
    items.push(
      this.add
        .text(left, chartTop, 'Last 10 games', { fontFamily: FONT, fontSize: '19px', color: css(t.textSoft), fontStyle: 'bold' })
        .setOrigin(0, 0.5),
    );
    const chart = this.add.graphics();
    const base = chartTop + 30 + chartH;
    const chartW = right - left;
    const slot = chartW / 10;
    const max = Math.max(1, ...s.recent);
    chart.fillStyle(t.slotShade, 1);
    chart.fillRect(left, base, chartW, 2);
    s.recent.forEach((score, i) => {
      const h = Math.max(4, (score / max) * chartH);
      const isLast = i === s.recent.length - 1;
      chart.fillStyle(isLast ? t.accent : t.shades[i % t.shades.length], 1);
      chart.fillRoundedRect(left + i * slot + 5, base - h, slot - 10, h, { tl: 6, tr: 6, bl: 0, br: 0 });
      items.push(this.text(left + i * slot + slot / 2, base - h - 12, String(score), 13, t.textSoft));
    });
    items.push(chart);
    if (s.recent.length === 0) {
      items.push(this.text(WIDTH / 2, base - chartH / 2, 'Finish a game to see it here', 18, t.textSoft));
    }

    // Reset, with a confirmation step.
    const btnY = top + height - 56;
    if (confirmReset) {
      items.push(
        this.text(WIDTH / 2, btnY - 52, 'Reset all stats? This cannot be undone.', 19, t.text, true),
        ...this.pill(WIDTH / 2 - 95, btnY, 170, 'Yes, reset', true, () => this.resetStats()),
        ...this.pill(WIDTH / 2 + 95, btnY, 170, 'Cancel', false, () => this.openStats(false)),
      );
    } else {
      items.push(...this.pill(WIDTH / 2, btnY, 200, 'Reset stats', false, () => this.openStats(true)));
    }
    this.openModal(items);
  }

  private resetStats(): void {
    this.stats = emptyStats();
    saveStats(this.store, this.stats);
    this.state.best = 0;
    saveBest(this.store, 0);
    this.updateBest();
    this.openStats(false);
  }

  // -------------------------------------------------------------- game over

  private showGameOver(): void {
    if (this.overlay) return;
    this.closeModal();
    this.sfx.gameOver();
    this.sfx.vibrate(gameOverPattern());
    const t = this.theme;
    const summary = this.state.summary();
    const canRescue = this.state.canUndo();
    const newBest = this.state.score > 0 && this.state.score >= this.state.best;
    // Offer the leaderboard when it's set up and this game hasn't been posted yet.
    const offerPost = this.leaderboard.configured && canSubmit(summary);
    const alreadyPosted = this.postedGameId === summary.id;

    // Work out the layout first so the panel is the right height.
    const top = offerPost ? 270 : 310;
    const titleY = top + 55;
    const scoreY = titleY + 72;
    const bestY = scoreY + 62;
    const postY = bestY + 66;
    const againY = (offerPost ? postY + 34 : bestY) + 72;
    const rescueY = againY + 72;
    const bottom = (canRescue ? rescueY : againY) + 48;

    const items = this.panel(top, bottom - top);
    items.push(
      this.text(WIDTH / 2, titleY, 'No room to grow', 32, t.text, true),
      this.text(WIDTH / 2, scoreY, String(this.state.score), 68, t.text, true),
      this.text(WIDTH / 2, bestY, newBest ? 'New best score!' : `Best ${this.state.best}`, 22, newBest ? t.accent : t.textSoft, newBest),
    );

    if (offerPost) {
      const status = this.text(WIDTH / 2, postY + 44, '', 17, t.textSoft);
      items.push(status);
      if (alreadyPosted) {
        status.setY(postY).setText('✓ Posted to the leaderboard').setColor(css(t.accent));
      } else {
        const input = this.nicknameInput(PANEL_X + 24 + 125, postY, 250);
        const post = this.pill(WIDTH - PANEL_X - 24 - 62, postY, 124, 'Post', true, () => void this.postScore(input, post, status), 50, 21);
        items.push(...post);
        input.addListener('keydown');
        input.on('keydown', (e: KeyboardEvent) => {
          if (e.key === 'Enter') void this.postScore(input, post, status);
        });
      }
    }

    items.push(...this.pill(WIDTH / 2, againY, 220, 'Plant again', true, () => this.restart()));
    if (canRescue) {
      items.push(
        this.text(WIDTH / 2, rescueY, '↶ Undo last move (1 left)', 20, t.accent, true)
          .setPadding(12, 8, 12, 8)
          .setInteractive({ useHandCursor: true })
          .on('pointerdown', () => this.undoMove()),
      );
    }

    this.overlay = this.add.container(0, 0, items).setDepth(100).setAlpha(0);
    this.tweens.add({ targets: this.overlay, alpha: 1, duration: 300 });

    if (newBest) {
      for (let i = 0; i < 6; i++) {
        this.time.delayedCall(i * 120, () =>
          this.petalBurst(Phaser.Math.Between(120, WIDTH - 120), Phaser.Math.Between(top + 20, top + 110), i % t.tiles.length),
        );
      }
    }
  }

  /** Closes the game over screen, including its HTML nickname box. */
  private destroyOverlay(): void {
    this.overlay?.destroy();
    this.overlay = undefined;
    this.overlayDom.forEach((d) => d.destroy());
    this.overlayDom = [];
  }

  /** An HTML text box (so phones show their keyboard), styled to match the theme and remembered between games. */
  private nicknameInput(x: number, y: number, width: number): Phaser.GameObjects.DOMElement {
    const t = this.theme;
    const el = document.createElement('input');
    el.type = 'text';
    el.maxLength = NICKNAME_MAX;
    el.placeholder = 'Your nickname';
    el.setAttribute('autocomplete', 'nickname');
    el.spellcheck = false;
    el.value = loadNickname(this.store);
    Object.assign(el.style, {
      width: `${width}px`,
      height: '50px',
      boxSizing: 'border-box',
      padding: '0 14px',
      borderRadius: '25px',
      border: `2px solid ${css(t.slotShade)}`,
      background: css(t.board),
      color: css(t.text),
      font: `bold 20px ${FONT}`,
      textAlign: 'center',
      outline: 'none',
      userSelect: 'text',
      webkitUserSelect: 'text',
      touchAction: 'auto',
    } satisfies Partial<CSSStyleDeclaration>);
    const dom = this.add.dom(x, y, el).setDepth(101);
    this.overlayDom.push(dom);
    return dom;
  }

  private async postScore(
    input: Phaser.GameObjects.DOMElement,
    post: Phaser.GameObjects.GameObject[],
    status: Phaser.GameObjects.Text,
  ): Promise<void> {
    if (this.posting) return;
    const t = this.theme;
    const el = input.node as HTMLInputElement;
    const name = cleanNickname(el.value);
    const problem = nicknameProblem(name);
    if (problem) {
      status.setText(problem).setColor(css(t.textSoft));
      el.focus();
      return;
    }
    const summary = this.state.summary();
    this.posting = true;
    status.setText('Posting…').setColor(css(t.textSoft));
    const res = await this.leaderboard.submit(name, summary);
    this.posting = false;
    if (!status.active) return; // the screen was closed while posting

    if (!res.ok && res.error !== 'duplicate') {
      status.setText(res.message).setColor(css(t.textSoft));
      return;
    }
    saveNickname(this.store, name);
    savePostedBest(this.store, summary.score);
    this.postedGameId = summary.id;
    el.blur();
    input.setVisible(false);
    post.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Visible).setVisible?.(false));
    status.setY(input.y).setText('✓ Posted!').setColor(css(t.accent));

    const [week, all] = await Promise.all([
      this.leaderboard.rank(summary.score, 'weekly', name),
      this.leaderboard.rank(summary.score, 'all_time', name),
    ]);
    if (status.active && week.ok && all.ok) {
      status.setText(`✓ Posted! #${week.value} this week · #${all.value} all time`);
    }
  }

  // ------------------------------------------------------------- leaderboard

  private openLeaderboard(board: Board = this.lbBoard): void {
    const t = this.theme;
    this.lbBoard = board;
    const top = 110;
    const height = 740;
    const items = this.panel(top, height, () => this.closeModal());
    items.push(this.text(WIDTH / 2, top + 40, '🏆 Leaderboard', 28, t.text, true), this.closeButton(top));

    // Tabs.
    items.push(
      ...this.pill(WIDTH / 2 - 92, top + 100, 172, 'This week', board === 'weekly', () => this.openLeaderboard('weekly'), 46, 19),
      ...this.pill(WIDTH / 2 + 92, top + 100, 172, 'All time', board === 'all_time', () => this.openLeaderboard('all_time'), 46, 19),
    );

    // The list is HTML so it can scroll through all 50 rows.
    const listW = PANEL_W - 48;
    const listH = 470;
    const list = document.createElement('div');
    Object.assign(list.style, {
      width: `${listW}px`,
      height: `${listH}px`,
      overflowY: 'auto',
      boxSizing: 'border-box',
      borderRadius: '16px',
      background: css(t.board),
      color: css(t.text),
      font: `18px ${FONT}`,
      padding: '6px',
      touchAction: 'pan-y',
      overscrollBehavior: 'contain',
    } satisfies Partial<CSSStyleDeclaration>);
    list.innerHTML = this.lbMessage('Loading…');
    const dom = this.add.dom(WIDTH / 2, top + 140 + listH / 2, list).setDepth(201);

    const you = this.text(WIDTH / 2, top + height - 52, '', 18, t.textSoft);
    items.push(you);
    this.openModal(items);
    this.modalDom.push(dom);

    const request = ++this.lbRequest;
    void this.loadLeaderboard(board, list, you, request);
  }

  private lbMessage(text: string): string {
    return `<div style="height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;color:${css(
      this.theme.textSoft,
    )}">${escapeHtml(text)}</div>`;
  }

  private async loadLeaderboard(board: Board, list: HTMLDivElement, you: Phaser.GameObjects.Text, request: number): Promise<void> {
    const t = this.theme;
    const stale = () => request !== this.lbRequest || !you.active;
    if (!this.leaderboard.configured) {
      list.innerHTML = this.lbMessage('The online leaderboard is offline right now.');
      return;
    }
    const res = await this.leaderboard.top(board);
    if (stale()) return;
    if (!res.ok) {
      list.innerHTML = this.lbMessage(res.error === 'offline' ? "You're offline. Connect to see the leaderboard." : res.message);
      you.setText('Leaderboard offline');
      return;
    }

    const rows = res.value;
    const nickname = loadNickname(this.store);
    const mine = findPlayer(rows, nickname);
    if (rows.length === 0) {
      list.innerHTML = this.lbMessage(board === 'weekly' ? 'No scores this week yet. Be the first!' : 'No scores yet. Be the first!');
    } else {
      const medal = ['🥇', '🥈', '🥉'];
      list.innerHTML = rows
        .map((r, i) => {
          const me = i === mine;
          return `<div style="display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:12px;${
            me ? `background:${css(t.accent)};color:${css(t.onAccent)};font-weight:bold;` : i % 2 ? '' : `background:${css(t.slot)};`
          }">
            <span style="width:34px;text-align:right;opacity:.8">${medal[i] ?? i + 1}</span>
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(r.nickname)}${me ? ' (you)' : ''}</span>
            <span style="font-weight:bold">${r.score.toLocaleString()}</span>
          </div>`;
        })
        .join('');
    }

    // Your rank line.
    if (mine >= 0) {
      you.setText(`You're #${mine + 1} ${board === 'weekly' ? 'this week' : 'of all time'} with ${rows[mine].score.toLocaleString()}`).setColor(css(t.accent));
      return;
    }
    const postedBest = loadPostedBest(this.store);
    if (!nickname || postedBest === 0) {
      you.setText('Finish a game to post your score');
      return;
    }
    if (board === 'weekly') {
      you.setText(`Not in this week's top 50 yet. Keep playing!`);
      return;
    }
    const rank = await this.leaderboard.rank(postedBest, board, nickname);
    if (stale()) return;
    you.setText(
      rank.ok
        ? `Your best ${postedBest.toLocaleString()} is #${rank.value} of all time`
        : `Your best posted score: ${postedBest.toLocaleString()}`,
    );
  }

  // ------------------------------------------------------------ undo & hint

  private undoMove(): void {
    if (this.drag || !this.state.undo()) return;
    this.destroyOverlay();
    this.hideHint();
    this.syncBoardTiles();
    this.buildTray(false);
    this.scoreTween?.stop();
    this.displayedScore = this.state.score;
    this.scoreText.setText(String(this.state.score));
    saveBest(this.store, this.state.best);
    this.updateBest();
    this.updateUndoButton();
    this.autosave();
    this.sfx.pickUp();
    this.popup('Rewound!', WIDTH / 2, BOARD_Y + BOARD_PX / 2, 36, css(this.theme.accent));
  }

  /** Rebuilds every tile sprite from the logic board (after an undo or a theme change). */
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
        return this.add.image(x, y, this.tileKey(v - 1)).setDepth(2).setData('color', v - 1);
      }),
    );
  }

  private showHint(): void {
    if (this.drag || this.overlay || this.modal) return;
    const hint = this.state.findHint();
    if (!hint) return;
    this.hideHint();
    const piece = this.state.tray[hint.trayIndex]!;
    piece.shape.cells.forEach(([dr, dc], i) => {
      const { x, y } = this.cellCenter(hint.row + dr, hint.col + dc);
      const img = this.hintImages[i].setTexture(this.tileKey(piece.color)).setPosition(x, y).setVisible(true).setAlpha(0.15);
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
    // A game abandoned part way still counts as played. A finished game was already recorded.
    if (!this.state.over && this.state.moves > 0) this.recordCurrentGame();

    this.destroyOverlay();
    this.closeModal();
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
    this.autosave();
  }

  // ------------------------------------------------------------- home screen

  private canContinue(): boolean {
    return this.state.moves > 0 && !this.state.over;
  }

  /** The start menu: logo with falling petals, Play / Continue, and the smaller menu buttons. */
  private showHome(animate = true): void {
    if (this.drag) return;
    this.hideHome(false);
    this.closeModal();
    this.hideHint();
    if (this.state.over) this.destroyOverlay();
    const t = this.theme;
    const items: Phaser.GameObjects.GameObject[] = [];

    // Solid background that also blocks taps from reaching the board underneath.
    items.push(this.add.rectangle(0, 0, WIDTH, HEIGHT, t.background).setOrigin(0).setInteractive());
    const petalLayer = this.add.container(0, 0);
    items.push(petalLayer);

    // Logo: a little 2x2 bed of tiles, with one slot left for a slowly turning flower.
    const logoY = 215;
    const s = 1.45;
    const off = (CELL * s + 8) / 2;
    const logoTiles: [number, number, number][] = [
      [-1, -1, 0],
      [1, -1, 3],
      [-1, 1, 4],
    ];
    logoTiles.forEach(([dx, dy, color], i) => {
      const img = this.add.image(WIDTH / 2 + dx * off, logoY + dy * off, this.tileKey(color)).setScale(s);
      items.push(img);
      if (animate) {
        img.setScale(0);
        this.tweens.add({ targets: img, scale: s, delay: 120 + i * 90, duration: 380, ease: 'Back.easeOut' });
      }
    });
    const slot = this.add.image(WIDTH / 2 + off, logoY + off, `${t.id}-slot`).setScale(s);
    const flower = this.add.graphics({ x: WIDTH / 2 + off, y: logoY + off });
    flower.fillStyle(t.tiles[5], 1);
    for (const [fx, fy] of [[0, -14], [14, 0], [0, 14], [-14, 0]]) flower.fillCircle(fx, fy, 13);
    flower.fillStyle(t.tiles[2], 1);
    flower.fillCircle(0, 0, 10);
    this.tweens.add({ targets: flower, angle: 360, duration: 12000, repeat: -1 });
    items.push(slot, flower);

    items.push(
      this.text(WIDTH / 2, 360, 'Gridlock Garden', 46, t.accent, true),
      this.text(WIDTH / 2, 405, 'Fill the rows. Watch it bloom.', 20, t.textSoft),
      this.text(WIDTH / 2, 448, `Best ${this.state.best.toLocaleString()}`, 22, t.text, true),
    );

    // Main actions.
    const cont = this.canContinue();
    items.push(...this.pill(WIDTH / 2, 540, 300, cont ? '▶ New game' : '▶ Play', true, () => this.playFromHome(false), 72, 30));
    if (cont) {
      items.push(
        ...this.pill(WIDTH / 2, 628, 300, `Continue · ${this.state.score.toLocaleString()}`, false, () => this.playFromHome(true), 60, 24),
      );
    }

    // Smaller menu buttons.
    const soundIcon = () => (this.sfx.muted ? '🔇' : '🔊');
    const menu: { icon: string; label: string; onClick: (icon: Phaser.GameObjects.Text) => void }[] = [
      { icon: '🏆', label: 'Leaders', onClick: () => this.openLeaderboard() },
      { icon: '📊', label: 'Stats', onClick: () => this.openStats() },
      { icon: '🎨', label: 'Themes', onClick: () => this.openThemePicker() },
      {
        icon: soundIcon(),
        label: 'Sound',
        onClick: (icon) => {
          this.sfx.toggleMute();
          this.updateMuteLabel();
          icon.setText(soundIcon());
        },
      },
      { icon: '❓', label: 'How to', onClick: () => this.openHowTo() },
    ];
    const gapX = 92;
    const rowY = 770;
    menu.forEach(({ icon, label, onClick }, i) => {
      const x = WIDTH / 2 + (i - (menu.length - 1) / 2) * gapX;
      const bg = this.add.graphics();
      bg.fillStyle(t.button, 1);
      bg.fillRoundedRect(x - 36, rowY - 36, 72, 72, 20);
      const iconText = this.text(x, rowY, icon, 30, t.text);
      const labelText = this.text(x, rowY + 54, label, 15, t.textSoft);
      const hit = this.add
        .zone(x, rowY + 8, 84, 100)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation();
          this.sfx.unlock();
          onClick(iconText);
        });
      items.push(bg, iconText, labelText, hit);
    });

    this.home = this.add.container(0, 0, items).setDepth(150);
    if (animate) {
      this.home.setAlpha(0);
      this.tweens.add({ targets: this.home, alpha: 1, duration: 220 });
    }

    // Gently falling petals (sparks at night, leaves in autumn, snow in winter) in the theme's colours.
    const spawn = () => {
      if (!petalLayer.active) return;
      const x = Phaser.Math.Between(0, WIDTH);
      const petal = this.add
        .image(x, -20, 'petal')
        .setTint(Phaser.Utils.Array.GetRandom([...t.tiles, ...t.shades]) as number)
        .setAngle(Phaser.Math.Between(0, 360))
        .setScale(Phaser.Math.FloatBetween(0.7, 1.4))
        .setAlpha(t.dark ? 0.9 : 0.75);
      if (t.additivePetals) petal.setBlendMode(Phaser.BlendModes.ADD);
      petalLayer.add(petal);
      this.tweens.add({
        targets: petal,
        y: HEIGHT + 30,
        x: x + Phaser.Math.Between(-90, 90),
        angle: petal.angle + Phaser.Math.Between(-360, 360),
        duration: Phaser.Math.Between(6000, 10000),
        ease: 'Sine.easeInOut',
        onComplete: () => petal.destroy(),
      });
    };
    for (let i = 0; i < 6; i++) this.time.delayedCall(i * 300, spawn);
    this.homePetals = this.time.addEvent({ delay: 420, loop: true, callback: spawn });
  }

  private hideHome(animate = true): void {
    const home = this.home;
    if (!home) return;
    this.home = undefined;
    this.homePetals?.remove();
    this.homePetals = undefined;
    if (!animate) {
      home.destroy();
      return;
    }
    this.tweens.add({ targets: home, alpha: 0, duration: 200, onComplete: () => home.destroy() });
  }

  /** Play starts a fresh game (an unfinished one still counts in stats); Continue resumes it. */
  private playFromHome(resume: boolean): void {
    this.hideHome();
    if (resume && this.canContinue()) return;
    if (this.state.moves > 0 || this.state.over) this.restart();
  }

  private openHowTo(): void {
    const t = this.theme;
    const top = 170;
    const height = 560;
    const items = this.panel(top, height, () => this.closeModal());
    items.push(this.text(WIDTH / 2, top + 40, 'How to play', 28, t.text, true), this.closeButton(top));
    const lines = [
      '🌱  Drag a piece from the tray onto the board.',
      '🌸  Fill a whole row or column to make it bloom away.',
      '✨  Clear lines on back-to-back moves for a combo.',
      '🔄  Use all three pieces to get three new ones.',
      '🍂  The game ends when none of your pieces fit.',
      '↶  One undo per game, even after game over.',
      '✿  Stuck? Tap Hint to see a good spot.',
    ];
    lines.forEach((line, i) => {
      items.push(
        this.add
          .text(PANEL_X + 30, top + 88 + i * 54, line, {
            fontFamily: FONT,
            fontSize: '19px',
            color: css(t.text),
            wordWrap: { width: PANEL_W - 60 },
          })
          .setOrigin(0, 0),
      );
    });
    items.push(...this.pill(WIDTH / 2, top + height - 50, 200, 'Got it', true, () => this.closeModal()));
    this.openModal(items);
  }
}
