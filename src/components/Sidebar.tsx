import { useMemo, useState } from 'react';
import type { Catalog, Route } from '../types';

interface Props {
  catalog: Catalog;
  route: Route;
  favouriteCount: number;
  recentCount: number;
  open: boolean;
  onClose: () => void;
  hideNsfw: boolean;
  onToggleNsfw: () => void;
}

export default function Sidebar({
  catalog,
  route,
  favouriteCount,
  recentCount,
  open,
  onClose,
  hideNsfw,
  onToggleNsfw,
}: Props) {
  const [countryQuery, setCountryQuery] = useState('');

  const countries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return catalog.countries;
    return catalog.countries.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q);
  }, [catalog.countries, countryQuery]);

  return (
    <>
      <div className={`scrim${open ? ' is-open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`sidebar${open ? ' is-open' : ''}`} aria-label="Browse">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="26" height="26" fill="none">
              <circle cx="16" cy="16" r="12" stroke="currentColor" strokeWidth="1.6" opacity=".45" />
              <ellipse cx="16" cy="16" rx="5.4" ry="12" stroke="currentColor" strokeWidth="1.6" opacity=".45" />
              <path d="M4 16h24" stroke="currentColor" strokeWidth="1.6" opacity=".45" />
              <circle cx="16" cy="16" r="3.2" fill="currentColor" />
            </svg>
          </span>
          <span className="brand-text">
            Globe<span>TV</span>
          </span>
          <span className="brand-live">
            <span className="dot" /> live
          </span>
        </div>

        <div className="side-scroll">
          <nav className="side-nav">
            <a href="#/" className={`side-item side-item--lead${route.kind === 'all' ? ' is-active' : ''}`} onClick={onClose}>
              <Icon name="broadcast" />
              <span>Live TV</span>
              <em>{catalog.stats.channels.toLocaleString()}</em>
            </a>
            <a
              href="#/favourites"
              className={`side-item side-item--lead${route.kind === 'favourites' ? ' is-active' : ''}`}
              onClick={onClose}
            >
              <Icon name="star" />
              <span>Favourites</span>
              <em>{favouriteCount}</em>
            </a>
            <a href="#/recent" className={`side-item side-item--lead${route.kind === 'recent' ? ' is-active' : ''}`} onClick={onClose}>
              <Icon name="clock" />
              <span>Recently watched</span>
              <em>{recentCount}</em>
            </a>
          </nav>

          <div className="side-section">
            <div className="side-label">
              <span>Countries</span>
              <span className="side-label-count">{catalog.countries.length}</span>
            </div>
            <input
              className="side-filter"
              value={countryQuery}
              onChange={(e) => setCountryQuery(e.target.value)}
              placeholder="Find a country"
              aria-label="Find a country"
            />
            <div className="side-list">
              {countries.map((c) => (
                <a
                  key={c.code}
                  href={`#/c/${c.code}`}
                  className={`side-item side-item--sm${route.kind === 'country' && route.code === c.code ? ' is-active' : ''}`}
                  onClick={onClose}
                >
                  <span className="side-flag">{c.flag}</span>
                  <span className="side-name">{c.name}</span>
                  <em>{c.count}</em>
                </a>
              ))}
              {!countries.length && <p className="side-none">No country matches “{countryQuery}”.</p>}
            </div>
          </div>

          <div className="side-section">
            <div className="side-label">
              <span>Categories</span>
            </div>
            <div className="side-chips">
              {catalog.categories.map((c) => (
                <a
                  key={c.id}
                  href={`#/g/${c.id}`}
                  className={`chip${route.kind === 'category' && route.id === c.id ? ' is-active' : ''}`}
                  onClick={onClose}
                >
                  {c.name}
                </a>
              ))}
            </div>
          </div>

          <div className="side-section">
            <div className="side-label">
              <span>Languages</span>
            </div>
            <div className="side-chips">
              {catalog.languages.slice(0, 18).map((l) => (
                <a
                  key={l.code}
                  href={`#/l/${l.code}`}
                  className={`chip${route.kind === 'language' && route.code === l.code ? ' is-active' : ''}`}
                  onClick={onClose}
                >
                  {l.name}
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="side-foot">
          <label className="switch">
            <input type="checkbox" checked={hideNsfw} onChange={onToggleNsfw} />
            <span className="switch-track" aria-hidden="true" />
            <span>Hide adult channels</span>
          </label>
          <p className="side-credit">
            Streams from{' '}
            <a href="https://github.com/iptv-org/iptv" target="_blank" rel="noreferrer">
              iptv-org
            </a>
            . Updated {new Date(catalog.generatedAt).toLocaleDateString()}.
          </p>
        </div>
      </aside>
    </>
  );
}

function Icon({ name }: { name: 'broadcast' | 'star' | 'clock' }) {
  const paths = {
    broadcast: (
      <>
        <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
        <path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 16.2a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14M19 19a10 10 0 0 0 0-14" />
      </>
    ),
    star: <path d="m12 3.6 2.5 5.3 5.8.8-4.2 4.1 1 5.8-5.1-2.8-5.1 2.8 1-5.8L3.7 9.7l5.8-.8L12 3.6Z" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      {paths[name]}
    </svg>
  );
}
