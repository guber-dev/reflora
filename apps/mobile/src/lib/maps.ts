// 2GIS links for shop addresses.
import { Linking } from 'react-native';

const CITY = 'bishkek';

/**
 * Accepts what a seller pastes from 2GIS ("Поделиться" → link): go.2gis.com/…, 2gis.kg/bishkek/firm/…,
 * with or without https://. Returns a clean https URL, or null if it isn't a 2GIS link.
 */
export function normalize2gisUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = raw.trim().match(/(?:https?:\/\/)?((?:[a-z0-9-]+\.)*2gis\.[a-z]{2,3}(?:\/\S*)?)/i);
  if (!m) return null;
  const url = `https://${m[1]}`;
  return url.length <= 500 ? url : null;
}

/** Link to the shop in 2GIS: the seller's own link, or a search by the address. */
export function twoGisLink(address: string | null | undefined, mapUrl?: string | null): string | null {
  const own = normalize2gisUrl(mapUrl);
  if (own) return own;
  const a = address?.trim();
  if (!a) return null;
  return `https://2gis.kg/${CITY}/search/${encodeURIComponent(a)}`;
}

export function open2gis(address: string | null | undefined, mapUrl?: string | null) {
  const url = twoGisLink(address, mapUrl);
  if (url) Linking.openURL(url).catch(() => undefined);
}
