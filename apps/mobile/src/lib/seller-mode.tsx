// The signed-in person's shop (seller record). Buyers use the Flava app; shops work in the
// separate cabinet at /partner (partner.flava.world). There is no buyer/seller mode switch.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useAuth } from './auth';
import { type MySeller, mySeller } from './selling';

type Ctx = {
  /** undefined while loading, null when the person has no shop. */
  seller: MySeller | null | undefined;
  refreshSeller: () => Promise<MySeller | null>;
};

const SellerContext = createContext<Ctx | null>(null);

export function SellerModeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [seller, setSeller] = useState<MySeller | null | undefined>(undefined);

  // Token refreshes (e.g. returning to the browser tab) create a new session object for the same user:
  // key on the user id so the cabinet doesn't flash a spinner and unmount forms with typed text.
  const userId = session?.user.id ?? null;
  const refreshSeller = useCallback(async () => {
    if (!userId) {
      setSeller(null);
      return null;
    }
    const s = await mySeller().catch(() => null);
    setSeller(s);
    return s;
  }, [userId]);

  useEffect(() => {
    setSeller(undefined);
    refreshSeller();
  }, [refreshSeller]);

  const value = useMemo<Ctx>(() => ({ seller, refreshSeller }), [seller, refreshSeller]);
  return <SellerContext.Provider value={value}>{children}</SellerContext.Provider>;
}

export function useSellerMode() {
  const ctx = useContext(SellerContext);
  if (!ctx) throw new Error('useSellerMode outside SellerModeProvider');
  return ctx;
}
