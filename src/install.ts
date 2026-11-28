/**
 * Tracks whether the browser is offering to install the game as an app
 * (Chrome/Edge/Android fire `beforeinstallprompt`). iPhone Safari never does;
 * there players use Share → Add to Home Screen.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

function notify(): void {
  for (const fn of listeners) fn(deferred !== null);
}

/** Call once at startup, before the game boots, so an early prompt is not missed. */
export function listenForInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own button instead of the browser's mini bar
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

/** Subscribes to availability changes; calls back immediately. Returns an unsubscribe function. */
export function onInstallAvailable(fn: (available: boolean) => void): () => void {
  listeners.add(fn);
  fn(deferred !== null);
  return () => listeners.delete(fn);
}

/** Shows the browser's install dialog. The prompt can only be used once. */
export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  notify();
  await event.prompt();
  await event.userChoice;
}
