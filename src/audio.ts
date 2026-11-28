import { loadFlag, MUTE_KEY, saveFlag, type KeyValueStore } from './logic/storage';

/**
 * Tiny synthesized sound effects using the Web Audio API, so the game ships
 * with no audio files. The context starts on the first user gesture.
 */
export class Sfx {
  private ctx?: AudioContext;
  muted: boolean;

  constructor(private readonly store?: KeyValueStore) {
    this.muted = loadFlag(store, MUTE_KEY);
  }

  /** Call from a pointer handler: browsers only allow audio after a gesture. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    saveFlag(this.store, MUTE_KEY, this.muted);
    return this.muted;
  }

  private tone(freq: number, duration: number, delay = 0, type: OscillatorType = 'sine', volume = 0.12): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Phone vibration. Shares the sound toggle, so muting also silences haptics. */
  vibrate(pattern: number[]): void {
    if (this.muted || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    // Browsers only allow vibration after the player has tapped the page; skip it until then.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      /* some browsers throw when vibration is blocked; ignore */
    }
  }

  pickUp(): void {
    this.tone(520, 0.06, 0, 'triangle', 0.06);
  }

  place(): void {
    this.tone(330, 0.09, 0, 'triangle', 0.14);
    this.tone(165, 0.08, 0, 'sine', 0.1);
  }

  invalid(): void {
    this.tone(180, 0.12, 0, 'sine', 0.08);
  }

  /** A rising major arpeggio; more lines and longer combos climb higher. */
  bloom(lines: number, streak: number): void {
    const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
    const start = Math.min(streak - 1, 2);
    const count = Math.min(2 + lines, scale.length - start);
    for (let i = 0; i < count; i++) this.tone(scale[start + i], 0.22, i * 0.06, 'sine', 0.1);
  }

  gameOver(): void {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, i * 0.14, 'triangle', 0.1));
  }
}
