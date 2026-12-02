// Buyer / seller interface. Everyone starts as a buyer; a seller can switch to the seller
// interface (dashboard, products, sales) from the profile. The last mode is remembered.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useAuth } from './auth';
import { type MySeller, mySeller } from './selling';

export type AppMode = 'buyer' | 'seller';

type Ctx = {
  /** Current interface. Always 'buyer' for people who are not sellers. */
  mode: AppMode;
  /** The mode stored from the last session (null until loaded). */
  savedMode: AppMode | null;
  setMode: (m: AppMode) => void;
  /** undefined while loading, null when the person is not a seller. */
  seller: MySeller | null | undefined;
  refreshSeller: () => Promise<MySeller | null>;
};

const KEY = 'flava.appMode';
const SellerModeContext = createContext<Ctx | null>(null);

export function SellerModeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [rawMode, setRawMode] = useState<AppMode>('buyer');
  const [savedMode, setSavedMode] = useState<AppMode | null>(null);
  const [seller, setSeller] = useState<MySeller | null | undefined>(undefined);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => setSavedMode(v === 'seller' ? 'seller' : 'buyer'))
      .catch(() => setSavedMode('buyer'));
  }, []);

  const refreshSeller = useCallback(async () => {
    if (!session) {
      setSeller(null);
      return null;
    }
    const s = await mySeller().catch(() => null);
    setSeller(s);
    return s;
  }, [session]);

  useEffect(() => {
    setSeller(undefined);
    refreshSeller();
  }, [refreshSeller]);

  const setMode = useCallback((m: AppMode) => {
    setRawMode(m);
    AsyncStorage.setItem(KEY, m).catch(() => undefined);
  }, []);

  const value = useMemo<Ctx>(
    () => ({ mode: seller ? rawMode : 'buyer', savedMode, setMode, seller, refreshSeller }),
    [rawMode, savedMode, setMode, seller, refreshSeller],
  );
  return <SellerModeContext.Provider value={value}>{children}</SellerModeContext.Provider>;
}

export function useSellerMode() {
  const ctx = useContext(SellerModeContext);
  if (!ctx) throw new Error('useSellerMode outside SellerModeProvider');
  return ctx;
}

/** Seller tabs switch the interface to seller mode when opened (e.g. from a link to /sell). */
export function useSellerTab() {
  const ctx = useSellerMode();
  const { seller, mode, setMode } = ctx;
  useFocusEffect(
    useCallback(() => {
      if (seller && mode !== 'seller') setMode('seller');
    }, [seller, mode, setMode]),
  );
  return ctx;
}
