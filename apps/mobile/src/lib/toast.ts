import { telegramWebApp } from './telegram';

type Listener = (message: string) => void;
const listeners = new Set<Listener>();

export function subscribeToast(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Shows a short confirmation at the bottom of the screen (plus a light haptic tick in Telegram). */
export function showToast(message: string) {
  listeners.forEach((fn) => fn(message));
  void telegramWebApp()
    .then((tg) => (tg as { HapticFeedback?: { notificationOccurred: (t: string) => void } } | null)?.HapticFeedback?.notificationOccurred('success'))
    .catch(() => undefined);
}
