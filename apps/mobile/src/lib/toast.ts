import { telegramWebApp } from './telegram';

export type ToastAction = { label: string; onPress: () => void };
type Listener = (message: string, action?: ToastAction) => void;
const listeners = new Set<Listener>();

export function subscribeToast(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Shows a short confirmation at the bottom of the screen (plus a light haptic tick in Telegram). An action («Отменить») keeps it longer. */
export function showToast(message: string, action?: ToastAction) {
  listeners.forEach((fn) => fn(message, action));
  void telegramWebApp()
    .then((tg) => (tg as { HapticFeedback?: { notificationOccurred: (t: string) => void } } | null)?.HapticFeedback?.notificationOccurred('success'))
    .catch(() => undefined);
}
