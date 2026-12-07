// NeoTrading — Cloudflare Worker
// /api/*  : proxy de données de marché (Yahoo Finance) avec cache court
// le reste : fichiers statiques (binding ASSETS si présent, sinon GitHub raw)

const YH = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const json = (data, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  });

async function yahoo(path) {
  let last;
  for (const host of YH) {
    try {
      const r = await fetch(host + path, {
        headers: { 'user-agent': UA, accept: 'application/json' },
        cf: { cacheTtl: 0 },
      });
      if (r.ok) return await r.json();
      last = new Error('Yahoo ' + r.status);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

async function cached(request, ctx, ttl, producer) {
  const cache = caches.default;
  const key = new Request(new URL(request.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await producer();
  if (res.status === 200) {
    const copy = new Response(res.body, res);
    copy.headers.set('cache-control', `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(key, copy.clone()));
    return copy;
  }
  return res;
}

function normalizeChart(raw) {
  const r = raw?.chart?.result?.[0];
  if (!r) throw new Error('Symbole introuvable');
  const m = r.meta || {};
  const q = r.indicators?.quote?.[0] || {};
  const ts = r.timestamp || [];
  const candles = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
    if (o == null || h == null || l == null || c == null) continue;
    candles.push([ts[i], +o, +h, +l, +c, +(q.volume?.[i] || 0)]);
  }
  return {
    meta: {
      symbol: m.symbol,
      name: m.longName || m.shortName || m.symbol,
      currency: m.currency || 'USD',
      exchange: m.fullExchangeName || m.exchangeName || '',
      type: m.instrumentType || '',
      price: m.regularMarketPrice,
      prevClose: m.chartPreviousClose ?? m.previousClose,
      dayHigh: m.regularMarketDayHigh,
      dayLow: m.regularMarketDayLow,
      volume: m.regularMarketVolume,
      time: m.regularMarketTime,
      tz: m.exchangeTimezoneName,
      gmtoffset: m.gmtoffset,
      period: m.currentTradingPeriod?.regular || null,
    },
    candles,
  };
}

const ALLOWED_INTERVALS = new Set(['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '5d', '1wk', '1mo']);
const ALLOWED_RANGES = new Set(['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max']);
const SYM_RE = /^[A-Za-z0-9.\-^=]{1,20}$/;

async function apiChart(url) {
  const symbol = url.searchParams.get('symbol') || '';
  const interval = url.searchParams.get('interval') || '1d';
  const range = url.searchParams.get('range') || '1y';
  if (!SYM_RE.test(symbol) || !ALLOWED_INTERVALS.has(interval) || !ALLOWED_RANGES.has(range))
    return json({ error: 'Paramètres invalides' }, 400);
  const raw = await yahoo(
    `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}&includePrePost=false`
  );
  return json(normalizeChart(raw));
}

async function quoteOne(symbol) {
  const raw = await yahoo(`/v8/finance/chart/${encodeURIComponent(symbol)}?interval=5m&range=1d`);
  const { meta, candles } = normalizeChart(raw);
  const prev = meta.prevClose || (candles[0] ? candles[0][1] : meta.price);
  const price = meta.price ?? (candles.at(-1)?.[4] || 0);
  return {
    symbol,
    name: meta.name,
    currency: meta.currency,
    exchange: meta.exchange,
    type: meta.type,
    price,
    prevClose: prev,
    change: price - prev,
    changePct: prev ? ((price - prev) / prev) * 100 : 0,
    dayHigh: meta.dayHigh,
    dayLow: meta.dayLow,
    volume: meta.volume,
    time: meta.time,
    period: meta.period,
    spark: candles.map((c) => c[4]),
  };
}

async function apiQuotes(url) {
  const list = (url.searchParams.get('symbols') || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => SYM_RE.test(s))
    .slice(0, 40);
  if (!list.length) return json({ quotes: [] });
  const res = await Promise.allSettled(list.map(quoteOne));
  const quotes = res.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const failed = list.filter((_, i) => res[i].status !== 'fulfilled');
  return json({ quotes, failed });
}

async function apiSearch(url) {
  const q = (url.searchParams.get('q') || '').slice(0, 40);
  if (!q) return json({ results: [] });
  const raw = await yahoo(
    `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0&enableFuzzyQuery=true`
  );
  const results = (raw.quotes || [])
    .filter((x) => x.symbol && x.quoteType && x.quoteType !== 'OPTION')
    .map((x) => ({
      symbol: x.symbol,
      name: x.longname || x.shortname || x.symbol,
      type: x.quoteType,
      exchange: x.exchDisp || x.exchange || '',
    }));
  return json({ results });
}

// ---------- statique ----------
const TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  ico: 'image/x-icon',
  txt: 'text/plain; charset=utf-8',
  webmanifest: 'application/manifest+json',
};

async function serveStatic(request, env, ctx) {
  if (env.ASSETS) return env.ASSETS.fetch(request);
  const url = new URL(request.url);
  let path = url.pathname;
  if (path.endsWith('/')) path += 'index.html';
  if (!/\.[a-z0-9]+$/i.test(path)) path = '/index.html';
  if (path.includes('..')) return new Response('Bad path', { status: 400 });
  const repo = env.GITHUB_REPO || 'baptiste-vibecode/NeoTrading';
  const branch = env.GITHUB_BRANCH || 'main';
  const src = `https://raw.githubusercontent.com/${repo}/${branch}/public${path}`;
  const ext = path.split('.').pop().toLowerCase();
  const r = await fetch(src, { cf: { cacheTtl: 30, cacheEverything: true } });
  if (!r.ok) return new Response('Not found', { status: 404 });
  return new Response(r.body, {
    headers: {
      'content-type': TYPES[ext] || 'application/octet-stream',
      'cache-control': ext === 'html' ? 'no-cache' : 'public, max-age=60',
      'x-content-type-options': 'nosniff',
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS')
        return new Response(null, {
          headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET' },
        });
      try {
        switch (url.pathname) {
          case '/api/chart': {
            const iv = url.searchParams.get('interval') || '1d';
            const ttl = /m$|h$/.test(iv) ? 5 : 60;
            return await cached(request, ctx, ttl, () => apiChart(url));
          }
          case '/api/quotes':
            return await cached(request, ctx, 4, () => apiQuotes(url));
          case '/api/search':
            return await cached(request, ctx, 600, () => apiSearch(url));
          case '/api/health':
            return json({ ok: true, ts: Date.now() });
          default:
            return json({ error: 'Not found' }, 404);
        }
      } catch (e) {
        return json({ error: String(e.message || e) }, 502);
      }
    }
    return serveStatic(request, env, ctx);
  },
};
