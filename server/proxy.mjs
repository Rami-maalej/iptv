/**
 * Tiny CORS-bypass proxy for HLS streams.
 * Used by Vite dev server middleware and can be run standalone.
 *
 * /api/proxy?url=<encoded>  -> streams the response with permissive CORS
 * Rewrites .m3u8 playlists so segment/variant URLs also go through the proxy.
 */
import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';

const HOP_BY_HOP = new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailers','transfer-encoding','upgrade','host','origin','referer']);

function fetchUpstream(target, headers, redirects = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(target);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, {
      method: 'GET',
      headers: {
        'user-agent': headers['user-agent'] || 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
        'accept': headers['accept'] || '*/*',
        'accept-language': 'en-US,en;q=0.9',
        ...(headers['range'] ? { range: headers['range'] } : {}),
      },
      timeout: 15000,
      rejectUnauthorized: false,
    }, (res) => {
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location && redirects < 5) {
        const next = new URL(res.headers.location, u).toString();
        res.resume();
        resolve(fetchUpstream(next, headers, redirects + 1));
        return;
      }
      resolve({ res, finalUrl: u.toString() });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    req.end();
  });
}

function isPlaylist(url, contentType='') {
  return /\.m3u8(\?|$)/i.test(url) || /mpegurl/i.test(contentType) || /application\/vnd\.apple\.mpegurl/i.test(contentType);
}

function rewritePlaylist(text, baseUrl, proxyBase) {
  return text.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith('#')) {
      // Rewrite URI="..." inside tags
      return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
        try { const abs = new URL(uri, baseUrl).toString(); return `URI="${proxyBase}${encodeURIComponent(abs)}"`; } catch { return _m; }
      });
    }
    // URI line
    try {
      const abs = new URL(trimmed, baseUrl).toString();
      return proxyBase + encodeURIComponent(abs);
    } catch {
      return line;
    }
  }).join('\n');
}

export async function handleProxy(req, res) {
  try {
    const reqUrl = new URL(req.url, 'http://localhost');
    const target = reqUrl.searchParams.get('url');
    if (!target || !/^https?:\/\//i.test(target)) {
      res.statusCode = 400; res.end('Missing url'); return;
    }
    const { res: upstream, finalUrl } = await fetchUpstream(target, req.headers);
    const contentType = upstream.headers['content-type'] || '';

    // Collect body for playlists so we can rewrite; stream otherwise
    if (isPlaylist(finalUrl, contentType)) {
      const chunks = [];
      for await (const chunk of upstream) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString('utf8');
      const proxyBase = '/api/proxy?url=';
      const rewritten = rewritePlaylist(text, finalUrl, proxyBase);
      res.statusCode = 200;
      res.setHeader('content-type', 'application/vnd.apple.mpegurl');
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('cache-control', 'no-store');
      res.end(rewritten);
      return;
    }

    res.statusCode = upstream.statusCode || 200;
    for (const [k, v] of Object.entries(upstream.headers)) {
      if (!v || HOP_BY_HOP.has(k.toLowerCase())) continue;
      if (k.toLowerCase() === 'content-length') { res.setHeader(k, v); continue; }
      res.setHeader(k, v);
    }
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', '*');
    res.setHeader('access-control-expose-headers', '*');
    upstream.pipe(res);
    upstream.on('error', () => res.destroy());
  } catch (err) {
    res.statusCode = 502;
    res.setHeader('access-control-allow-origin', '*');
    res.end('Proxy error: ' + (err?.message || err));
  }
}

export function createProxyServer(port = 8787) {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/api/proxy')) return handleProxy(req, res);
    res.statusCode = 404; res.end('not found');
  });
  server.listen(port, () => console.log(`proxy on :${port}`));
  return server;
}
