import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { Easing, type SharedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the floating tab bar island (without the gap under it). */
export const TAB_BAR_HEIGHT = 70;

type TabBarState = {
  /** 0 shown, 1 hidden (slid below the screen). */
  hidden: SharedValue<number>;
  isHidden: boolean;
  setHidden: (hidden: boolean) => void;
};

const Ctx = createContext<TabBarState | null>(null);

/**
 * The buyer tab bar floats over the screens. A screen hides it while a bouquet or the filters
 * are open (the bar slides down) and shows it again when they close (slides back up).
 */
export function TabBarProvider({ children }: { children: ReactNode }) {
  const hidden = useSharedValue(0);
  const [isHidden, setIsHidden] = useState(false);
  const setHidden = useCallback(
    (h: boolean) => {
      setIsHidden(h);
      hidden.value = withTiming(h ? 1 : 0, { duration: h ? 260 : 300, easing: Easing.out(Easing.cubic) });
    },
    [hidden],
  );
  const value = useMemo(() => ({ hidden, isHidden, setHidden }), [hidden, isHidden, setHidden]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Outside the tabs (pages pushed on the stack) there is no bar: hide/show do nothing. */
export function useTabBar() {
  const ctx = useContext(Ctx);
  return ctx ?? { hidden: null, isHidden: false, setHidden: () => undefined };
}

/** Gap between the bar and the bottom edge: above the home indicator, or 12 px. */
export function useTabBarLift() {
  const insets = useSafeAreaInsets();
  return insets.bottom > 0 ? insets.bottom - 6 : 12;
}

/** Space a tab screen leaves at the bottom so its last row is not under the floating bar. */
export function useTabBarSpace() {
  const lift = useTabBarLift();
  return TAB_BAR_HEIGHT + 6 + lift;
}
