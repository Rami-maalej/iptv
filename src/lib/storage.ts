const FAV_KEY = 'globetv:favourites';
const RECENT_KEY = 'globetv:recent';
const PREF_KEY = 'globetv:prefs';
const CUSTOM_KEY = 'globetv:custom';
const OVERRIDES_KEY = 'globetv:overrides'; // channelId -> added stream urls

export interface RecentEntry {
  id: string;
  at: number;
}

export interface Prefs {
  hideNsfw: boolean;
  sort: 'name' | 'country' | 'quality' | 'random';
}

export interface CustomChannel {
  i: string;
  n: string;
  l: string;
  c: string;
  cn: string;
  f: string;
  g: string[];
  a: string[];
  u: string;
  q: string;
  r: string;
  ua: string;
  w: string;
  x: number;
  alt: { u: string; q: string; r: string; ua: string }[];
  custom: 1;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode — won't persist */
  }
}

export const loadFavourites = (): string[] => read<string[]>(FAV_KEY, []);
export const saveFavourites = (ids: string[]) => write(FAV_KEY, ids);

export const loadRecent = (): RecentEntry[] => read<RecentEntry[]>(RECENT_KEY, []);
export const pushRecent = (id: string): RecentEntry[] => {
  const next = [{ id, at: Date.now() }, ...loadRecent().filter((r) => r.id !== id)].slice(0, 60);
  write(RECENT_KEY, next);
  return next;
};

export const loadPrefs = (): Prefs => read<Prefs>(PREF_KEY, { hideNsfw: true, sort: 'name' });
export const savePrefs = (prefs: Prefs) => write(PREF_KEY, prefs);

export const loadCustomChannels = (): CustomChannel[] => read<CustomChannel[]>(CUSTOM_KEY, []);
export const saveCustomChannels = (list: CustomChannel[]) => write(CUSTOM_KEY, list);

export type Overrides = Record<string, { u: string; q?: string; r?: string; ua?: string }[]>;
export const loadOverrides = (): Overrides => read<Overrides>(OVERRIDES_KEY, {});
export const saveOverrides = (o: Overrides) => write(OVERRIDES_KEY, o);
