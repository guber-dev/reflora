// Lets a tab screen hide the floating bottom menu for a while (an opened bouquet, catalog filters).
// Each screen hides under its own key, so one screen cannot show the menu that another one hid.
import { useSyncExternalStore } from 'react';

const hiddenBy = new Set<string>();
const listeners = new Set<() => void>();

export function setTabBarHidden(key: string, hidden: boolean) {
  const had = hiddenBy.has(key);
  if (hidden === had) return;
  if (hidden) hiddenBy.add(key);
  else hiddenBy.delete(key);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTabBarHidden() {
  return useSyncExternalStore(
    subscribe,
    () => hiddenBy.size > 0,
    () => false,
  );
}
