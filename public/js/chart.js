// Graphique principal (Lightweight Charts v4) + indicateurs + sous-graphique RSI/MACD
import { decimalsFor, fmtPrice, fmtCompact } from './util.js';

const LW = () => window.LightweightCharts;
const UP = '#2ee6a6', DOWN = '#ff4f6d', ACCENT = '#9a8cff';

export const INDICATORS = {
  vol: { label: 'Volume', color: '#5b5b6a' },
  sma20: { label: 'MM 20', color: '#f5c26b' },
  sma50: { label: 'MM 50', color: '#5ab0ff' },
  ema20: { label: 'MME 20', color: '#c084fc' },
  ema200: { label: 'MME 200', color: '#f472b6' },
  bb: { label: 'Bandes de Bollinger', color: 'rgba(154,140,255,.75)' },
};
export const SUBS = { none: 'Aucun', rsi: 'RSI 14', macd: 'MACD 12·26·9' };
export const TYPES = { candles: 'Bougies', heikin: 'Heikin Ashi', bars: 'Barres', line: 'Ligne', area: 'Aire' };

const baseOptions = () => ({
  layout: {
    background: { type: 'solid', color: 'transparent' },
    textColor: '#7c7c88',
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif',
    fontSize: 11,
  },
  grid: { vertLines: { color: 'rgba(255,255,255,0.025)' }, horzLines: { color: 'rgba(255,255,255,0.035)' } },
  crosshair: {
    mode: 0,
    vertLine: { color: 'rgba(154,140,255,.45)', width: 1, style: 3, labelBackgroundColor: '#2a2440' },
    horzLine: { color: 'rgba(154,140,255,.45)', width: 1, style: 3, labelBackgroundColor: '#2a2440' },
  },
  rightPriceScale: { borderColor: '#1a1a20', scaleMargins: { top: 0.12, bottom: 0.12 } },
  timeScale: { borderColor: '#1a1a20', rightOffset: 8, barSpacing: 7, timeVisible: true, secondsVisible: false },
  handleScale: { axisPressedMouseMove: { time: true, price: true } },
  localization: { locale: 'fr-FR', priceFormatter: (p) => fmtPrice(p) },
});

