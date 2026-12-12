import { memo, useState } from 'react';
import type { IndexedChannel } from '../lib/catalog';

interface Props {
  channel: IndexedChannel;
  favourite: boolean;
  onToggleFavourite: (id: string) => void;
}

const hueFor = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
};

const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

function ChannelCard({ channel, favourite, onToggleFavourite }: Props) {
  const [broken, setBroken] = useState(false);
  const hue = hueFor(channel.i);

  return (
    <a className="card" href={`#/watch/${encodeURIComponent(channel.i)}`} title={channel.n}>
      <div className="card-thumb">
        {channel.l && !broken ? (
          <img
            src={channel.l}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
          />
        ) : (
          <span
            className="card-initials"
            style={{ background: `linear-gradient(145deg, hsl(${hue} 42% 22%), hsl(${(hue + 40) % 360} 38% 14%))` }}
          >
            {initials(channel.n)}
          </span>
        )}
        <span className="card-play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M8 5.5v13l11-6.5-11-6.5Z" />
          </svg>
        </span>
        {channel.q && <span className="card-quality">{channel.q.replace('p', '')}</span>}
      </div>
      <div className="card-body">
        <span className="card-name">{channel.n}</span>
        <span className="card-meta">
          <span className="card-flag">{channel.f}</span>
          <span className="card-country">{channel.cn}</span>
        </span>
      </div>
      <button
        type="button"
        className={`card-fav${favourite ? ' is-on' : ''}`}
        aria-label={favourite ? `Remove ${channel.n} from favourites` : `Add ${channel.n} to favourites`}
        aria-pressed={favourite}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleFavourite(channel.i);
        }}
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill={favourite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8">
          <path d="m12 3.6 2.5 5.3 5.8.8-4.2 4.1 1 5.8-5.1-2.8-5.1 2.8 1-5.8L3.7 9.7l5.8-.8L12 3.6Z" strokeLinejoin="round" />
        </svg>
      </button>
    </a>
  );
}

export default memo(ChannelCard);
