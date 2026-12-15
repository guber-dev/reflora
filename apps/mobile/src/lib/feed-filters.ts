// Filters of the swipe feed (design kit 04 · filters opened from the feed): budget, shops and tags.
// Kept on the device between launches; the feed screen listens and reloads when they change.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { type ListingCard, searchListings } from './listings';

export type FeedFilters = { lo: number | null; hi: number | null; sellers: string[]; tags: string[] };

export const NO_FILTERS: FeedFilters = { lo: null, hi: null, sellers: [], tags: [] };
const KEY = 'reflora.feedFilters';

let current: FeedFilters = NO_FILTERS;
const listeners = new Set<() => void>();

AsyncStorage.getItem(KEY)
  .then((v) => {
    if (!v) return;
    const f = JSON.parse(v) as Partial<FeedFilters>;
    current = { ...NO_FILTERS, ...f };
    listeners.forEach((l) => l());
  })
  .catch(() => undefined);

export function setFeedFilters(f: FeedFilters) {
  current = f;
  listeners.forEach((l) => l());
  AsyncStorage.setItem(KEY, JSON.stringify(f)).catch(() => undefined);
}

export function useFeedFilters(): FeedFilters {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => current,
  );
}

export function filtersActive(f: FeedFilters) {
  return f.lo !== null || f.hi !== null || f.sellers.length > 0 || f.tags.length > 0;
}

/** Inside a group any choice fits (union), between groups all must fit (intersection), as in the kit. */
export function matchesFilters(c: ListingCard, f: FeedFilters) {
  return (
    (f.lo === null || c.price_minor >= f.lo) &&
    (f.hi === null || c.price_minor <= f.hi) &&
    (!f.sellers.length || f.sellers.includes(c.seller_id)) &&
    (!f.tags.length || c.tags.some((t) => f.tags.includes(t.id)))
  );
}

let pool: { at: number; cards: Promise<ListingCard[]> } | null = null;

/** All active bouquets (up to 300), cached for a minute: shops and price bounds for the filters, cards for a filtered feed. */
export function activePool(fresh = false): Promise<ListingCard[]> {
  if (!pool || fresh || Date.now() - pool.at > 60_000) {
    const cards = (async () => {
      const all: ListingCard[] = [];
      for (let offset = 0; offset < 300; offset += 100) {
        const page = await searchListings({ sort: 'new', limit: 100, offset });
        all.push(...page);
        if (page.length < 100) break;
      }
      return all;
    })();
    pool = { at: Date.now(), cards };
    cards.catch(() => {
      pool = null;
    });
  }
  return pool.cards;
}
