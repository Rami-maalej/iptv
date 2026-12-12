export interface Stream {
  u: string;
  q: string;
  r: string;
  ua: string;
}

export interface Channel {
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
  alt: Stream[];
}

export interface MissingChannel {
  i: string;
  n: string;
  l: string;
  c: string;
  cn: string;
  f: string;
  g: string[];
  w: string;
}

export interface Country {
  code: string;
  name: string;
  flag: string;
  count: number;
}

export interface Category {
  id: string;
  name: string;
  count: number;
}

export interface Language {
  code: string;
  name: string;
  count: number;
}

export interface Catalog {
  generatedAt: string;
  source: string;
  stats: { channels: number; missing?: number };
  countries: Country[];
  categories: Category[];
  languages: Language[];
  channels: Channel[];
}

export type Route =
  | { kind: 'all' }
  | { kind: 'country'; code: string }
  | { kind: 'category'; id: string }
  | { kind: 'language'; code: string }
  | { kind: 'favourites' }
  | { kind: 'recent' }
  | { kind: 'watch'; id: string };

export type SortMode = 'name' | 'country' | 'quality' | 'random';
