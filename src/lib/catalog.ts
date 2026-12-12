import type { Catalog, Channel, MissingChannel, Route, SortMode } from '../types';
import type { CustomChannel, Overrides } from './storage';

const QUALITY_RANK: Record<string, number> = {
  '2160p': 8, '1440p': 7, '1080p': 6, '720p': 5, '576p': 4, '540p': 3, '480p': 2, '360p': 1, '240p': 0,
};
export const qualityRank = (q: string) => QUALITY_RANK[q] ?? -1;

export interface IndexedChannel extends Channel {
  _hay: string;
  _q: number;
  custom?: 1;
}

export function indexCatalog(catalog: Catalog, custom: CustomChannel[], overrides: Overrides): IndexedChannel[] {
  const merged = new Map<string, Channel>();

  for (const ch of catalog.channels) {
    const ov = overrides[ch.i];
    if (ov && ov.length) {
      const alt = [{ u: ch.u, q: ch.q, r: ch.r, ua: ch.ua }, ...ch.alt];
      const first = ov[0];
      merged.set(ch.i, { ...ch, u: first.u, q: first.q ?? ch.q, r: first.r ?? '', ua: first.ua ?? '', alt: [...ov.slice(1).map(s=>({u:s.u,q:s.q??'',r:s.r??'',ua:s.ua??''})), ...alt] });
    } else {
      merged.set(ch.i, ch);
    }
  }
  for (const ch of custom) merged.set(ch.i, ch as Channel);

  return [...merged.values()].map((ch) => ({
    ...ch,
    _q: qualityRank(ch.q),
    _hay: [ch.n, ch.cn, ch.c, ch.q, ...ch.g, ...ch.a].join(' ').toLowerCase(),
    custom: (ch as CustomChannel).custom,
  }));
}

export function indexMissing(list: MissingChannel[]): (MissingChannel & { _hay: string })[] {
  return list.map((ch) => ({ ...ch, _hay: [ch.n, ch.cn, ch.c, ...ch.g].join(' ').toLowerCase() }));
}

export function makeMatcher(query: string) {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return () => true;
  return (ch: { _hay: string }) => tokens.every((t) => ch._hay.includes(t));
}

export function sortChannels(list: IndexedChannel[], mode: SortMode): IndexedChannel[] {
  const copy = list.slice();
  switch (mode) {
    case 'country':
      return copy.sort((a, b) => a.cn.localeCompare(b.cn) || a.n.localeCompare(b.n));
    case 'quality':
      return copy.sort((a, b) => b._q - a._q || a.n.localeCompare(b.n));
    case 'random':
      for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
      return copy;
    default:
      return copy.sort((a, b) => a.n.localeCompare(b.n));
  }
}

export function routeTitle(route: Route, catalog: Catalog | null): { title: string; subtitle: string } {
  switch (route.kind) {
    case 'country': { const c = catalog?.countries.find((x) => x.code === route.code); return { title: c ? `${c.flag}  ${c.name}` : 'Country', subtitle: 'Live channels' }; }
    case 'category': { const c = catalog?.categories.find((x) => x.id === route.id); return { title: c?.name ?? route.id, subtitle: 'Live channels' }; }
    case 'language': { const l = catalog?.languages.find((x) => x.code === route.code); return { title: l?.name ?? 'Language', subtitle: 'Live channels' }; }
    case 'favourites': return { title: 'Favourites', subtitle: 'Saved on this device' };
    case 'recent': return { title: 'Recently watched', subtitle: 'Pick up where you left off' };
    default: return { title: 'Live television', subtitle: 'Every country, one place' };
  }
}

export function routeHash(route: Route): string {
  switch (route.kind) {
    case 'country': return `#/c/${route.code}`;
    case 'category': return `#/g/${route.id}`;
    case 'language': return `#/l/${route.code}`;
    case 'favourites': return '#/favourites';
    case 'recent': return '#/recent';
    case 'watch': return `#/watch/${encodeURIComponent(route.id)}`;
    default: return '#/';
  }
}

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const [head, value] = path.split('/');
  switch (head) {
    case 'c': return value ? { kind: 'country', code: decodeURIComponent(value) } : { kind: 'all' };
    case 'g': return value ? { kind: 'category', id: decodeURIComponent(value) } : { kind: 'all' };
    case 'l': return value ? { kind: 'language', code: decodeURIComponent(value) } : { kind: 'all' };
    case 'favourites': return { kind: 'favourites' };
    case 'recent': return { kind: 'recent' };
    case 'watch': return value ? { kind: 'watch', id: decodeURIComponent(value) } : { kind: 'all' };
    default: return { kind: 'all' };
  }
}

export function navigate(route: Route) {
  const hash = routeHash(route);
  if (location.hash === hash) return;
  location.hash = hash;
}

export async function loadCatalog(): Promise<Catalog> {
  const res = await fetch(`${import.meta.env.BASE_URL}catalog.json`);
  if (!res.ok) throw new Error(`Could not load channel catalogue (HTTP ${res.status})`);
  return res.json();
}

export async function loadMissing(): Promise<MissingChannel[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}missing.json`);
  if (!res.ok) return [];
  return res.json();
}

export function flag(code: string) {
  return code && /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : '🌐';
}
