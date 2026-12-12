#!/usr/bin/env node
/**
 * Builds the offline channel catalogue for GlobeTV.
 *
 * Merges multiple public sources:
 *   - iptv-org API (channels, streams, logos, countries, categories, languages)
 *   - iptv-org index.m3u
 *   - Free-TV/IPTV playlist (legal, community-maintained)
 *
 * Output: public/catalog.json  (compact, gzips well for the browser)
 * Run:    npm run catalog
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://iptv-org.github.io/api';
const OUT = resolve(ROOT, 'public/catalog.json');

const M3U_SOURCES = [
  'https://iptv-org.github.io/iptv/index.m3u',
  'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
];

const QUALITY_ORDER = { '2160p': 5, '1440p': 4, '1080p': 3, '720p': 2, '576p': 1, '540p': 0, '480p': -1, '360p': -2, '240p': -3 };
const qScore = (q) => QUALITY_ORDER[q] ?? -4;

const flag = (code) =>
  code && /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : '🌐';

async function fetchJson(name) {
  const res = await fetch(`${API}/${name}.json`, { headers: { 'user-agent': 'GlobeTV-catalog/1.0' } });
  if (!res.ok) throw new Error(`${name}.json -> HTTP ${res.status}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'GlobeTV-catalog/1.0' } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}

function parseAttrs(line) {
  const attrs = {};
  const re = /([a-z0-9-]+)="([^"]*)"/gi;
  let m;
  while ((m = re.exec(line))) attrs[m[1].toLowerCase()] = m[2];
  return attrs;
}

function parseM3U(text, sourceName) {
  const out = [];
  const lines = text.split(/\r?\n/);
  let meta = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const attrs = parseAttrs(line);
      const comma = line.lastIndexOf(',');
      const name = (comma >= 0 ? line.slice(comma + 1) : attrs['tvg-name'] || '').trim();
      meta = { attrs, name };
      continue;
    }
    if (line.startsWith('#')) continue;
    if (!meta) continue;
    const url = line;
    // Skip web pages masquerading as streams (YouTube/Twitch links in Free-TV)
    if (!/^https?:\/\//i.test(url)) { meta = null; continue; }
    if (/youtube\.com|youtu\.be|twitch\.tv|facebook\.com|dailymotion\.com/i.test(url) && !/\.m3u8|\.mpd|\.mp4/i.test(url)) {
      meta = null;
      continue;
    }
    const a = meta.attrs;
    out.push({
      id: a['tvg-id'] || a['channel-id'] || '',
      name: a['tvg-name'] || meta.name,
      logo: a['tvg-logo'] || '',
      country: (a['tvg-country'] || '').toUpperCase(),
      group: a['group-title'] || '',
      url,
      source: sourceName,
    });
    meta = null;
  }
  return out;
}

function normName(s) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function isBlockedUrl(url) {
  // Keep only real media endpoints; reject obvious web pages.
  return !/^https?:\/\//i.test(url);
}

async function main() {
  console.log('Fetching iptv-org data…');
  const [channels, streams, logos, countries, categories, languages] = await Promise.all(
    ['channels', 'streams', 'logos', 'countries', 'categories', 'languages'].map(fetchJson),
  );
  console.log(`  ${channels.length} channels · ${streams.length} streams · ${logos.length} logos`);

  console.log('Fetching extra M3U sources…');
  const m3uLists = await Promise.all(
    M3U_SOURCES.map(async (url) => {
      try {
        const text = await fetchText(url);
        const rows = parseM3U(text, url);
        console.log(`  ${rows.length} entries from ${url.split('/').slice(-2).join('/')}`);
        return rows;
      } catch (err) {
        console.warn(`  WARN: ${url} -> ${err.message}`);
        return [];
      }
    }),
  );

  const channelById = new Map(channels.map((c) => [c.id, c]));
  const channelByNameCountry = new Map();
  for (const c of channels) {
    const k = normName(c.name) + '|' + (c.country || '');
    if (!channelByNameCountry.has(k)) channelByNameCountry.set(k, c);
  }

  const logoByChannel = new Map();
  for (const l of logos) {
    if (!l.in_use || !l.channel) continue;
    const area = (l.width || 0) * (l.height || 0);
    const cur = logoByChannel.get(l.channel);
    if (!cur || area > cur.area) logoByChannel.set(l.channel, { url: l.url, area });
  }

  // id -> array of stream candidates
  const streamsByChannel = new Map();
  const addStream = (channelId, stream, priority) => {
    if (!channelId || !stream?.url || isBlockedUrl(stream.url)) return;
    const list = streamsByChannel.get(channelId) ?? [];
    if (list.some((x) => x.url === stream.url)) return;
    list.push({ ...stream, priority });
    streamsByChannel.set(channelId, list);
  };

  // 1) iptv-org structured streams (best metadata)
  for (const s of streams) {
    if (!s.channel || !channelById.has(s.channel)) continue;
    addStream(s.channel, { url: s.url, q: s.quality ?? '', r: s.referrer ?? '', ua: s.user_agent ?? '' }, 3);
  }

  // 2) M3U sources (fill gaps, add new matches)
  for (const list of m3uLists) {
    for (const row of list) {
      let id = row.id && channelById.has(row.id) ? row.id : '';
      if (!id) {
        const k = normName(row.name) + '|' + (row.country || '');
        const byName = channelByNameCountry.get(k);
        if (byName) id = byName.id;
      }
      if (!id) {
        // keep as a synthetic channel when it has a name and a real stream
        id = row.id || `x_${normName(row.name).replace(/ /g, '_')}_${(row.country || 'int').toLowerCase()}`;
        if (!channelById.has(id)) {
          channelById.set(id, {
            id,
            name: row.name || row.id || 'Unknown',
            alt_names: [],
            network: null,
            owners: [],
            country: row.country || '',
            categories: row.group ? [row.group.toLowerCase().replace(/[^a-z0-9]+/g, '-')] : [],
            is_nsfw: /xxx|adult|porn/i.test(row.group || '') || /xxx|adult|porn/i.test(row.name || ''),
            launched: null,
            closed: null,
            replaced_by: null,
            website: '',
            _synthetic: true,
            _logo: row.logo || '',
          });
        }
      }
      if (row.logo && !logoByChannel.has(id)) logoByChannel.set(id, { url: row.logo, area: 1 });
      addStream(id, { url: row.url, q: '', r: '', ua: '' }, row.source.includes('Free-TV') ? 2 : 1);
    }
  }

  const countryMeta = new Map(countries.map((c) => [c.code, c]));
  const categoryMeta = new Map(categories.map((c) => [c.id, c.name]));
  const languageMeta = new Map(languages.map((l) => [l.code, l.name]));

  // Make sure synthetic categories exist in meta
  for (const ch of channelById.values()) {
    for (const g of ch.categories || []) {
      if (!categoryMeta.has(g)) categoryMeta.set(g, g.replace(/-/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()));
    }
  }

  const out = [];
  for (const [channelId, list] of streamsByChannel) {
    const ch = channelById.get(channelId);
    if (!ch || ch.closed || ch.replaced_by) continue;
    list.sort((a, b) => qScore(b.q) - qScore(a.q) || b.priority - a.priority);

    const [best, ...rest] = list;
    const country = countryMeta.get(ch.country);
    out.push({
      i: channelId,
      n: ch.name,
      l: logoByChannel.get(channelId)?.url ?? ch._logo ?? '',
      c: ch.country ?? '',
      cn: country?.name ?? ch.country ?? 'International',
      f: flag(ch.country),
      g: (ch.categories ?? []).filter(Boolean),
      a: (ch.languages ?? []).filter((l) => languageMeta.has(l)),
      u: best.url,
      q: best.q ?? '',
      r: best.r ?? '',
      ua: best.ua ?? '',
      w: ch.website ?? '',
      x: ch.is_nsfw ? 1 : 0,
      alt: rest.slice(0, 6).map((s) => ({ u: s.url, q: s.q ?? '', r: s.r ?? '', ua: s.ua ?? '' })),
    });
  }

  // Keep a small index of known-but-no-public-stream channels for "request/add" UX
  const missing = [];
  for (const ch of channels) {
    if (ch.closed || ch.replaced_by) continue;
    if (streamsByChannel.has(ch.id)) continue;
    // only keep notable ones to limit size (have logo or website or common country)
    if (logoByChannel.has(ch.id) || ch.website) {
      missing.push({
        i: ch.id,
        n: ch.name,
        l: logoByChannel.get(ch.id)?.url ?? '',
        c: ch.country ?? '',
        cn: countryMeta.get(ch.country)?.name ?? ch.country ?? 'International',
        f: flag(ch.country),
        g: (ch.categories ?? []).filter(Boolean),
        w: ch.website ?? '',
      });
    }
  }
  missing.sort((a, b) => a.n.localeCompare(b.n));

  out.sort((a, b) => a.n.localeCompare(b.n));

  const usedCountries = new Set(out.map((c) => c.c).filter(Boolean));
  const usedCategories = new Set(out.flatMap((c) => c.g));
  const usedLanguages = new Set(out.flatMap((c) => c.a));

  const catalog = {
    generatedAt: new Date().toISOString(),
    source: 'iptv-org + Free-TV/IPTV',
    stats: { channels: out.length, missing: missing.length },
    countries: [...usedCountries]
      .map((code) => ({ code, name: countryMeta.get(code)?.name ?? code, flag: flag(code), count: out.filter((c) => c.c === code).length }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count),
    categories: [...usedCategories]
      .map((id) => ({ id, name: categoryMeta.get(id) ?? id, count: out.filter((c) => c.g.includes(id)).length }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count),
    languages: [...usedLanguages]
      .map((code) => ({ code, name: languageMeta.get(code) ?? code, count: out.filter((c) => c.a.includes(code)).length }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count),
    channels: out,
    missing,
  };

  await mkdir(dirname(OUT), { recursive: true });
  const missingOut = resolve(ROOT, 'public/missing.json');
  const { missing: missingList, ...playable } = catalog;
  await writeFile(OUT, JSON.stringify(playable));
  await writeFile(missingOut, JSON.stringify(missingList));
  const bytes = Buffer.byteLength(JSON.stringify(playable));
  console.log(`Wrote ${OUT}`);
  console.log(`  ${out.length} playable · ${missing.length} known-no-stream · ${catalog.countries.length} countries · ${(bytes / 1024 / 1024).toFixed(1)} MB (+ missing.json)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
