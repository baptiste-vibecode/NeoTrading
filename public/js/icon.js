// Icône d'écran d'accueil (iPhone / Android) dessinée avec les vraies polices du logo.
// Le PNG statique /icons/apple-touch-icon.png sert de secours ; dès que les polices
// sont chargées, on remplace l'icône par cette version générée.

const SERIF = '"Instrument Serif", "Crimson Text", "New York", Georgia, serif';
const SANS = '"SF Pro Display", -apple-system, system-ui, "Inter Display", "Inter", sans-serif';

export function drawIcon(size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const S = size;

  // fond noir + halos
  x.fillStyle = '#050506';
  x.fillRect(0, 0, S, S);
  let g = x.createRadialGradient(S * 0.78, S * 0.12, 0, S * 0.78, S * 0.12, S * 0.85);
  g.addColorStop(0, 'rgba(154,140,255,0.34)');
  g.addColorStop(1, 'rgba(154,140,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  g = x.createRadialGradient(S * 0.05, S * 1.02, 0, S * 0.05, S * 1.02, S * 0.7);
  g.addColorStop(0, 'rgba(46,230,166,0.10)');
  g.addColorStop(1, 'rgba(46,230,166,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);

  // courbe de marché discrète en bas
  const pts = [0.06, 0.22, 0.15, 0.3, 0.26, 0.2, 0.38, 0.44, 0.36, 0.5, 0.62, 0.55, 0.72, 0.84, 0.8, 0.95];
  x.beginPath();
  pts.forEach((v, i) => {
    const px = (i / (pts.length - 1)) * S;
    const py = S * 0.95 - v * S * 0.16;
    i ? x.lineTo(px, py) : x.moveTo(px, py);
  });
  const lg = x.createLinearGradient(0, 0, S, 0);
  lg.addColorStop(0, 'rgba(154,140,255,0)');
  lg.addColorStop(0.5, 'rgba(154,140,255,0.35)');
  lg.addColorStop(1, 'rgba(201,193,255,0.75)');
  x.strokeStyle = lg;
  x.lineWidth = S * 0.008;
  x.lineJoin = 'round';
  x.stroke();
  const ag = x.createLinearGradient(0, S * 0.78, 0, S);
  ag.addColorStop(0, 'rgba(154,140,255,0.10)');
  ag.addColorStop(1, 'rgba(154,140,255,0)');
  x.lineTo(S, S);
  x.lineTo(0, S);
  x.closePath();
  x.fillStyle = ag;
  x.fill();

  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const maxW = S * 0.82;

  // « Neo » — police Apple
  let fs = S * 0.27;
  x.font = `650 ${fs}px ${SANS}`;
  const nw = x.measureText('Neo').width;
  if (nw > maxW) { fs *= maxW / nw; x.font = `650 ${fs}px ${SANS}`; }
  if ('letterSpacing' in x) x.letterSpacing = `${-0.04 * fs}px`;
  x.fillStyle = '#ffffff';
  x.fillText('Neo', S / 2, S * 0.47);
  if ('letterSpacing' in x) x.letterSpacing = '0px';

  // « Trading » — serif italique avec dégradé
  let ts = S * 0.3;
  x.font = `italic 400 ${ts}px ${SERIF}`;
  const tw = x.measureText('Trading').width;
  if (tw > maxW) { ts *= maxW / tw; x.font = `italic 400 ${ts}px ${SERIF}`; }
  const w = x.measureText('Trading').width;
  const tg = x.createLinearGradient(S / 2 - w / 2, 0, S / 2 + w / 2, 0);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(0.45, '#d9d3ff');
  tg.addColorStop(1, '#9a8cff');
  x.fillStyle = tg;
  x.fillText('Trading', S / 2, S * 0.72);

  // filet lumineux sous le mot
  const ly = S * 0.775;
  const fg = x.createLinearGradient(S * 0.25, 0, S * 0.75, 0);
  fg.addColorStop(0, 'rgba(154,140,255,0)');
  fg.addColorStop(0.5, 'rgba(154,140,255,0.8)');
  fg.addColorStop(1, 'rgba(154,140,255,0)');
  x.fillStyle = fg;
  x.fillRect(S * 0.25, ly, S * 0.5, Math.max(1, S * 0.004));

  return c;
}

export async function installTouchIcon() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load(`italic 400 100px "Instrument Serif"`),
        document.fonts.load(`650 100px "Inter"`),
      ]),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    await document.fonts.ready;
    const url = drawIcon(180).toDataURL('image/png');
    const link = document.querySelector('link[rel="apple-touch-icon"]');
    if (link) link.href = url;
  } catch {}
}