// ------------------------------------------------------------------ calculs
function sma(c, n) {
  const out = []; let sum = 0;
  for (let i = 0; i < c.length; i++) {
    sum += c[i].close;
    if (i >= n) sum -= c[i - n].close;
    out.push(i >= n - 1 ? { time: c[i].time, value: sum / n } : { time: c[i].time });
  }
  return out;
}
function emaVals(vals, n) {
  const k = 2 / (n + 1), out = []; let e;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v == null) { out.push(null); continue; }
    e = e == null ? v : v * k + e * (1 - k);
    out.push(e);
  }
  return out;
}
function ema(c, n) {
  const e = emaVals(c.map((x) => x.close), n);
  return c.map((x, i) => (i >= n - 1 ? { time: x.time, value: e[i] } : { time: x.time }));
}
function bollinger(c, n = 20, k = 2) {
  const up = [], lo = [], mid = [];
  for (let i = 0; i < c.length; i++) {
    if (i < n - 1) { up.push({ time: c[i].time }); lo.push({ time: c[i].time }); mid.push({ time: c[i].time }); continue; }
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += c[j].close;
    const m = s / n;
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (c[j].close - m) ** 2;
    const sd = Math.sqrt(v / n);
    up.push({ time: c[i].time, value: m + k * sd });
    lo.push({ time: c[i].time, value: m - k * sd });
    mid.push({ time: c[i].time, value: m });
  }
  return { up, lo, mid };
}
function rsi(c, n = 14) {
  const out = []; let g = 0, l = 0;
  for (let i = 0; i < c.length; i++) {
    if (i === 0) { out.push({ time: c[i].time }); continue; }
    const d = c[i].close - c[i - 1].close;
    const up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) {
      g += up; l += dn;
      if (i === n) { g /= n; l /= n; out.push({ time: c[i].time, value: l === 0 ? 100 : 100 - 100 / (1 + g / l) }); }
      else out.push({ time: c[i].time });
    } else {
      g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n;
      out.push({ time: c[i].time, value: l === 0 ? 100 : 100 - 100 / (1 + g / l) });
    }
  }
  return out;
}
function macd(c) {
  const closes = c.map((x) => x.close);
  const e12 = emaVals(closes, 12), e26 = emaVals(closes, 26);
  const m = closes.map((_, i) => (i >= 25 ? e12[i] - e26[i] : null));
  const sig = emaVals(m, 9);
  const line = [], signal = [], hist = [];
  c.forEach((x, i) => {
    if (m[i] == null || i < 33) { line.push({ time: x.time }); signal.push({ time: x.time }); hist.push({ time: x.time }); return; }
    const h = m[i] - sig[i];
    line.push({ time: x.time, value: m[i] });
    signal.push({ time: x.time, value: sig[i] });
    hist.push({ time: x.time, value: h, color: h >= 0 ? 'rgba(46,230,166,.55)' : 'rgba(255,79,109,.55)' });
  });
  return { line, signal, hist };
}
function heikin(c) {
  const out = [];
  for (let i = 0; i < c.length; i++) {
    const x = c[i];
    const close = (x.open + x.high + x.low + x.close) / 4;
    const open = i === 0 ? (x.open + x.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    out.push({ time: x.time, open, close, high: Math.max(x.high, open, close), low: Math.min(x.low, open, close) });
  }
  return out;
}

// ------------------------------------------------------------------ classe
export class TradeChart {
  constructor({ main, sub, legend, subLegend }) {
    this.el = main; this.subEl = sub; this.legendEl = legend; this.subLegendEl = subLegend;
    this.data = [];
    this.type = 'candles';
    this.ind = {};
    this.subKind = 'none';
    this.ind_series = {};
    this.sub_series = {};
    this.lines = [];
    this.markers = [];
    this.chart = LW().createChart(main, { ...baseOptions(), autoSize: true });
    this.sub = LW().createChart(sub, {
      ...baseOptions(), autoSize: true,
      timeScale: { ...baseOptions().timeScale, visible: false },
      rightPriceScale: { borderColor: '#1a1a20', scaleMargins: { top: 0.15, bottom: 0.1 } },
      localization: { locale: 'fr-FR' },
    });
    this._sync();
    this._legend();
    this.onNeedMore = null;
  }

  _sync() {
    let lock = false;
    const a = this.chart.timeScale(), b = this.sub.timeScale();
    a.subscribeVisibleLogicalRangeChange((r) => {
      if (lock || !r) return;
      lock = true; b.setVisibleLogicalRange(r); lock = false;
      if (r.from < 15 && this.onNeedMore) this.onNeedMore();
    });
    b.subscribeVisibleLogicalRangeChange((r) => {
      if (lock || !r) return;
      lock = true; a.setVisibleLogicalRange(r); lock = false;
    });
  }

  _legend() {
    this.chart.subscribeCrosshairMove((p) => {
      let bar;
      if (p?.time && this.series) bar = p.seriesData.get(this.series);
      this.renderLegend(bar, p?.time);
    });
    this.sub.subscribeCrosshairMove((p) => this.renderSubLegend(p?.time));
  }

  _precision(sample) {
    const d = decimalsFor(sample || 1);
    return { type: 'price', precision: d, minMove: 1 / 10 ** d };
  }

  _createMain() {
    if (this.series) { this.chart.removeSeries(this.series); this.series = null; }
    const pf = this._precision(this.data.at(-1)?.close);
    const c = this.chart;
    switch (this.type) {
      case 'line':
        this.series = c.addLineSeries({ color: ACCENT, lineWidth: 2, priceFormat: pf, crosshairMarkerRadius: 4, crosshairMarkerBorderColor: '#fff', crosshairMarkerBackgroundColor: ACCENT });
        break;
      case 'area':
        this.series = c.addAreaSeries({ lineColor: ACCENT, lineWidth: 2, topColor: 'rgba(154,140,255,.32)', bottomColor: 'rgba(154,140,255,0)', priceFormat: pf, crosshairMarkerBorderColor: '#fff', crosshairMarkerBackgroundColor: ACCENT });
        break;
      case 'bars':
        this.series = c.addBarSeries({ upColor: UP, downColor: DOWN, thinBars: false, priceFormat: pf });
        break;
      default:
        this.series = c.addCandlestickSeries({
          upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN,
          wickUpColor: 'rgba(46,230,166,.7)', wickDownColor: 'rgba(255,79,109,.7)', priceFormat: pf,
        });
    }
    this.series.applyOptions({ priceLineColor: 'rgba(154,140,255,.8)', priceLineStyle: 2 });
  }

  _mainData() {
    if (this.type === 'line' || this.type === 'area') return this.data.map((x) => ({ time: x.time, value: x.close }));
    if (this.type === 'heikin') return heikin(this.data);
    return this.data;
  }

  setData(candles, { fit = true } = {}) {
    this.data = candles.slice();
    this._createMain();
    this.series.setData(this._mainData());
    this._rebuildIndicators();
    this._rebuildSub();
    this._applyMarkers();
    this._applyLines();
    if (fit) {
      const n = this.data.length;
      this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 140), to: n + 6 });
    }
    this.renderLegend();
  }

  prepend(older) {
    if (!older.length) return;
    const first = this.data[0]?.time ?? Infinity;
    const add = older.filter((x) => x.time < first);
    if (!add.length) return;
    const range = this.chart.timeScale().getVisibleLogicalRange();
    this.data = add.concat(this.data);
    this.series.setData(this._mainData());
    this._rebuildIndicators();
    this._rebuildSub();
    this._applyMarkers();
    if (range) this.chart.timeScale().setVisibleLogicalRange({ from: range.from + add.length, to: range.to + add.length });
  }

  setType(t) {
    this.type = t;
    if (!this.data.length) return;
    const range = this.chart.timeScale().getVisibleLogicalRange();
    this._createMain();
    this.series.setData(this._mainData());
    this._applyMarkers();
    this._applyLines();
    if (range) this.chart.timeScale().setVisibleLogicalRange(range);
  }

  update(bar) {
    if (!this.series || !bar) return;
    const last = this.data.at(-1);
    if (last && bar.time < last.time) return;
    if (last && bar.time === last.time) this.data[this.data.length - 1] = bar;
    else this.data.push(bar);
    try {
      if (this.type === 'line' || this.type === 'area') this.series.update({ time: bar.time, value: bar.close });
      else if (this.type === 'heikin') this.series.update(heikin(this.data.slice(-300)).at(-1));
      else this.series.update(bar);
    } catch { return; }
    this._updateIndicators();
    this._updateSub();
    this.renderLegend();
  }

  // Mise à jour à partir d'un simple prix (actions : polling)
  tick(price, sec) {
    if (!this.data.length || price == null) return;
    const last = this.data.at(-1);
    const now = Math.floor(Date.now() / 1000) - new Date().getTimezoneOffset() * 60;
    const bucket = sec < 86400 ? Math.floor(now / sec) * sec : last.time;
    if (sec < 86400 && bucket > last.time && bucket - last.time < sec * 3) {
      this.update({ time: bucket, open: last.close, high: Math.max(last.close, price), low: Math.min(last.close, price), close: price, volume: 0 });
    } else {
      this.update({ ...last, high: Math.max(last.high, price), low: Math.min(last.low, price), close: price });
    }
  }

  // ---------------- indicateurs
  setIndicators(ind) {
    this.ind = { ...ind };
    this._rebuildIndicators();
    this.renderLegend();
  }

  _computeInd(key) {
    const c = this.data;
    switch (key) {
      case 'sma20': return sma(c, 20);
      case 'sma50': return sma(c, 50);
      case 'ema20': return ema(c, 20);
      case 'ema200': return ema(c, 200);
      case 'bb': return bollinger(c);
      case 'vol': return c.map((x) => ({ time: x.time, value: x.volume || 0, color: x.close >= x.open ? 'rgba(46,230,166,.22)' : 'rgba(255,79,109,.22)' }));
    }
  }

  _rebuildIndicators() {
    for (const s of Object.values(this.ind_series)) [].concat(s).forEach((x) => this.chart.removeSeries(x));
    this.ind_series = {};
    if (!this.data.length) return;
    for (const [key, on] of Object.entries(this.ind)) {
      if (!on) continue;
      const def = INDICATORS[key];
      const d = this._computeInd(key);
      if (key === 'vol') {
        const s = this.chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
        this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 }, visible: false });
        s.setData(d);
        this.ind_series.vol = s;
      } else if (key === 'bb') {
        const mk = (data, dashed) => {
          const s = this.chart.addLineSeries({ color: def.color, lineWidth: 1, lineStyle: dashed ? 2 : 0, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
          s.setData(data);
          return s;
        };
        this.ind_series.bb = [mk(d.up), mk(d.mid, true), mk(d.lo)];
      } else {
        const s = this.chart.addLineSeries({ color: def.color, lineWidth: 1.5, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
        s.setData(d);
        this.ind_series[key] = s;
      }
    }
  }

  _updateIndicators() {
    for (const [key, s] of Object.entries(this.ind_series)) {
      const d = this._computeInd(key);
      try {
        if (key === 'bb') { s[0].update(d.up.at(-1)); s[1].update(d.mid.at(-1)); s[2].update(d.lo.at(-1)); }
        else s.update(d.at(-1));
      } catch {}
    }
  }

  // ---------------- sous-graphique
  setSub(kind) {
    this.subKind = kind;
    const wrap = this.subEl.closest('.chart-sub');
    if (wrap) wrap.hidden = kind === 'none';
    this._rebuildSub();
  }

  _rebuildSub() {
    for (const s of Object.values(this.sub_series)) this.sub.removeSeries(s);
    this.sub_series = {};
    if (this.subKind === 'none' || !this.data.length) { this.renderSubLegend(); return; }
    if (this.subKind === 'rsi') {
      const s = this.sub.addLineSeries({ color: ACCENT, lineWidth: 1.5, priceLineVisible: false, priceFormat: { type: 'price', precision: 1, minMove: 0.1 } });
      s.setData(rsi(this.data));
      s.createPriceLine({ price: 70, color: 'rgba(255,79,109,.45)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      s.createPriceLine({ price: 30, color: 'rgba(46,230,166,.45)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      this.sub_series.rsi = s;
    } else {
      const m = macd(this.data);
      const pf = { type: 'price', precision: 4, minMove: 0.0001 };
      const h = this.sub.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false, priceFormat: pf });
      h.setData(m.hist);
      const l = this.sub.addLineSeries({ color: '#5ab0ff', lineWidth: 1.5, priceLineVisible: false, priceFormat: pf });
      l.setData(m.line);
      const s = this.sub.addLineSeries({ color: '#f5c26b', lineWidth: 1.5, priceLineVisible: false, priceFormat: pf });
      s.setData(m.signal);
      this.sub_series = { hist: h, line: l, signal: s };
    }
    const r = this.chart.timeScale().getVisibleLogicalRange();
    if (r) this.sub.timeScale().setVisibleLogicalRange(r);
    this.renderSubLegend();
  }

  _updateSub() {
    if (this.subKind === 'rsi' && this.sub_series.rsi) {
      try { this.sub_series.rsi.update(rsi(this.data.slice(-400)).at(-1)); } catch {}
    } else if (this.subKind === 'macd' && this.sub_series.line) {
      const m = macd(this.data.slice(-400));
      try {
        this.sub_series.hist.update(m.hist.at(-1));
        this.sub_series.line.update(m.line.at(-1));
        this.sub_series.signal.update(m.signal.at(-1));
      } catch {}
    }
    this.renderSubLegend();
  }

  // ---------------- marqueurs & lignes
  setMarkers(orders) {
    this.markers = orders;
    this._applyMarkers();
  }

  _applyMarkers() {
    if (!this.series || !this.data.length) return;
    const times = this.data.map((x) => x.time);
    const shift = -new Date().getTimezoneOffset() * 60;
    const snap = (t) => {
      let lo = 0, hi = times.length - 1;
      if (t < times[0]) return null;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (times[mid] <= t) lo = mid; else hi = mid - 1;
      }
      return times[lo];
    };
    const ms = [];
    for (const o of this.markers) {
      const t = snap(Math.floor(o.filled / 1000) + shift);
      if (t == null) continue;
      ms.push({
        time: t,
        position: o.side === 'buy' ? 'belowBar' : 'aboveBar',
        color: o.side === 'buy' ? UP : DOWN,
        shape: o.side === 'buy' ? 'arrowUp' : 'arrowDown',
        text: (o.side === 'buy' ? 'Achat ' : 'Vente ') + fmtPrice(o.fill),
        size: 1,
      });
    }
    ms.sort((a, b) => a.time - b.time);
    try { this.series.setMarkers(ms); } catch {}
  }

  setLines(lines) {
    this.lineDefs = lines;
    this._applyLines();
  }

  _applyLines() {
    if (!this.series) return;
    for (const l of this.lines) { try { this.series.removePriceLine(l); } catch {} }
    this.lines = [];
    for (const d of this.lineDefs || []) {
      this.lines.push(this.series.createPriceLine({
        price: d.price, color: d.color, lineWidth: 1, lineStyle: d.style ?? 2, axisLabelVisible: true, title: d.title,
      }));
    }
  }

  // ---------------- légendes
  renderLegend(bar, time) {
    const el = this.legendEl;
    if (!el) return;
    let x = bar;
    const idx = time != null ? this.data.findIndex((d) => d.time === time) : this.data.length - 1;
    const raw = this.data[idx];
    if (!x || x.open == null) x = raw;
    if (!x) { el.innerHTML = ''; return; }
    const prev = this.data[idx - 1];
    const chg = prev ? ((x.close - prev.close) / prev.close) * 100 : 0;
    const c = x.close >= (x.open ?? x.close) ? 'up' : 'down';
    let html = `<span>O <b class="${c}">${fmtPrice(x.open)}</b></span><span>H <b class="${c}">${fmtPrice(x.high)}</b></span><span>B <b class="${c}">${fmtPrice(x.low)}</b></span><span>C <b class="${c}">${fmtPrice(x.close)}</b></span><span class="${chg >= 0 ? 'up' : 'down'}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span>`;
    if (raw?.volume) html += `<span>Vol <b>${fmtCompact(raw.volume)}</b></span>`;
    el.innerHTML = html;
    const inds = Object.entries(this.ind).filter(([k, v]) => v && k !== 'vol');
    if (inds.length) {
      const row = document.createElement('div');
      row.style.cssText = 'flex-basis:100%;display:flex;gap:12px';
      row.innerHTML = inds.map(([k]) => `<span class="ind"><i style="background:${INDICATORS[k].color}"></i>${INDICATORS[k].label}</span>`).join('');
      el.appendChild(row);
    }
  }

  renderSubLegend(time) {
    const el = this.subLegendEl;
    if (!el) return;
    if (this.subKind === 'none') { el.textContent = ''; return; }
    const idx = time != null ? this.data.findIndex((d) => d.time === time) : this.data.length - 1;
    if (this.subKind === 'rsi') {
      const v = rsi(this.data.slice(0, idx + 1).slice(-300)).at(-1)?.value;
      el.innerHTML = `RSI 14 <b style="color:${ACCENT}">${v != null ? v.toFixed(2) : '—'}</b>`;
    } else {
      const m = macd(this.data.slice(0, idx + 1).slice(-400));
      const f = (v) => (v == null ? '—' : v.toFixed(4));
      el.innerHTML = `MACD <b style="color:#5ab0ff">${f(m.line.at(-1)?.value)}</b> &nbsp;Signal <b style="color:#f5c26b">${f(m.signal.at(-1)?.value)}</b> &nbsp;Hist <b>${f(m.hist.at(-1)?.value)}</b>`;
    }
  }

  setTimeVisible(intraday) {
    this.chart.applyOptions({ timeScale: { timeVisible: intraday } });
  }

  destroy() {
    try { this.chart.remove(); this.sub.remove(); } catch {}
  }
}

// Petit graphique d'aire (portefeuille)
export function areaChart(el, points, { color = ACCENT } = {}) {
  const chart = LW().createChart(el, {
    ...baseOptions(), autoSize: true,
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.15, bottom: 0.05 } },
    timeScale: { borderVisible: false, timeVisible: true, rightOffset: 2 },
    grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,0.03)' } },
    handleScroll: false, handleScale: false,
    localization: { locale: 'fr-FR', priceFormatter: (p) => fmtPrice(p, 2) + ' $' },
  });
  const s = chart.addAreaSeries({
    lineColor: color, lineWidth: 2,
    topColor: 'rgba(154,140,255,.35)', bottomColor: 'rgba(154,140,255,0)',
    priceLineVisible: false, crosshairMarkerBorderColor: '#fff', crosshairMarkerBackgroundColor: color,
  });
  s.setData(points);
  chart.timeScale().fitContent();
  return { chart, series: s };
}
