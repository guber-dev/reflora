// Flava's heart has a mood: it gets sad if the buyer hasn't given flowers for a long time.
// The mood drives the header logo, a banner on the feed and (iOS) the home-screen icon.
import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from 'expo-alternate-app-icons';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { useAuth } from './auth';
import { myOrders } from './orders';

export type HeartMood = 'ok' | 'down' | 'sad' | 'verysad';

/** Days without a gift: a little sad from 7, sadder from 14, very sad from 30. Resets with a new order. */
export const DOWN_AFTER_DAYS = 7;
export const SAD_AFTER_DAYS = 14;
export const VERY_SAD_AFTER_DAYS = 30;

const ICON: Record<HeartMood, string | null> = { ok: null, down: 'IconDown', sad: 'IconSad', verysad: 'IconVerySad' };
const GIFT_STATUSES = ['awaiting_confirmation', 'paid', 'accepted', 'in_delivery', 'ready_for_pickup', 'completed'];

export function moodForDays(days: number | null): HeartMood {
  if (days === null) return 'ok'; // never ordered: nothing to be sad about yet
  if (days >= VERY_SAD_AFTER_DAYS) return 'verysad';
  if (days >= SAD_AFTER_DAYS) return 'sad';
  if (days >= DOWN_AFTER_DAYS) return 'down';
  return 'ok';
}

type HeartState = { mood: HeartMood; daysSinceGift: number | null; refresh: () => void };
const Ctx = createContext<HeartState>({ mood: 'ok', daysSinceGift: null, refresh: () => {} });

export function HeartProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [days, setDays] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!userId) {
      setDays(null);
      return;
    }
    let live = true;
    myOrders()
      .then((orders) => {
        if (!live) return;
        const last = orders.filter((o) => GIFT_STATUSES.includes(o.status)).map((o) => Date.parse(o.created_at))[0];
        setDays(last ? Math.floor((Date.now() - last) / 86_400_000) : null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId, tick]);

  // Re-check when the app comes back to the foreground (a day may have passed).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setTick((t) => t + 1));
    return () => sub.remove();
  }, []);

  const mood = moodForDays(days);

  // iOS only: swap the home-screen icon (iOS shows its own system notice when it changes).
  useEffect(() => {
    if (Platform.OS !== 'ios' || !supportsAlternateIcons || !userId) return;
    const want = ICON[mood];
    if ((getAppIconName() ?? null) === want) return;
    setAlternateAppIcon(want).catch(() => {});
  }, [mood, userId]);

  const value = useMemo(() => ({ mood, daysSinceGift: days, refresh: () => setTick((t) => t + 1) }), [mood, days]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHeart() {
  return useContext(Ctx);
}
