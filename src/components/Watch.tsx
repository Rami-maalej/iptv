import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IndexedChannel } from '../lib/catalog';
import { attachStream, streamUrl, type PlayStatus } from '../lib/playback';

interface Props {
  channel: IndexedChannel;
  related: IndexedChannel[];
  favourite: boolean;
  onToggleFavourite: (id: string) => void;
  onError?: never;
}

export default function Watch({ channel, related, favourite, onToggleFavourite }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);

  const [status, setStatus] = useState<PlayStatus>('idle');
  const [message, setMessage] = useState('');
  const [streamIndex, setStreamIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [autoTried, setAutoTried] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [toast, setToast] = useState('');

  const streams = useMemo(
    () => [{ u: channel.u, q: channel.q }, ...channel.alt.map((a) => ({ u: a.u, q: a.q }))],
    [channel],
  );
  const url = streamUrl(channel, streamIndex);

  useEffect(() => {
    setStreamIndex(0);
    setAttempt(0);
    setAutoTried(0);
  }, [channel.i]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setStatus('loading');
    setMessage('');
    const detach = attachStream(video, url, {
      onStatus: (s, msg) => {
        setStatus(s);
        if (msg) setMessage(msg);
      },
    });
    return detach;
  }, [url, attempt]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => setMessage('Playback was blocked. Try again.'));
    } else {
      video.pause();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const goFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el.requestFullscreen().catch(() => {});
  }, []);

  const pictureInPicture = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      /* not available for this stream */
    }
  }, []);

  const flash = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(''), 2200);
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      flash('Channel link copied');
    } catch {
      flash('Could not copy the link');
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        goFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, toggleMute, goFullscreen]);

  const revealControls = () => {
    setControlsVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!videoRef.current?.paused) setControlsVisible(false);
    }, 2800);
  };

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const failed = status === 'error';
  const loading = status === 'loading';

  useEffect(() => {
    if (failed && streamIndex + 1 < streams.length && autoTried <= streamIndex) {
      setAutoTried(streamIndex + 1);
      setStreamIndex(streamIndex + 1);
    }
  }, [failed, streamIndex, streams.length, autoTried]);

  return (
    <div className="watch">
      <div className="watch-bar">
        <a className="back" href="#/">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M14 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Back
        </a>
        <span className="watch-crumb">
          {channel.f} {channel.cn}
          {channel.g[0] ? ` · ${channel.g[0]}` : ''}
        </span>
      </div>

      <div
        className="stage"
        ref={stageRef}
        onMouseMove={revealControls}
        onPointerDown={revealControls}
        onDoubleClick={goFullscreen}
      >
        <video
          ref={videoRef}
          playsInline
          autoPlay
          poster=""
          className="stage-video"
          onClick={() => {
            togglePlay();
            revealControls();
          }}
          onVolumeChange={(e) => {
            const v = e.currentTarget;
            setMuted(v.muted);
            setVolume(v.volume);
          }}
        />

        {loading && (
          <div className="stage-loading">
            <span className="spinner spinner--lg" />
            <p>Connecting to {channel.n}…</p>
          </div>
        )}

        {failed && (
          <div className="stage-error">
            <span className="stage-error-icon">⚠</span>
            <h2>This feed isn’t responding</h2>
            <p>{message || 'The broadcaster may have gone offline, or the stream may be limited to its own country.'}</p>
            <div className="stage-error-actions">
              <button className="btn btn--solid" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
              {streamIndex + 1 < streams.length && (
                <button className="btn" onClick={() => setStreamIndex(streamIndex + 1)}>Try stream {streamIndex + 2} of {streams.length}</button>
              )}
              <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(url); flash('Stream URL copied'); } catch { flash('Could not copy'); } }}>Copy stream URL</button>
              <a className="btn btn--ghost" href={url} target="_blank" rel="noreferrer">Open stream URL</a>
              <a className="btn btn--ghost" href="#/">Browse others</a>
            </div>
            <p style={{marginTop:10,fontSize:11,color:'#8f97a6',maxWidth:460}}>Some streams block in-browser playback (CORS/geo). Copy the URL into VLC, or add a different source from search.</p>
          </div>
        )}

        <div className={`controls${controlsVisible ? ' is-visible' : ''}`}>
          <button className="ctl ctl--round" onClick={togglePlay} aria-label={status === 'playing' ? 'Pause' : 'Play'}>
            {status === 'playing' ? (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                <path d="M8 5.5v13l11-6.5-11-6.5Z" />
              </svg>
            )}
          </button>

          <button className="ctl" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
            {muted || volume === 0 ? (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" strokeLinejoin="round" />
                <path d="M16 9.5l4 5M20 9.5l-4 5" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" strokeLinejoin="round" />
                <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" strokeLinecap="round" />
              </svg>
            )}
          </button>

          <input
            className="volume"
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const video = videoRef.current;
              if (!video) return;
              video.volume = Number(e.target.value);
              video.muted = Number(e.target.value) === 0;
            }}
            aria-label="Volume"
          />

          <div className="ctl-title">
            <span className="live-badge">
              <span className="dot" /> live
            </span>
            <span className="ctl-name">{channel.n}</span>
          </div>

          <button className="ctl" onClick={pictureInPicture} aria-label="Picture in picture" title="Picture in picture">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
              <rect x="3.5" y="5" width="17" height="14" rx="2" />
              <rect x="12" y="11.5" width="6.5" height="5.5" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>

          <button className="ctl" onClick={goFullscreen} aria-label="Full screen" title="Full screen">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5" />
            </svg>
          </button>
        </div>
      </div>

      <div className="watch-meta">
        <div className="watch-main">
          <div className="watch-heading">
            <h1>{channel.n}</h1>
            {channel.q && <span className="badge">{channel.q}</span>}
            {channel.x === 1 && <span className="badge badge--warn">18+</span>}
          </div>

          <div className="watch-tags">
            <a className="tag" href={`#/c/${channel.c}`}>
              {channel.f} {channel.cn}
            </a>
            {channel.g.map((g) => (
              <a className="tag" href={`#/g/${g}`} key={g}>
                {g}
              </a>
            ))}
            {channel.a.slice(0, 3).map((l) => (
              <a className="tag tag--quiet" href={`#/l/${l}`} key={l}>
                {l}
              </a>
            ))}
          </div>

          <div className="watch-actions">
            <button className={`btn${favourite ? ' btn--solid' : ''}`} onClick={() => onToggleFavourite(channel.i)}>
              <svg viewBox="0 0 24 24" width="15" height="15" fill={favourite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7">
                <path d="m12 3.6 2.5 5.3 5.8.8-4.2 4.1 1 5.8-5.1-2.8-5.1 2.8 1-5.8L3.7 9.7l5.8-.8L12 3.6Z" strokeLinejoin="round" />
              </svg>
              {favourite ? 'In favourites' : 'Add to favourites'}
            </button>
            <button className="btn" onClick={share}>
              Copy link
            </button>
            {streams.length > 1 && (
              <button
                className="btn btn--ghost"
                onClick={() => setStreamIndex((streamIndex + 1) % streams.length)}
                title="This channel publishes more than one stream"
              >
                Stream {streamIndex + 1}/{streams.length} · switch
              </button>
            )}
            {channel.w && (
              <a className="btn btn--ghost" href={channel.w} target="_blank" rel="noreferrer">
                Broadcaster site
              </a>
            )}
          </div>

          <p className="watch-note">
            Live feed provided by the broadcaster through{' '}
            <a href="https://github.com/iptv-org/iptv" target="_blank" rel="noreferrer">
              iptv-org
            </a>
            . Channels can go offline without notice, and some are only available inside their own country.
          </p>
        </div>

        {related.length > 0 && (
          <aside className="watch-side">
            <h2>More from {channel.cn}</h2>
            <div className="watch-list">
              {related.slice(0, 10).map((c) => (
                <a className="watch-list-item" href={`#/watch/${encodeURIComponent(c.i)}`} key={c.i}>
                  <span className="watch-list-logo">
                    {c.l ? <img src={c.l} alt="" loading="lazy" referrerPolicy="no-referrer" /> : c.n[0]}
                  </span>
                  <span className="watch-list-name">{c.n}</span>
                  {c.q && <span className="watch-list-q">{c.q.replace('p', '')}</span>}
                </a>
              ))}
            </div>
            <a className="watch-side-all" href={`#/c/${channel.c}`}>
              All {channel.cn} channels →
            </a>
          </aside>
        )}
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
