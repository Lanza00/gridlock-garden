/** Vibration patterns in milliseconds, for navigator.vibrate. */
export function placePattern(): number[] {
  return [12];
}

/** Stronger buzz for clears: one pulse per line, capped, a bit longer during combos. */
export function clearPattern(lines: number, streak: number): number[] {
  const pulses = Math.min(Math.max(lines, 1), 4);
  const length = streak >= 2 ? 45 : 35;
  const pattern: number[] = [];
  for (let i = 0; i < pulses; i++) {
    if (i > 0) pattern.push(30);
    pattern.push(length);
  }
  return pattern;
}

export function gameOverPattern(): number[] {
  return [80, 60, 120];
}
