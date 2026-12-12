import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sidebar from './components/Sidebar';
import ChannelGrid from './components/ChannelGrid';
import Watch from './components/Watch';
import type { Catalog, MissingChannel, Route, SortMode } from './types';
import {
  indexCatalog, indexMissing, loadCatalog, loadMissing, makeMatcher, navigate, parseHash, routeTitle, qualityRank, flag,
} from './lib/catalog';
import type { IndexedChannel } from './lib/catalog';
import {
  loadFavourites, loadPrefs, loadRecent, pushRecent, saveFavourites, savePrefs,
  loadCustomChannels, saveCustomChannels, loadOverrides, saveOverrides,
  type RecentEntry, type CustomChannel, type Overrides,
} from './lib/storage';

const PAGE = 60;

export default function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [missing, setMissing] = useState<MissingChannel[]>([]);
  const [loadError, setLoadError] = useState('');
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  const [query, setQuery] = useState('');
  const [prefs, setPrefs] = useState(loadPrefs);
  const [favourites, setFavourites] = useState<string[]>(loadFavourites);
  const [recent, setRecent] = useState<RecentEntry[]>(loadRecent);
  const [custom, setCustom] = useState<CustomChannel[]>(loadCustomChannels);
  const [overrides, setOverrides] = useState<Overrides>(loadOverrides);
  const [visible, setVisible] = useState(PAGE);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [addTarget, setAddTarget] = useState<MissingChannel | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    loadCatalog().then((c) => { setCatalog(c); loadMissing().then(setMissing).catch(() => {}); })
      .catch((err: Error) => setLoadError(err.message));
  }, []);

  useEffect(() => {
    const onHash = () => { setRoute(parseHash(location.hash)); setVisible(PAGE); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea')) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Escape') { setQuery(''); searchRef.current?.blur(); setShowAdd(false); setAddTarget(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const indexed = useMemo(() => (catalog ? indexCatalog(catalog, custom, overrides) : []), [catalog, custom, overrides]);
  const byId = useMemo(() => new Map(indexed.map((c) => [c.i, c])), [indexed]);
  const favouritesSet = useMemo(() => new Set(favourites), [favourites]);
  const nsfwHidden = prefs.hideNsfw ? indexed.filter((c) => c.x === 0) : indexed;

  const scoped = useMemo(() => {
    switch (route.kind) {
      case 'country': return nsfwHidden.filter((c) => c.c === route.code);
      case 'category': return nsfwHidden.filter((c) => c.g.includes(route.id));
      case 'language': return nsfwHidden.filter((c) => c.a.includes(route.code));
      case 'favourites': return nsfwHidden.filter((c) => favouritesSet.has(c.i));
      case 'recent': return recent.map((r) => byId.get(r.id)).filter((c): c is IndexedChannel => Boolean(c));
      default: return nsfwHidden;
    }
  }, [route, nsfwHidden, favouritesSet, recent, byId]);

  const results = useMemo(() => {
    const match = makeMatcher(query);
    const list = scoped.filter(match);
    const sorted = list.slice().sort((a, b) => {
      if (prefs.sort === 'country') return a.cn.localeCompare(b.cn) || a.n.localeCompare(b.n);
      if (prefs.sort === 'quality') return qualityRank(b.q) - qualityRank(a.q) || a.n.localeCompare(b.n);
      return a.n.localeCompare(b.n);
    });
    return sorted;
  }, [scoped, query, prefs.sort]);

  const missingHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const match = makeMatcher(q);
    const indexedMissing = indexMissing(missing);
    const playableIds = new Set(indexed.map((c) => c.i));
    return indexedMissing.filter((c) => !playableIds.has(c.i) && match(c)).slice(0, 20);
  }, [query, missing, indexed]);

  const toggleFavourite = useCallback((id: string) => {
    setFavourites((prev) => { const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]; saveFavourites(next); return next; });
  }, []);

  const setSort = (sort: SortMode) => { const next = { ...prefs, sort }; setPrefs(next); savePrefs(next); };
  const toggleNsfw = () => { const next = { ...prefs, hideNsfw: !prefs.hideNsfw }; setPrefs(next); savePrefs(next); };

  const addStreamToChannel = (channel: MissingChannel | IndexedChannel, url: string, name?: string) => {
    const clean = url.trim();
    if (!/^https?:\/\//i.test(clean)) return;
    if ('u' in channel && (channel as IndexedChannel).u) {
      // existing playable channel: add as override/alt
      const o = { ...overrides };
      o[channel.i] = [{ u: clean }, ...(o[channel.i] || [])];
      setOverrides(o); saveOverrides(o);
    } else {
      const mc = channel as MissingChannel;
      const entry: CustomChannel = {
        i: mc.i || `custom_${Date.now()}`, n: name?.trim() || mc.n, l: mc.l || '', c: mc.c || '', cn: mc.cn || mc.c || 'International',
        f: mc.f || flag(mc.c || ''), g: mc.g || [], a: [], u: clean, q: '', r: '', ua: '', w: mc.w || '', x: 0, alt: [], custom: 1,
      };
      const next = [entry, ...custom.filter((c) => c.i !== entry.i)];
      setCustom(next); saveCustomChannels(next);
      navigate({ kind: 'watch', id: entry.i });
    }
    setAddTarget(null); setShowAdd(false);
  };

  const addCustomChannel = (name: string, url: string, country: string) => {
    const clean = url.trim();
    if (!name.trim() || !/^https?:\/\//i.test(clean)) return;
    const code = country.trim().toUpperCase().slice(0, 2);
    const entry: CustomChannel = {
      i: `custom_${Date.now()}`, n: name.trim(), l: '', c: code, cn: code, f: flag(code), g: ['custom'], a: [],
      u: clean, q: '', r: '', ua: '', w: '', x: 0, alt: [], custom: 1,
    };
    const next = [entry, ...custom];
    setCustom(next); saveCustomChannels(next);
    setShowAdd(false);
    navigate({ kind: 'watch', id: entry.i });
  };

  const importM3U = async (file: File) => {
    const text = await file.text();
    const lines = text.split(/\r?\n/);
    const added: CustomChannel[] = [];
    let metaName = '';
    let metaLogo = '';
    let metaGroup = '';
    let metaCountry = '';
    for (const raw of lines) {
      const line = raw.trim();
      if (line.startsWith('#EXTINF')) {
        const attrs = Object.fromEntries([...line.matchAll(/([a-z0-9-]+)="([^"]*)"/gi)].map((m) => [m[1].toLowerCase(), m[2]]));
        const comma = line.lastIndexOf(',');
        metaName = (attrs['tvg-name'] || (comma >= 0 ? line.slice(comma + 1) : '')).trim();
        metaLogo = attrs['tvg-logo'] || '';
        metaGroup = attrs['group-title'] || '';
        metaCountry = (attrs['tvg-country'] || '').toUpperCase();
      } else if (line && !line.startsWith('#') && /^https?:\/\//i.test(line) && metaName) {
        const id = `m3u_${metaName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}_${added.length}`;
        added.push({ i: id, n: metaName, l: metaLogo, c: metaCountry, cn: metaCountry || 'Imported', f: flag(metaCountry),
          g: metaGroup ? [metaGroup.toLowerCase().replace(/[^a-z0-9]+/g,'-')] : ['imported'], a: [], u: line, q: '', r: '', ua: '', w: '', x: 0, alt: [], custom: 1 });
        metaName = ''; metaLogo = ''; metaGroup = ''; metaCountry = '';
      }
    }
    if (added.length) {
      const next = [...added, ...custom.filter((c) => !added.some((a) => a.i === c.i))];
      setCustom(next); saveCustomChannels(next);
      alert(`Imported ${added.length} channels.`);
      setShowAdd(false);
    } else {
      alert('No channels found in that file. Make sure it is an M3U playlist with http/https stream URLs.');
    }
  };

  const watching = route.kind === 'watch' ? byId.get(route.id) : undefined;
  useEffect(() => { if (route.kind === 'watch' && watching) setRecent(pushRecent(watching.i)); }, [route, watching]);

  const related = useMemo(() => {
    if (!watching) return [];
    return nsfwHidden.filter((c) => c.c === watching.c && c.i !== watching.i).sort((a, b) => qualityRank(b.q) - qualityRank(a.q)).slice(0, 12);
  }, [watching, nsfwHidden]);

  const surprise = () => { const pool = nsfwHidden; if (!pool.length) return; navigate({ kind: 'watch', id: pool[Math.floor(Math.random() * pool.length)].i }); };
  const { title, subtitle } = routeTitle(route, catalog);
  const showBrowse = route.kind !== 'watch';

  return (
    <div className="app">
      {catalog && (
        <Sidebar catalog={catalog} route={route} favouriteCount={favourites.length} recentCount={recent.length}
          open={sidebarOpen} onClose={() => setSidebarOpen(false)} hideNsfw={prefs.hideNsfw} onToggleNsfw={toggleNsfw} />
      )}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Browse" onClick={() => setSidebarOpen(true)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <a className="topbar-brand" href="#/">Globe<span>TV</span></a>
          <div className="search">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" strokeLinecap="round" /></svg>
            <input ref={searchRef} value={query} onChange={(e) => { setQuery(e.target.value); setVisible(PAGE); }}
              placeholder={catalog ? `Search ${catalog.stats.channels.toLocaleString()} channels` : 'Search channels'} aria-label="Search channels" />
            {query ? <button className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">✕</button> : <kbd>/</kbd>}
          </div>
          <button className="btn btn--ghost" onClick={() => setShowAdd(true)} title="Add a channel or import a playlist">+ Add</button>
          <button className="btn btn--ghost surprise" onClick={surprise} title="Take me somewhere random">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="4" y="4" width="16" height="16" rx="3.5" /><circle cx="9" cy="9" r="1.3" fill="currentColor" /><circle cx="15" cy="15" r="1.3" fill="currentColor" /><circle cx="15" cy="9" r="1.3" fill="currentColor" /><circle cx="9" cy="15" r="1.3" fill="currentColor" /></svg>
            Surprise me
          </button>
        </header>

        {loadError && <div className="notice notice--error"><strong>The channel list could not load.</strong><p>{loadError} — run <code>npm run catalog</code> and reload.</p></div>}
        {!catalog && !loadError && <div className="grid grid--skeleton" aria-hidden="true">{Array.from({ length: 12 }).map((_, i) => <div className="skeleton" key={i} />)}</div>}

        {catalog && showBrowse && (
          <main className="browse">
            <div className="browse-head">
              <div>
                <p className="eyebrow">{subtitle}</p>
                <h1>{title}</h1>
              </div>
              <div className="browse-tools">
                <label className="select"><span>Sort</span>
                  <select value={prefs.sort} onChange={(e) => setSort(e.target.value as SortMode)}>
                    <option value="name">A–Z</option><option value="country">Country</option><option value="quality">Best quality</option>
                  </select>
                </label>
                <span className="count">{results.length.toLocaleString()} channels</span>
              </div>
            </div>

            <div className="chips-row" role="tablist" aria-label="Categories">
              <a href="#" className={`chip chip--lg${route.kind === 'all' ? ' is-active' : ''}`}>All</a>
              {catalog.categories.slice(0, 16).map((c) => (
                <a key={c.id} href={`#/g/${c.id}`} className={`chip chip--lg${route.kind === 'category' && route.id === c.id ? ' is-active' : ''}`}>{c.name}</a>
              ))}
            </div>

            {query && <p className="search-note">{results.length.toLocaleString()} playable result{results.length === 1 ? '' : 's'} for “{query}”</p>}

            <ChannelGrid channels={results} favourites={favouritesSet} onToggleFavourite={toggleFavourite}
              visible={visible} onLoadMore={() => setVisible((v) => v + PAGE)}
              emptyMessage={query ? `No playable channel matches “${query}”.` : route.kind === 'favourites' ? 'No favourites yet. Tap the star on any channel to keep it here.' : route.kind === 'recent' ? 'Channels you watch will show up here.' : 'No channels match these filters.'} />

            {query && missingHits.length > 0 && (
              <section className="missing-block">
                <h2>Found in directory (no public free stream right now)</h2>
                <p className="missing-note">These channels exist in the global directory, but no free public stream source currently publishes them. Paid/DRM channels (some beIN/CNN/Nat Geo feeds) need an official provider.</p>
                <div className="missing-list">
                  {missingHits.map((m) => (
                    <div className="missing-row" key={m.i}>
                      <span className="missing-logo">{m.l ? <img src={m.l} alt="" loading="lazy" referrerPolicy="no-referrer" /> : m.f}</span>
                      <span className="missing-name">{m.n}</span>
                      <span className="missing-country">{m.f} {m.cn}</span>
                      <span className="badge">no public stream</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </main>
        )}

        {catalog && route.kind === 'watch' && watching && (
          <Watch channel={watching} related={related} favourite={favouritesSet.has(watching.i)} onToggleFavourite={toggleFavourite} />
        )}

        {catalog && route.kind === 'watch' && !watching && (
          <div className="empty"><div className="empty-mark">◌</div><p>That channel is no longer in the catalogue.</p><a className="btn" href="#/">Back to live TV</a></div>
        )}
      </div>

      {(showAdd || addTarget) && (
        <AddDialog
          target={addTarget}
          onClose={() => { setShowAdd(false); setAddTarget(null); }}
          onAddCustom={addCustomChannel}
          onAddToChannel={addStreamToChannel}
          onImport={importM3U}
        />
      )}
    </div>
  );
}

function AddDialog({ target, onClose, onAddCustom, onAddToChannel, onImport }: {
  target: MissingChannel | null;
  onClose: () => void;
  onAddCustom: (name: string, url: string, country: string) => void;
  onAddToChannel: (ch: MissingChannel, url: string, name?: string) => void;
  onImport: (file: File) => Promise<void>;
}) {
  const [name, setName] = useState(target?.n ?? '');
  const [url, setUrl] = useState('');
  const [country, setCountry] = useState(target?.c ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-label="Add channel">
        <div className="modal-head">
          <h2>{target ? `Add a stream for ${target.n}` : 'Add a channel'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <p className="modal-note">
          {target
            ? 'This channel is in the directory but has no public stream. Paste a direct stream URL (HLS .m3u8 or MP4) and it will be saved on this device.'
            : 'Paste a direct stream URL, or import an M3U playlist file. Added channels are saved locally on this device.'}
        </p>
        <label className="field"><span>Channel name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nessma" /></label>
        {!target && <label className="field"><span>Country code (optional)</span><input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="e.g. TN" maxLength={2} /></label>}
        <label className="field"><span>Stream URL</span><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://.../stream.m3u8" /></label>
        <div className="modal-actions">
          <button className="btn btn--solid" onClick={() => target ? onAddToChannel(target, url, name) : onAddCustom(name, url, country)} disabled={!url.trim() || (!target && !name.trim())}>
            Save channel
          </button>
          {!target && (
            <label className={`btn${busy ? ' is-busy' : ''}`}>
              {busy ? 'Importing…' : 'Import M3U file'}
              <input type="file" accept=".m3u,.m3u8,text/plain" hidden onChange={async (e) => {
                const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { await onImport(f); } finally { setBusy(false); }
              }} />
            </label>
          )}
        </div>
        <p className="modal-fine">Tip: for missing premium channels (beIN Sports, some CNN/Nat Geo feeds) you need a stream source you have rights to use — public free lists can’t include paid feeds.</p>
      </div>
    </div>
  );
}
