import Hls from 'hls.js';

export type PlayStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface AttachHandlers {
  onStatus: (status: PlayStatus, message?: string) => void;
}

const isHlsUrl = (url: string) => /\.m3u8(\?|$)/i.test(url) || /format=m3u8/i.test(url);

function proxied(url: string) {
  return `/api/proxy?url=${encodeURIComponent(url)}`;
}

/**
 * Attaches a live stream to a <video> element.
 * Tries direct playback first; on fatal network/manifest error retries through
 * the local CORS proxy (helps many public streams that block browser origins).
 */
export function attachStream(video: HTMLVideoElement, url: string, handlers: AttachHandlers): () => void {
  let hls: Hls | null = null;
  let disposed = false;
  let started = false;
  let usedProxy = false;
  let watchdog: number | undefined;

  const fail = (message: string) => { if (!disposed) handlers.onStatus('error', message); };

  const startPlayback = () => {
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => fail('Your browser blocked playback. Press play to start.'));
    });
  };

  const armWatchdog = () => {
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(() => {
      if (!started && !disposed) {
        // if direct hasn't started, try proxy before giving up
        if (!usedProxy) { usedProxy = true; boot(proxied(url)); return; }
        fail('The stream did not respond. It may be offline or geo-blocked.');
      }
    }, 15000);
  };

  const cleanupHls = () => { if (hls) { hls.destroy(); hls = null; } };

  const onPlaying = () => { started = true; window.clearTimeout(watchdog); handlers.onStatus('playing'); };
  video.addEventListener('playing', onPlaying);
  video.addEventListener('waiting', () => { if (started) handlers.onStatus('loading'); });
  video.addEventListener('pause', () => { if (started) handlers.onStatus('paused'); });

  const boot = (source: string) => {
    cleanupHls();
    video.removeAttribute('src');
    video.load();
    started = false;
    handlers.onStatus('loading', usedProxy ? 'Trying via local proxy…' : undefined);
    armWatchdog();

    if (isHlsUrl(url) && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30,
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 1,
        levelLoadingTimeOut: 12000,
        fragLoadingTimeOut: 20000,
        xhrSetup: (xhr) => { xhr.withCredentials = false; },
      });
      let recovered = false;
      hls.on(Hls.Events.MANIFEST_PARSED, startPlayback);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
          recovered = true; hls?.recoverMediaError(); return;
        }
        // Network/manifest/CORS errors -> retry once through proxy
        if (!usedProxy) {
          usedProxy = true;
          boot(proxied(url));
          return;
        }
        fail(
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR
            ? 'The channel server refused the request (offline, geo-blocked, or blocked).'
            : 'The stream stopped unexpectedly.',
        );
      });
      hls.loadSource(source);
      hls.attachMedia(video);
    } else {
      // Native HLS (Safari) or plain file
      video.src = source;
      video.addEventListener('loadedmetadata', startPlayback, { once: true });
      video.addEventListener('error', () => {
        if (!usedProxy) { usedProxy = true; boot(proxied(url)); return; }
        fail('This stream could not be played here.');
      }, { once: true });
    }
  };

  boot(url);

  return () => {
    disposed = true;
    window.clearTimeout(watchdog);
    video.removeEventListener('playing', onPlaying);
    cleanupHls();
    video.removeAttribute('src');
    video.load();
  };
}

export const streamUrl = (channel: { u: string; alt: { u: string }[] }, index: number) =>
  index === 0 ? channel.u : channel.alt[index - 1]?.u ?? channel.u;
