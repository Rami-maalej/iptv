import { useEffect, useRef } from 'react';
import ChannelCard from './ChannelCard';
import type { IndexedChannel } from '../lib/catalog';

interface Props {
  channels: IndexedChannel[];
  favourites: Set<string>;
  onToggleFavourite: (id: string) => void;
  visible: number;
  onLoadMore: () => void;
  emptyMessage: string;
}

export default function ChannelGrid({
  channels,
  favourites,
  onToggleFavourite,
  visible,
  onLoadMore,
  emptyMessage,
}: Props) {
  const sentinel = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore();
      },
      { rootMargin: '900px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [onLoadMore, channels.length]);

  if (!channels.length) {
    return (
      <div className="empty">
        <div className="empty-mark">◌</div>
        <p>{emptyMessage}</p>
      </div>
    );
  }

  return (
    <>
      <div className="grid">
        {channels.slice(0, visible).map((ch) => (
          <ChannelCard
            key={ch.i}
            channel={ch}
            favourite={favourites.has(ch.i)}
            onToggleFavourite={onToggleFavourite}
          />
        ))}
      </div>
      {visible < channels.length && (
        <div className="sentinel" ref={sentinel}>
          <span className="spinner" />
        </div>
      )}
    </>
  );
}
