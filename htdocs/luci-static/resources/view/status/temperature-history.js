// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Void
'use strict';
'require view';
'require poll';
'require request';
'require rpc';
'require uci';
'require fs';
'require ui';

// Stamped at package time by tools/build-ipk.sh. Left as the raw token in the
// source tree, so a file that was edited in place on a router and never
// rebuilt honestly reports itself as "dev" rather than claiming a release.
const PKG_VERSION_RAW = '@@PKG_VERSION@@';
const PKG_VERSION = (PKG_VERSION_RAW.indexOf('@@') === 0) ? 'dev' : PKG_VERSION_RAW;

// ── Styles ────────────────────────────────────────────────────────────────
// Only what LuCI has no building block for. The cards, headings, buttons,
// fields and warnings on this page are LuCI's own classes, so every theme
// draws them the way it draws its other pages. The colours are the theme's as
// well: readTheme() below measures them and sets the --th-* values.
//
// Part of the page instead of being appended to <head>: some themes change
// pages without reloading, and a sheet in <head> would outlive this one.
const STYLE = `
  .th-root button.th-plain {
    -webkit-appearance: none; appearance: none;
    width: auto; height: auto; min-width: 0; min-height: 0; margin: 0;
    border: 0; box-shadow: none; background: none; text-shadow: none;
    color: inherit; font: inherit; line-height: 1.5;
    letter-spacing: normal; text-transform: none; cursor: pointer;
  }
  .th-root button.th-plain:focus-visible, .th-panel > summary:focus-visible {
    outline: 2px solid var(--th-accent); outline-offset: 2px;
  }

  /* ── Title ─────────────────────────────────────────────────────────── */
  .th-title { display: flex; align-items: center; gap: .4em; }
  .th-title-icon { display: inline-flex; flex: none; color: var(--th-accent); }
  .th-root .th-descr {
    display: flex; flex-wrap: wrap; align-items: center; gap: .8em 2em;
    margin-bottom: var(--th-gap);
  }
  .th-about { flex: 1 1 26em; min-width: 0; }
  .th-status { margin-top: .15em; }
  .th-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .6em; }
  /* Not every theme expects a link to be one of its buttons. */
  .th-root a.th-export { color: var(--th-button); text-decoration: none; }
  .th-age-stale { color: var(--th-warn); font-weight: 700; }

  /* One rhythm between all the cards, whatever the theme gives its own. */
  .th-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--th-gap); }
  .th-root .th-body .cbi-section { margin: 0; min-width: 0; }
  .th-body > .alert-message { margin: 0; white-space: pre-line; }
  /* For a theme that puts no frame around its sections. */
  .th-bare .th-body > .cbi-section, .th-bare .th-cards > .cbi-section {
    border: 1px solid var(--th-line); border-radius: var(--th-radius); padding: 1.1em;
  }

  /* ── The readings ──────────────────────────────────────────────────── */
  .th-cards {
    display: grid; gap: calc(var(--th-gap) * .6);
    grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr));
  }
  .th-root .th-cards > .th-card { position: relative; padding: .8em .75em .75em; }
  .th-card.th-warm { outline: 1px solid var(--th-warn); outline-offset: -1px; }
  .th-card.th-hot  { outline: 2px solid var(--th-hot);  outline-offset: -2px; }
  .th-label {
    color: var(--th-dim); font-size: .95em; font-weight: 600; line-height: 1.35;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .th-now { display: flex; align-items: center; gap: .7em; margin: .2em 0 .45em; }
  .th-val {
    flex: none; font-size: 1.9em; font-weight: 700; line-height: 1.15;
    color: var(--th-ink); transition: color .3s;
  }
  .th-val.th-c-warn { color: var(--th-warn); }
  .th-val.th-c-hot  { color: var(--th-hot); }
  .th-unit { margin-left: .25em; font-size: .5em; font-weight: 600; color: var(--th-dim); }
  /* The last 24 hours, in the colour the reading has in its chart. */
  .th-spark { position: relative; flex: 1 1 0; min-width: 2.2em; height: 1.9em; margin-right: 2px; color: var(--th-mark); }
  .th-spark svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; }
  .th-spark path {
    fill: none; stroke: currentColor; stroke-width: 1.5;
    stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke;
  }
  .th-spark i {
    position: absolute; right: -2px; width: 5px; height: 5px; margin-top: -2.5px;
    border-radius: 50%; background: currentColor;
  }
  .th-bar { height: 4px; border-radius: 9px; background: var(--th-track); overflow: hidden; }
  .th-bar-fill {
    height: 100%; border-radius: 9px; background: var(--th-bar);
    transition: width .6s ease;
  }
  .th-warm .th-bar-fill { background: var(--th-warn); }
  .th-hot  .th-bar-fill { background: var(--th-hot); }
  .th-stats {
    display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: 0 .35em;
    margin-top: .65em; font-size: .83em; line-height: 1.55; white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .th-stat { display: contents; }
  .th-stat strong { font-weight: 600; text-align: right; }
  .th-stat-ts { color: var(--th-dim); text-align: right; overflow: hidden; text-overflow: ellipsis; }
  .th-arrow-hi  { color: var(--th-hot); }
  .th-arrow-lo  { color: var(--th-cool); }
  .th-arrow-av, .th-arrow-md { color: var(--th-dim); }
  .th-loud strong { color: var(--th-warn); }
  .th-root button.th-reset-minmax {
    position: absolute; top: .5em; right: .5em; width: 1.8em; height: 1.8em; line-height: 1;
    border-radius: var(--th-round); background: var(--th-card); color: var(--th-dim);
    opacity: 0; transition: opacity .15s, color .15s;
  }
  .th-card:hover .th-reset-minmax, .th-root button.th-reset-minmax:focus-visible { opacity: 1; }
  .th-root button.th-reset-minmax:hover { color: var(--th-warn); }

  /* ── The charts ────────────────────────────────────────────────────── */
  /* Heading and range buttons share the first row, and the heading still has
     the whole of it, for themes that underline theirs. */
  .th-root .th-body > .th-box {
    position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto;
  }
  .th-box > * { grid-column: 1 / -1; min-width: 0; }
  .th-box > h3 { grid-row: 1; align-self: center; }
  .th-h-note { margin-left: .8em; font-size: .8em; font-weight: 400; color: var(--th-dim); }
  .th-tools {
    grid-row: 1; justify-self: end; align-self: center; z-index: 1;
    display: flex; flex-wrap: wrap; align-items: center; gap: .6em; margin-bottom: .8em;
  }
  .th-narrow .th-tools { grid-row: 2; justify-self: start; }
  .th-narrow .th-uptime-now { grid-row: 1; justify-self: end; }
  .th-narrow .th-h-note { display: block; margin: .3em 0 0; }
  /* Its tooltip may reach over the card below. */
  .th-box:hover { z-index: 3; }
  .th-ranges {
    display: inline-flex; gap: 2px; padding: 2px;
    border: 1px solid var(--th-line); border-radius: var(--th-round); background: var(--th-inset);
  }
  .th-root button.th-range-btn {
    padding: .2em .85em; border-radius: calc(var(--th-round) - 3px);
    color: var(--th-dim); font-weight: 600; transition: background .15s, color .15s;
  }
  .th-root button.th-range-btn:hover { color: var(--th-text); }
  .th-root button.th-range-btn.th-active {
    background: var(--th-card); color: var(--th-text);
    box-shadow: 0 0 0 1px var(--th-line), 0 1px 2px rgba(0,0,0,.12);
  }
  .th-root button.th-reset-zoom { color: var(--th-link); font-weight: 600; }
  .th-root button.th-reset-zoom:hover { text-decoration: underline; }
  .th-uptime-now { align-self: start; color: var(--th-ink); font-size: 1.15em; font-weight: 700; }
  .th-plot { position: relative; height: 9.5em; cursor: crosshair; }
  .th-plot-main { height: 18.5em; }
  .th-plot-main.th-with-fan { height: 24em; }
  /* Sideways a finger reads the chart, up and down it scrolls the page. */
  .th-plot canvas {
    position: absolute; left: 0; top: 0; width: 100%; height: 100%;
    display: block; touch-action: pan-y pinch-zoom;
  }
  .th-legend { display: flex; flex-wrap: wrap; align-items: center; gap: .1em; margin: .5em 0 0 -.6em; }
  .th-root button.th-legend-item {
    display: inline-flex; align-items: center; gap: .5em; padding: .2em .65em;
    border-radius: 99px; color: var(--th-text); transition: background .15s, opacity .15s;
  }
  .th-root button.th-legend-item:hover { background: var(--th-wash); }
  .th-root button.th-legend-item.th-hidden { opacity: .45; }
  .th-legend-dot {
    flex: none; width: .7em; height: .7em; border-radius: 50%; background: var(--th-mark);
  }
  .th-hidden .th-legend-dot { background: none; box-shadow: inset 0 0 0 2px var(--th-mark); }
  .th-hint { margin-left: auto; padding-left: .6em; color: var(--th-dim); }
  .th-hint-touch { display: none; }
  .th-long-note { margin-top: .6em; color: var(--th-dim); }
  .th-long-note:empty { display: none; }
  .th-long-note strong { color: var(--th-text); font-weight: 600; }
  .th-tooltip {
    position: absolute; left: 0; top: 0; z-index: 5; display: none; pointer-events: none;
    padding: .55em .8em; border: 1px solid var(--th-line); border-radius: var(--th-round);
    background: var(--th-pop); color: var(--th-text); box-shadow: 0 8px 26px rgba(0,0,0,.3);
    line-height: 1.6; white-space: nowrap;
  }
  .th-tip-head { color: var(--th-dim); }
  .th-tip-rows {
    display: grid; grid-template-columns: auto auto 1fr; column-gap: .55em; align-items: center;
  }
  .th-tip-key { width: .85em; height: 3px; border-radius: 2px; }
  .th-tip-val { padding-left: .8em; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
  /* No pointer to hover with: the button is always there, or it is one that
     cannot be seen but still reacts to a tap. */
  @media (hover: none) {
    .th-root button.th-reset-minmax { opacity: .7; }
    .th-hint-mouse { display: none; }
    .th-hint-touch { display: inline; }
  }

  /* ── Fan control, events and settings ──────────────────────────────── */
  .th-panel > summary {
    display: flex; align-items: center; justify-content: space-between; gap: 1em;
    cursor: pointer; list-style: none; -webkit-user-select: none; user-select: none;
  }
  .th-panel > summary::-webkit-details-marker { display: none; }
  .th-panel > summary > h3 { margin: 0; padding: 0; border: 0; }
  .th-panel > summary::after {
    content: ""; flex: none; width: 7px; height: 7px; margin: -3px 4px 0 0;
    border: solid var(--th-dim); border-width: 0 2px 2px 0; border-radius: 1px;
    transform: rotate(45deg); transition: transform .2s;
  }
  .th-panel[open] > summary::after { transform: rotate(-135deg); margin-top: 4px; }
  .th-panel[open] > summary { margin-bottom: .9em; }
  .th-panel h4 { margin: 1.6em 0 .3em; }
  .th-panel input[type="number"] { width: 7em; }
  /* Several things side by side in one row of a form. */
  .th-row { display: flex; flex-wrap: wrap; align-items: center; gap: .6em; }
  .th-row > * { margin: 0; }
  .th-msg { color: var(--th-dim); }
  .th-msg:empty { display: none; }
  .th-lines { white-space: pre-line; }
  .th-version-stale { color: var(--th-warn); }
  .th-fan-slider { flex: 0 1 16em; min-width: 8em; accent-color: var(--th-accent); }
  .th-fan-pct { min-width: 3em; text-align: right; font-variant-numeric: tabular-nums; }
  .th-fan-mode { font-weight: 600; }
  .th-fan-manual { color: var(--th-warn); }
  .th-evt-head { display: flex; flex-wrap: wrap; align-items: center; gap: .6em 1.5em; margin-bottom: .6em; }
  .th-evt-note { flex: 1 1 20em; color: var(--th-dim); }
  .th-evt-body { max-height: 22em; overflow-y: auto; }
  .th-evt-row {
    display: flex; gap: 1em; align-items: baseline; padding: .4em 0;
    border-bottom: 1px solid var(--th-line);
  }
  .th-evt-row:last-child { border-bottom: 0; }
  .th-evt-ts { flex: none; min-width: 9em; color: var(--th-dim); font-variant-numeric: tabular-nums; }
  .th-evt-msg { min-width: 0; overflow-wrap: anywhere; }
  .th-evt-warn .th-evt-msg { color: var(--th-warn); }
  .th-evt-err  .th-evt-msg { color: var(--th-hot); font-weight: 600; }
  .th-evt-empty { color: var(--th-dim); }
  .th-evt-more { margin-top: .6em; }

  /* ── Model and firmware ────────────────────────────────────────────── */
  .th-device { color: var(--th-dim); font-size: .92em; line-height: 1.7; text-align: center; overflow-wrap: anywhere; }
  .th-dev-model { color: var(--th-text); font-weight: 600; }
  .th-dev-part + .th-dev-part::before { content: "·"; margin: 0 .55em; }

  @media (prefers-reduced-motion: reduce) {
    .th-root * { transition: none !important; }
  }
`;

// ── What the active theme looks like ──────────────────────────────────────
// The charts are drawn by hand, and a drawing has no class a theme could
// style. So the theme is measured instead: a real LuCI card with a real
// progress bar in it is put on the page for a moment, out of sight, and what
// the browser says it would paint is what gets used. That works with any
// theme, including the many that share no colour names with the others.
//
// The operating system is not asked. Whether it prefers dark says nothing
// about the theme: on one that is only ever light, going by it printed white
// names on white cards.
//
// The lines need eight colours that stay apart from each other, which is more
// than a theme has to give. They are fixed, one set for light and one for dark
// cards, in an order that leaves neighbours distinguishable for colour-blind
// eyes too.
const LINES = {
  light: ['#257de0','#008a17','#ee7fac','#f2a600','#00b894','#f47230','#6a4ce2','#ec4647'],
  dark:  ['#338ced','#0aac23','#e24d8b','#d28e05','#00a888','#e76624','#9887ef','#eb6263']
};
// What readTheme() found, as [ r, g, b ]. The charts look here on every draw.
const LOOK = {};

// Any colour a stylesheet can hold, as [ r, g, b, alpha ]; null for none. The
// browser does the reading: next to rgb() there are lab(), oklch() and
// color(), and themes do use them.
let _dab = null;
function parseColor(css) {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(css || '');
  if (m) return [ +m[1], +m[2], +m[3], m[4] == null ? 1 : m[4] / (m[5] ? 100 : 1) ];
  if (!css || css === 'none') return null;
  try {
    if (!_dab) {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      _dab = c.getContext('2d');
    }
    // Something that is no colour at all leaves the previous one in place.
    _dab.fillStyle = '#010203'; _dab.fillStyle = css;
    if (_dab.fillStyle === '#010203') return null;
    _dab.clearRect(0, 0, 1, 1); _dab.fillRect(0, 0, 1, 1);
    const p = _dab.getImageData(0, 0, 1, 1).data;
    return [ p[0], p[1], p[2], p[3] / 255 ];
  } catch (e) { return null; }
}

// f parts of a and the rest b.
function mix(a, b, f) { return [0,1,2].map(i => Math.round(a[i] * f + b[i] * (1 - f))); }
function over(top, under) { return top ? mix(top, under, top[3] == null ? 1 : top[3]) : under; }
function paint(c, alpha) {
  return alpha == null ? 'rgb(' + c.slice(0, 3).join(',') + ')'
                       : 'rgba(' + c.slice(0, 3).join(',') + ',' + alpha + ')';
}
function luminance(c) {
  const f = c.slice(0, 3).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// Moved towards the text colour until it can be read. A colour chosen for a
// bar can be too pale for digits.
function readable(c, card, text, ratio) {
  for (let f = 1; f > 0; f -= 0.1) {
    const m = mix(c, text, f);
    if (contrast(m, card) >= ratio) return m;
  }
  return text;
}
function fromHex(h) { return [1,3,5].map(i => parseInt(h.slice(i, i + 2), 16)); }

function readTheme(root, host) {
  const fill = E('div', { style: 'width:100%;transition:none' });
  const bar  = E('div', { class: 'cbi-progressbar' }, [ fill ]);
  const push = E('button', { type: 'button', class: 'btn cbi-button', style: 'transition:none' }, 'x');
  const card = E('div', { class: 'cbi-section',
    style: 'position:absolute;left:0;top:0;width:200px;visibility:hidden;transition:none' }, [ bar, push ]);
  host.appendChild(card);
  const cs = window.getComputedStyle(card), fs = window.getComputedStyle(fill), ts = window.getComputedStyle(bar);
  const px = v => parseFloat(v) || 0;

  // The page behind the card: whatever its ancestors paint, bottom to top.
  let page = [255, 255, 255];
  const above = [];
  for (let el = host; el && el.nodeType === 1; el = el.parentElement) above.unshift(el);
  above.forEach(el => { page = over(parseColor(window.getComputedStyle(el).backgroundColor), page); });

  const own  = parseColor(cs.backgroundColor);
  const face = over(own, page);
  const text = over(parseColor(cs.color) || [34, 34, 34], face);
  const dark = luminance(face) < luminance(text);
  const at   = f => mix(text, face, f);

  // A theme may give its bar a flat colour or a gradient. Of a gradient, the
  // end that stands out more.
  const flat  = parseColor(fs.backgroundColor);
  const image = (fs.backgroundImage && fs.backgroundImage !== 'none') ? fs.backgroundImage : '';
  const lines = LINES[dark ? 'dark' : 'light'].map(fromHex);
  const accent = (image.match(/[a-z]+\([^()]*\)|#[0-9a-f]{3,8}/gi) || []).map(parseColor).concat([ flat ])
    .filter(c => c && c[3] > 0.5)
    .sort((a, b) => contrast(b, face) - contrast(a, face))[0] || lines[0];

  // Amber and red mean something here, so they come from the theme only where
  // it has its own for that.
  const named = (name, or) => {
    fill.style.color = 'var(--' + name + '-color-high, transparent)';
    const c = parseColor(fs.color);
    return readable(c && c[3] ? over(c, face) : fromHex(or), face, text, 3);
  };

  const edge = px(cs.borderTopWidth) ? over(parseColor(cs.borderTopColor), face) : at(0.18);
  const bare = !px(cs.borderTopWidth) && cs.boxShadow === 'none' && !(own && own[3] > 0.02);
  const radius = bare ? 6 : Math.min(16, px(cs.borderTopLeftRadius));
  const track = parseColor(ts.backgroundColor);

  Object.assign(LOOK, {
    dark: dark, card: face, text: text, accent: accent,
    dim: readable(at(0.7), face, text, 4.5),
    warn: named('warn', dark ? '#d29922' : '#9a6700'),
    hot:  named('error', dark ? '#f0716b' : '#c62828'),
    lines: lines, fans: [ at(0.62), at(0.4) ],
    cache: mix(lines[6], face, 0.6),          // memory used as cache, beside memory used
    font: cs.fontFamily || 'sans-serif', size: px(cs.fontSize) || 13
  });

  const set = {
    text: paint(text), dim: paint(LOOK.dim), line: paint(edge), card: paint(face), pop: paint(at(0.03)),
    inset: paint(at(0.06)), wash: paint(at(0.09)),
    track: paint(track && track[3] > 0.5 && contrast(track, face) > 1.08 ? track : at(0.13)),
    accent: paint(accent), ink: paint(readable(accent, face, text, 3)), link: paint(readable(accent, face, text, 4.5)),
    button: window.getComputedStyle(push).color,
    bar: image || paint(accent), warn: paint(LOOK.warn), hot: paint(LOOK.hot), cool: paint(lines[0]),
    radius: radius + 'px', round: Math.round(radius * 0.8) + 'px',
    gap: Math.max(12, Math.min(20, px(cs.marginBottom) || 16)) + 'px'
  };
  lines.forEach((c, i) => { set['s' + i] = paint(c); });
  LOOK.fans.forEach((c, i) => { set['f' + i] = paint(c); });
  set.sc = paint(LOOK.cache);
  Object.keys(set).forEach(k => root.style.setProperty('--th-' + k, set[k]));
  root.classList.toggle('th-bare', bare);
  card.remove();
}

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// ── What the sensor names actually mean ───────────────────────────────────
// Sensor names come straight from the kernel — /sys/class/thermal/*/type, or
// an hwmon tempN_label — so they are whatever the board's device tree calls
// them. "Tunnel Offload Temp" is a perfectly good name once you know the SoC
// has a tunnel offload coprocessor, and completely opaque until then.
//
// Matched on a NORMALISED name (lower-cased, "temp"/"temperature" and every
// non-alphanumeric removed), so "Tunnel Offload Temp", "tops_thermal" and
// "TOPS-0" all land on the same entry. First match wins, so the more specific
// patterns are listed first — "cpucluster" has to be tested before "cpu".
//
// Nothing here is guessed at runtime: an unrecognised sensor gets no hint at
// all rather than a plausible-sounding wrong one. Being silent about a name
// is much cheaper than teaching somebody something untrue about their router.
const SENSOR_HINTS = [
  [/cpu(cluster|1|b)/,        'Second thermal sensor in the same CPU cluster, at the other end of the block. It should track the CPU reading closely — a persistent gap between the two means load sitting on one end of the cluster.'],
  [/^cpu|cpu0|cpua|cputop/,   'The main application cores. On most routers this is the hottest sensor and the one the fan curve follows.'],
  [/eth2p5g|25g/,             'The 2.5 Gb Ethernet PHY. It draws power whenever a 2.5 G link is up, before any traffic moves, and climbs further under sustained multi-gig transfer.'],
  [/tops|tunneloffload/,      'The tunnel offload coprocessor — it handles VPN and tunnelling protocols (WireGuard, OpenVPN DCO, IPsec, GRE, L2TP) in hardware instead of on the CPU. This is the sensor that responds to VPN throughput.'],
  [/ethwarp|wed|ethernetswitch/, 'The Wi-Fi-to-Ethernet offload engine and the built-in switch block — the part that moves packets between the radios and the wired ports without waking the CPU. Rises when wireless clients are busy.'],
  [/wcss|wifi|phy\d|radio/,   'A Wi-Fi radio. Warms with airtime rather than with throughput, so a busy 2.4 GHz band can outrun a fast but idle 6 GHz one.'],
  [/nss/,                     'The network subsystem cores that handle packet forwarding in hardware, off the main CPU.'],
  [/ddr|dram|memory/,         'The memory controller or the DRAM itself.']
];

// The explanation for a sensor name, or '' when there is nothing honest to say.
function sensorHint(name) {
  const k = String(name || '')
    .toLowerCase()
    .replace(/temperature|temp/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (!k) return '';
  for (let i = 0; i < SENSOR_HINTS.length; i++)
    if (SENSOR_HINTS[i][0].test(k)) return _(SENSOR_HINTS[i][1]);
  return '';
}
// CPU and memory: the field in the payload's sys_now, the column in its
// sys_history, the names on the card and in the chart, and the line colour.
// None of the colours the first five sensors have, or directly under the
// temperature chart they would read as three more of them. `over` is the series
// the space is shaded down to.
const SYSTEM = [
  { key: 'cpu',        col: 'c', card: _('CPU usage'),   name: _('CPU'),         ink: 5 },
  { key: 'mem',        col: 'm', card: _('RAM used'),    name: _('RAM'),         ink: 6 },
  { key: 'mem_cached', col: 'k', card: _('RAM + cache'), name: _('RAM + cache'), ink: 'c', over: 1 }
];

// Thresholds are configurable (uci: temp_history.main.warn_temp / crit_temp)
// and arrive with the full payload. Mutable module state rather than consts,
// because makeChart() closes over them and must see edits without a reload.
// The values here are only the pre-first-payload defaults.
const TH = { warn: 65, crit: 80 };

// RPM: -1 from the collector means "no tachometer / unreadable" and arrives
// as null. 0 is a REAL reading meaning the fan has stopped, so it must render
// as "0 rpm" and never as "—".
function fmtRpm(v) {
  if (v == null) return '—';
  const n = parseInt(v, 10);
  if (isNaN(n) || n < 0) return '—';
  return n + ' rpm';
}
// The page title's thermometer. Inline rather than a file under
// luci-static: it is eleven elements, it takes the theme's colour through
// currentColor, and an installed .svg is one more path to keep in step with
// the package (this app already had to delete a stale one on upgrade).
// innerHTML rather than E(), because E() builds HTML elements and SVG needs
// its own namespace.
function titleIcon() {
  const span = E('span', { class:'th-title-icon', 'aria-hidden':'true' });
  span.innerHTML =
    '<svg viewBox="6.6 1 15.6 22" height="1.15em" width="0.82em" fill="none" ' +
    'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M14.5 14.4V4.6a2.5 2.5 0 0 0-5 0v9.8a4.6 4.6 0 1 0 5 0z"/>' +
    '<path d="M12 8.6v6.2"/>' +
    '<circle cx="12" cy="17.7" r="2.1" fill="currentColor" stroke="none"/>' +
    '<path d="M17.6 5.6h3.6M17.6 9h2.4M17.6 12.4h3.6" opacity="0.55"/>' +
    '</svg>';
  return span;
}

function pageTitle(text) {
  return E('h2', { class:'th-title' }, [ titleIcon(), E('span', {}, [ text ]) ]);
}

// 0 is a real, meaningful percentage — an idle CPU — so only null and a
// negative sentinel become the em dash.
function fmtPct(v) {
  const n = parseFloat(v);
  return n >= 0 ? n.toFixed(1) + '%' : '—';
}
// NEVER hand E() a null child.
//
// LuCI's dom.append() walks a child array and text-nodes anything that is not
// a DOM element. Current master guards that with `children[i] !== null`, but
// the LuCI shipped on 21.02 (and on the 24.x build here) tests `children`
// — the array itself — so a null entry falls through to
// createTextNode('' + null) and the word "null" is painted onto the page.
// Leaning on the master behaviour printed three literal "null"s on
// passively cooled hardware, on a real router. Filter instead: correct on every LuCI version.
//
// AND NEVER HAND E() A BARE STRING THAT IS NOT A LITERAL.
//
// E('span', {}, text) assigns text to innerHTML, on every LuCI version, so
// whatever is in it is parsed as markup. Sensor and fan names, event messages
// and firmware strings all come from the router and some of them from other
// devices on the network. E('span', {}, [ text ]) makes a text node instead.
function kids(arr) { return arr.filter(c => c != null && c !== false); }

// The collector runs every 15 minutes. Two intervals plus a margin means a
// single missed run — a slow boot, a busy router — never raises the alarm,
// while a cron that has actually stopped is reported within about 40 minutes.
const CGI_URL = '/cgi-bin/get-temp-history.cgi';
const COLLECT_INTERVAL = 900;
const STALE_AFTER = COLLECT_INTERVAL * 2.5;

// Uptime as "12d 4h 7m". Shared by the chart tooltip and the line above it,
// so the two cannot drift into disagreeing about the same number.
function fmtUptimeLong(secs) {
  const s = Math.max(0, Math.floor(Number(secs) || 0));
  const days = Math.floor(s / 86400),
        hrs  = Math.floor((s % 86400) / 3600),
        mins = Math.floor((s % 3600) / 60);
  if (days > 0) return days + 'd ' + hrs + 'h ' + mins + 'm';
  if (hrs  > 0) return hrs + 'h ' + mins + 'm';
  return mins + 'm';
}

function fmtAge(secs) {
  const of = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  if (secs < 5400)   return of(Math.round(secs / 60), _('minute'), _('minutes'));
  if (secs < 172800) return of(Math.round(secs / 3600), _('hour'), _('hours'));
  return of(Math.round(secs / 86400), _('day'), _('days'));
}

function fmtDT(ts) {
  if (!ts) return '—';
  const d = new Date(ts * 1000);
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + hhmm(d);
}
function fmtDay(ts) {
  const d = new Date(ts * 1000);
  return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}
// An event can be months old, so its year is named as soon as it is not this one.
function fmtEventTime(ts) {
  const d = new Date(ts * 1000);
  return DAYS[d.getDay()] + ' ' + fmtDT(ts).replace(/ (?=\d\d:)/,
    d.getFullYear() === new Date().getFullYear() ? ' ' : ' ' + d.getFullYear() + ' ');
}
// max_rows as the page names it: 2880 rows, 96 a day, are "30d".
function fmtSpan(rows) {
  const h = rows / 4;
  return h < 48 ? Math.round(h) + 'h' : Math.round(h / 24) + 'd';
}
// null/undefined render as an em dash — the CGI sends null (not 0) for a
// sensor with no min/max record yet, e.g. just after a reset.
function toDisp(v) { return v != null ? parseFloat(v).toFixed(1) : '—'; }

// ── Time axis ─────────────────────────────────────────────────────────────

// First index whose time is not before t.
function indexFrom(times, t) {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (times[m] < t) lo = m + 1; else hi = m;
  }
  return lo;
}

function hhmm(d) {
  return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
}

// Round moments for the labels under a chart, in the browser's own time zone.
// `room` is how many of them fit side by side.
//
// Built from calendar fields rather than by adding up seconds, so midnight is
// still midnight after a daylight-saving change, and a month is a month.
function timeTicks(a, b, room) {
  const span = b - a, out = [], from = new Date(a * 1000);
  const y = from.getFullYear(), m = from.getMonth(), d = from.getDate();
  // Adds one label; false once the end is reached.
  const add = (date, top, sub) => {
    const t = date.getTime() / 1000;
    if (t > b) return false;
    if (t >= a) out.push({ t: t, top: top, sub: sub });
    return true;
  };

  const sec = [300,900,1800,3600,7200,10800,21600,43200].find(s => span / s <= room);
  if (sec) {
    // The date once, and again whenever it changes.
    let shown = '';
    for (let k = 0; ; k++) {
      const x = new Date(y, m, d, 0, 0, k * sec);
      const day = x.getDate() + ' ' + MONTHS[x.getMonth()];
      if (!add(x, hhmm(x), day === shown ? '' : day)) return out;
      if (out.length) shown = day;
    }
  }

  const days = [1,2,3,5,7,14].find(n => span / (n * 86400) <= room);
  if (days) {
    // Counted from a fixed day (a Monday), so the labels keep their dates as
    // the window slides along instead of all moving on every refresh.
    const n = Math.floor(Date.UTC(y, m, d) / 864e5) + 3;
    for (let k = (days - n % days) % days; ; k += days) {
      const x = new Date(y, m, d + k);
      if (!add(x, x.getDate() + ' ' + MONTHS[x.getMonth()],
               days < 3 ? DAYS[x.getDay()] : '')) return out;
    }
  }

  const months = [1,2,3,6].find(n => span / (n * 2629800) <= room) || 12;
  for (let k = -(m % months); ; k += months) {
    const x = new Date(y, m + k, 1);
    if (!add(x, MONTHS[x.getMonth()],
             (!out.length || x.getMonth() === 0) ? String(x.getFullYear()) : '')) return out;
  }
}

// A step of 1, 2 or 5 times a power of ten that covers `range` in n lines.
function niceStep(range, n) {
  const p = Math.pow(10, Math.floor(Math.log10(range / n)));
  const f = range / n / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

// ── The stretch of time on screen ─────────────────────────────────────────
// One object shared by all the charts, which is what keeps them lined up:
// "was it hot because it was busy" is only answered by looking straight down
// from one chart to the next, and only if both show the same moments.
//
//   last(secs)   the most recent part, sliding along as readings arrive;
//                0 for everything there is
//   pick(a, b)   a dragged range, which stays where it was put
//   point(t)     the moment under the pointer, marked on every chart;
//                null for none
function makeTimeWindow() {
  const charts = [];
  let t0 = 0, t1 = 1, span = 0, picked = null, hook = null;

  const refresh = () => {
    charts.forEach(c => c.redraw());
    if (hook) hook();
  };
  return {
    join(c)  { if (charts.indexOf(c) < 0) charts.push(c); },
    leave(c) { const i = charts.indexOf(c); if (i >= 0) charts.splice(i, 1); },
    onChange(fn) { hook = fn; },
    refresh,
    // The whole of what has been recorded.
    extent(a, b) {
      if (a === t0 && b === t1) return;
      t0 = a; t1 = Math.max(b, a + 1);
      // A dragged range whose readings have since been trimmed away.
      if (picked && picked[1] <= t0) picked = null;
      refresh();
    },
    range() {
      if (picked) return picked;
      return [ span ? Math.max(t0, t1 - span) : t0, t1 ];
    },
    last(secs) { span = secs; picked = null; refresh(); },
    pick(a, b) { picked = [ a, b ]; refresh(); },
    point(t)   { charts.forEach(c => c.pointed(t)); },
    picked()   { return !!picked; },
    // What last() was given, or null while a dragged range is showing.
    span()     { return picked ? null : span; }
  };
}

// ── Charts ────────────────────────────────────────────────────────────────
// One implementation for all three. They differ in the vertical scale, in how
// a value reads in the tooltip and in what is drawn behind the lines. The time
// axis, the pointer and the gaps have to behave exactly alike, and as three
// copies they did not.
//
// box is the element the chart fills. update(times, series, view):
//   times    one epoch per reading, ascending
//   series   { label, ink, data, fan, hidden, lo, hi, over }
//            ink is an index into the line colours. null in data is "no
//            reading" and breaks the line; 0 is a value. lo and hi shade the
//            space between them behind the line, over the space down to the
//            series with that index. fan puts it into the strip below.
//   view     { win,     the time window to follow
//              breaks,  { index: [from, to] } where nothing connects a reading
//                       to the one before it; true instead of the pair when
//                       there is nothing to say about the hole
//              marks,   epochs to mark with a dashed line
//              title }  (first, last) index -> heading of the tooltip
//            Left out, the previous view stays.
//
// opts
//   name             what it shows, for those who cannot see it
//   scale(lo, hi)    -> { min, max, ticks:[ { v, text } ] }; null, null when
//                    nothing is in view
//   text(series, value, lo, hi) -> as the tooltip shows it
//   lines()          -> [ { v, ink, text } ] thresholds
//   ink(series)      -> its colour as [ r, g, b ], when it is not a line colour
//   whole            draw every reading, however close together
//
// The same margins on every chart, or one moment would sit at a different
// place on each of them.
const EDGE = { top: 10, right: 6, left: 40 };
// The strip under the temperatures that belongs to the fan: its height, and
// the space above it. In the plot itself its line ran through all the others,
// against a second scale that had nothing to do with the first.
const STRIP = 44, STRIP_GAP = 26;
// Readings nearer to each other than this many pixels are a scribble, not a
// line. They are joined the way the router joins the older ones, the highest
// standing for all of them, and zooming in brings the single ones back.
const CLOSE = 4;
const JOINED = [ 0.5, 1, 2, 3, 4, 6, 8, 12, 24, 48, 168 ].map(h => h * 3600);

function makeTimeChart(box, opts) {
  const canvas = E('canvas', { role: 'img', 'aria-label': opts.name }), tip = E('div', { class: 'th-tooltip' });
  const ctx = canvas.getContext('2d');
  let _times = [], _series = [];
  let _view = { win: null, breaks: {}, marks: [], title: null };
  let _g = null;                       // geometry of the last draw
  let _now = null;                     // what it drew, see gather()
  let _drag = null;                    // { from, to } in px while selecting
  let _point = null;                   // the moment the crosshair is on
  let _only = null;                    // label of the one line that stands out
  // rAF coalescing: pointermove fires far faster than the display refreshes,
  // and a full redraw is ~450 points × N series. Without this the chart was
  // repainting dozens of times per frame while the pointer moved across it.
  let _rafId = null;
  box.appendChild(canvas);
  box.appendChild(tip);

  function resize() {
    const r = box.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width  = Math.max(1, Math.round(r.width  * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function redraw() {
    if (_rafId !== null) return;
    _rafId = requestAnimationFrame(() => { _rafId = null; draw(); });
  }

  function inkOf(s) {
    return (opts.ink && opts.ink(s)) ||
      (s.fan ? LOOK.fans[s.ink % LOOK.fans.length] : LOOK.lines[s.ink % LOOK.lines.length]);
  }
  function strength(s) { return _only !== null && s.label !== _only ? 0.18 : 1; }

  // The points to draw: { t, at, breaks, first, last, v }. at holds the first
  // and last reading each of them stands for, v the values of every series,
  // first and last the points that are inside the window. There is one more
  // beyond either end, so the lines run to the edge of the plot rather than
  // stopping short of it.
  function gather(a, b, pw) {
    const near = CLOSE * (b - a) / pw;
    const cell = opts.whole || near <= COLLECT_INTERVAL ? 0 : JOINED.find(s => s >= near) || JOINED[JOINED.length-1];
    const i0 = Math.max(0, indexFrom(_times, a) - 1), i1 = Math.min(_times.length - 1, indexFrom(_times, b + 1));
    const p = { t: [], at: [], breaks: {}, first: 0, last: 0, v: [] };
    for (let i = i0; i <= i1; i++) {
      const k = p.at.length - 1, hole = _view.breaks[i];
      if (k >= 0 && cell && !hole && Math.floor(_times[i] / cell) === Math.floor(p.t[k] / cell)) {
        p.at[k][1] = i; p.t[k] = _times[i];
        continue;
      }
      if (hole) p.breaks[k + 1] = hole;
      p.at.push([ i, i ]); p.t.push(_times[i]);
    }
    // In the middle of what they stand for. At the end of it, the first reading
    // of a new stretch was right beside the one before, and every line ended
    // in a vertical stroke.
    p.at.forEach((r, k) => { p.t[k] = (_times[r[0]] + _times[r[1]]) / 2; });
    p.first = indexFrom(p.t, a);
    p.last  = indexFrom(p.t, b + 1) - 1;
    // Of daily averages the average; a peak must not get lost anywhere else.
    const join = (list, how) => !list ? null : p.at.map(r => {
      let v = null, sum = 0, n = 0;
      for (let i = r[0]; i <= r[1]; i++) {
        const x = list[i];
        if (x == null) continue;
        v = v === null ? x : how === 'lo' ? Math.min(v, x) : Math.max(v, x);
        sum += x; n++;
      }
      return n && how === 'avg' ? sum / n : v;
    });
    p.v = _series.map(s => ({ data: join(s.data, s.lo ? 'avg' : 'hi'), lo: join(s.lo, 'lo'), hi: join(s.hi, 'hi') }));
    return p;
  }

  // Calls fn(from, to) for every unbroken run of points.
  function runs(data, fn) {
    let s = -1;
    for (let i = 0; i < data.length; i++) {
      const has = data[i] != null;
      if (s >= 0 && (!has || _now.breaks[i])) { fn(s, i - 1); s = -1; }
      if (has && s < 0) s = i;
    }
    if (s >= 0) fn(s, data.length - 1);
  }

  // The space between two edges, for every run. low gives the y of the lower
  // one, or is a y itself.
  function shade(data, high, low, fill) {
    const lowAt = typeof low === 'function' ? low : () => low;
    ctx.beginPath();
    runs(data, (i0, i1) => {
      for (let i = i0; i <= i1; i++) ctx[i === i0 ? 'moveTo' : 'lineTo'](_g.toX(_now.t[i]), high(i));
      for (let i = i1; i >= i0; i--) ctx.lineTo(_g.toX(_now.t[i]), lowAt(i));
      ctx.closePath();
    });
    ctx.fillStyle = fill; ctx.fill();
  }

  function stroke(data, toY, ink, width) {
    ctx.beginPath();
    runs(data, (i0, i1) => {
      ctx.moveTo(_g.toX(_now.t[i0]), toY(data[i0]));
      for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(_g.toX(_now.t[i]), toY(data[i]));
      // A single point between two holes is no line at all.
      if (i0 === i1) ctx.lineTo(_g.toX(_now.t[i0]) + 1.5, toY(data[i0]));
    });
    ctx.strokeStyle = paint(ink); ctx.lineWidth = width; ctx.stroke();
  }

  // Set off from whatever it sits on by a ring in the colour of the card.
  function dot(x, y, ink, r) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = paint(LOOK.card); ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = paint(ink); ctx.fill();
  }

  function rule(x0, y0, x1, y1) {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1, W = canvas.width / dpr, H = canvas.height / dpr;
    ctx.clearRect(0, 0, W, H);
    _g = _now = null;
    if (!_times.length || !_series.length || !_view.win || !LOOK.text) return;

    const [a, b] = _view.win.range();
    const x0 = EDGE.left, pw = Math.max(1, W - EDGE.left - EDGE.right), x1 = x0 + pw;
    _now = gather(a, b, pw);
    const shown = _series.map((s, k) => ({ s: s, v: _now.v[k], ink: inkOf(s) })).filter(l => !l.s.hidden);
    const fans = shown.filter(l => l.s.fan), main = shown.filter(l => !l.s.fan);
    // The page's own lettering, a little smaller, and room for as many lines
    // of it as the dates need.
    const px = Math.max(10, Math.min(13, Math.round(LOOK.size * 0.85)));
    const dates = timeTicks(a, b, Math.max(2, Math.min(13, Math.round(pw / (px * 6)))));
    const y0 = EDGE.top, foot = H - 9 - Math.round(px * (dates.some(k => k.sub) ? 2.4 : 1.1));
    const ph = foot - y0 - (fans.length ? STRIP + STRIP_GAP : 0), y1 = y0 + ph;

    // Scaled to what is in view, so zooming into a quiet stretch fills the
    // plot with it.
    let lo = Infinity, hi = -Infinity, rpm = 0;
    shown.forEach(l => {
      const v = l.v;
      for (let i = _now.first; i <= _now.last; i++) {
        if (v.data[i] == null) continue;
        const low = v.lo && v.lo[i] != null ? v.lo[i] : v.data[i], high = v.hi && v.hi[i] != null ? v.hi[i] : v.data[i];
        if (l.s.fan) rpm = Math.max(rpm, high);
        else { lo = Math.min(lo, low); hi = Math.max(hi, high); }
      }
    });
    const y = (hi >= lo) ? opts.scale(lo, hi) : opts.scale(null, null);
    const rTop = Math.max(1, Math.ceil(rpm / 500)) * 500;
    const toX = t => x0 + (t - a) / (b - a) * pw;
    const toY = v => y0 + (1 - (v - y.min) / (y.max - y.min)) * ph;
    const toR = v => foot - v / rTop * STRIP;
    _g = { toX, y0, foot, shown, yOf: l => l.s.fan ? toR : toY };

    const grid = paint(LOOK.text, 0.1), dim = paint(LOOK.dim);
    ctx.font = px + 'px ' + LOOK.font;
    ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.textBaseline = 'alphabetic';

    ctx.textAlign = 'right'; ctx.strokeStyle = grid; ctx.fillStyle = dim;
    y.ticks.forEach(k => {
      const py = Math.round(toY(k.v)) + 0.5;
      rule(x0, py, x1, py);
      ctx.fillText(k.text, x0 - 7, py + px * 0.35);
    });
    if (fans.length) {
      [0, rTop].forEach(v => {
        const py = Math.round(toR(v)) + 0.5;
        rule(x0, py, x1, py);
        ctx.fillText(String(v), x0 - 7, py + px * 0.35);
      });
      ctx.textAlign = 'left';
      ctx.fillText(_('Fan, rpm'), x0, foot - STRIP - 6);
    }

    ctx.textAlign = 'center';
    dates.forEach(k => {
      const x = toX(k.t), half = ctx.measureText(k.top).width / 2;
      const tx = Math.max(half, Math.min(x, W - half));       // never half off the canvas
      ctx.strokeStyle = grid; rule(Math.round(x) + 0.5, foot, Math.round(x) + 0.5, foot + 4);
      ctx.fillStyle = dim;
      ctx.fillText(k.top, tx, foot + px + 7);
      if (k.sub) { ctx.globalAlpha = 0.75; ctx.fillText(k.sub, tx, foot + px * 2 + 9); ctx.globalAlpha = 1; }
    });

    const limits = (opts.lines ? opts.lines() : []).filter(l => l.v >= y.min && l.v <= y.max);
    ctx.save();
    ctx.setLineDash([6, 4]); ctx.lineCap = 'butt';
    limits.forEach(l => { ctx.strokeStyle = paint(l.ink, 0.75); rule(x0, toY(l.v), x1, toY(l.v)); });
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.rect(x0, 0, pw + 1, foot + 1); ctx.clip();

    fans.forEach(l => {
      ctx.globalAlpha = strength(l.s);
      shade(l.v.data, i => toR(l.v.data[i]), foot, paint(l.ink, 0.16));
      stroke(l.v.data, toR, l.ink, 1.5);
    });

    // Under one or two lines a wash gives the shape some body. Under five it
    // is mud.
    main.forEach(l => {
      const v = l.v.data, below = l.s.over == null ? null : _now.v[l.s.over].data;
      ctx.globalAlpha = strength(l.s);
      if (l.v.lo && l.v.hi)
        shade(v, i => toY(l.v.hi[i]), i => toY(l.v.lo[i]), paint(l.ink, main.length > 2 && _only !== l.s.label ? 0.09 : 0.24));
      else if (below)
        shade(v, i => toY(v[i]), i => toY(below[i] == null ? v[i] : below[i]), paint(l.ink, 0.22));
      else if (main.length < 3) {
        const g = ctx.createLinearGradient(0, y0, 0, y1);
        g.addColorStop(0, paint(l.ink, 0.24)); g.addColorStop(1, paint(l.ink, 0.02));
        shade(v, i => toY(v[i]), y1, g);
      }
    });
    main.forEach(l => {
      ctx.globalAlpha = strength(l.s);
      stroke(l.v.data, toY, l.ink, _only === l.s.label ? 2.5 : 1.8);
    });
    ctx.globalAlpha = 1;

    ctx.setLineDash([4, 4]); ctx.lineCap = 'butt'; ctx.lineWidth = 1; ctx.strokeStyle = paint(LOOK.hot, 0.8);
    _view.marks.forEach(t => { if (t >= a && t <= b) rule(toX(t), y0, toX(t), foot); });
    ctx.setLineDash([]);

    // On top of the lines and set off from them, or they would run through it.
    ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    limits.forEach(l => {
      ctx.strokeStyle = paint(LOOK.card, 0.85); ctx.fillStyle = paint(l.ink);
      ctx.strokeText(l.text, x0 + 4, toY(l.v) - 5);
      ctx.fillText(l.text, x0 + 4, toY(l.v) - 5);
    });

    if (_drag) {
      const d0 = Math.min(_drag.from, _drag.to), d1 = Math.max(_drag.from, _drag.to);
      ctx.fillStyle = paint(LOOK.accent, 0.14); ctx.fillRect(d0, y0, d1 - d0, foot - y0);
      ctx.strokeStyle = paint(LOOK.accent, 0.55); ctx.lineWidth = 1; ctx.strokeRect(d0, y0, d1 - d0, foot - y0);
    }
    ctx.restore();

    if (_point !== null) crosshair(nearest(_point));
  }

  function crosshair(i) {
    if (i === null) return;
    const x = _g.toX(_now.t[i]);
    ctx.strokeStyle = paint(LOOK.text, 0.35); ctx.lineWidth = 1;
    rule(Math.round(x) + 0.5, _g.y0, Math.round(x) + 0.5, _g.foot);
    _g.shown.forEach(l => { if (l.v.data[i] != null) dot(x, _g.yOf(l)(l.v.data[i]), l.ink, 3.5); });
  }

  // ── Pointer ─────────────────────────────────────────────────────────────
  // Pointer events rather than mouse events, so a finger works too. A mouse
  // drag selects a range to zoom into. A finger sliding along the chart reads
  // values, because on a phone that is the only way to: there is no hovering.
  // `touch-action: pan-y` in the stylesheet leaves vertical swipes to the
  // page, so the chart is never a trap while scrolling.

  function timeAt(clientX) {
    const r = canvas.getBoundingClientRect(), [a, b] = _view.win.range();
    const pw = r.width - EDGE.left - EDGE.right;
    const f = pw > 0 ? (clientX - r.left - EDGE.left) / pw : 0;
    return a + Math.max(0, Math.min(1, f)) * (b - a);
  }

  // The point nearest to a moment, or null when none is in view.
  function nearest(t) {
    if (!_now || _now.last < _now.first) return null;
    const ts = _now.t;
    let i = indexFrom(ts, t);
    if (i > 0 && (i >= ts.length || t - ts[i-1] <= ts[i] - t)) i--;
    return Math.max(_now.first, Math.min(_now.last, i));
  }

  function hide() {
    tip.style.display = 'none';
    if (_view.win) _view.win.point(null);
  }

  function showTip(e, head, rows) {
    tip.textContent = '';
    tip.appendChild(E('div', { class: 'th-tip-head' }, [ head ]));
    if (rows.length) tip.appendChild(E('div', { class: 'th-tip-rows' }, rows));
    tip.style.display = 'block';
    const r = box.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 16, y = e.clientY - h / 2;
    if (x + w > r.right) x = e.clientX - w - 16;
    // Above the finger rather than under it.
    if (e.pointerType === 'touch') { x = e.clientX - w / 2; y = e.clientY - h - 28; }
    // Inside the window, not inside the chart: the low ones are lower than a
    // tooltip is tall.
    x = Math.max(8, Math.min(x, window.innerWidth  - w - 8));
    y = Math.max(8, Math.min(y, window.innerHeight - h - 8));
    tip.style.left = Math.round(x - r.left) + 'px';
    tip.style.top  = Math.round(y - r.top)  + 'px';
  }

  function readAt(e) {
    const t = timeAt(e.clientX), [a, b] = _view.win.range();

    // In the middle of an outage: say so, instead of showing the nearest
    // reading as if it belonged there. It can be a day away.
    const hole = _view.breaks[indexFrom(_times, t)], near = (b - a) / 100;
    if (Array.isArray(hole) && t > hole[0] + near && t < hole[1] - near) {
      _view.win.point(null);
      showTip(e, fmtDT(hole[0]) + ' – ' + fmtDT(hole[1]), [ E('span', {}, [ _('nothing was recorded') ]) ]);
      return;
    }

    const i = nearest(t);
    if (i === null) { hide(); return; }
    _view.win.point(_now.t[i]);
    // Not deferred to the next frame like the drawing: it is cheap, and it
    // would lag behind the cursor.
    const rows = [], from = _now.at[i][0], to = _now.at[i][1];
    _g.shown.forEach(l => rows.push(
      E('span', { class: 'th-tip-key', style: 'background:' + paint(l.ink) }),
      E('span', {}, [ l.s.label ]),
      E('span', { class: 'th-tip-val' }, [
        opts.text(l.s, l.v.data[i], l.v.lo && l.v.lo[i], l.v.hi && l.v.hi[i]) ])));
    showTip(e, _view.title ? _view.title(from, to) : fmtDT(_times[to]), rows);
  }

  function clampPx(e) {
    const r = canvas.getBoundingClientRect();
    return Math.max(EDGE.left, Math.min(r.width - EDGE.right, e.clientX - r.left));
  }

  canvas.addEventListener('pointerdown', e => {
    if (!_times.length || !_view.win) return;
    if (e.pointerType === 'touch') { readAt(e); return; }
    if (e.button !== 0) return;
    _drag = { from: clampPx(e), to: clampPx(e), x: e.clientX };
    // Keeps the drag alive when the pointer leaves the chart on the way.
    if (canvas.setPointerCapture && e.pointerId != null)
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });

  canvas.addEventListener('pointermove', e => {
    if (!_times.length || !_view.win) return;
    if (_drag) {
      _drag.to = clampPx(e);
      hide();
      redraw();
      return;
    }
    readAt(e);
  });

  canvas.addEventListener('pointerup', e => {
    if (!_drag) return;
    const x0 = _drag.x;
    _drag = null;
    if (Math.abs(e.clientX - x0) > 12) {
      const t0 = timeAt(Math.min(x0, e.clientX)), t1 = timeAt(Math.max(x0, e.clientX));
      // Fewer than three readings is not a chart.
      if (indexFrom(_times, t1 + 1) - indexFrom(_times, t0) >= 3) { _view.win.pick(t0, t1); return; }
    }
    redraw();
  });

  canvas.addEventListener('pointercancel', () => { _drag = null; hide(); });
  canvas.addEventListener('pointerleave', e => {
    // Lifting a finger counts as leaving; what it was reading should stay.
    if (e.pointerType === 'touch') return;
    _drag = null;
    hide();
  });
  canvas.addEventListener('dblclick', () => { if (_view.win) _view.win.last(0); });

  // …until the next touch anywhere else.
  const elsewhere = e => {
    if (e.pointerType === 'touch' && e.target !== canvas && tip.style.display === 'block') hide();
  };
  document.addEventListener('pointerdown', elsewhere);

  const _ro = new ResizeObserver(() => { resize(); draw(); });
  _ro.observe(box);
  resize();

  const chart = {
    redraw,
    pointed(t) {
      if (t === _point) return;
      _point = t;
      redraw();
    },
    // Makes one line stand out from the rest; null for none.
    only(label) { if (label !== _only) { _only = label; redraw(); } },
    update(times, series, view) {
      _times = times || []; _series = series || [];
      if (view) {
        if (_view.win && _view.win !== view.win) _view.win.leave(chart);
        _view = Object.assign({ breaks: {}, marks: [], title: null }, view);
        _view.win.join(chart);
      }
      draw();
    },
    destroy() {
      if (_rafId !== null) { cancelAnimationFrame(_rafId); _rafId = null; }
      if (_view.win) _view.win.leave(chart);
      document.removeEventListener('pointerdown', elsewhere);
      _ro.disconnect();
    }
  };
  return chart;
}

// ── The three vertical scales ─────────────────────────────────────────────
function tempScale(lo, hi) {
  if (lo === null) { lo = 20; hi = 80; }
  // A threshold just above the readings is worth the room: it is what they
  // are being compared with.
  [TH.warn, TH.crit].forEach(t => { if (t >= lo && t <= hi + 5) hi = Math.max(hi, t + 2); });
  // The ends need not be labelled lines themselves, or a year between 39 and
  // 91 degrees would be drawn on a scale from 20 to 100.
  const step = Math.max(1, niceStep(Math.max(hi - lo, 8), 5)), q = Math.min(step, 5);
  const min = Math.max(0, Math.floor((lo - 1) / q) * q);
  const max = Math.ceil((hi + 1) / q) * q;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push({ v: v, text: v + '°' });
  return { min: min, max: max, ticks: ticks };
}

// Percentages, so the axis is pinned to 0-100. Autoscaling it would make a
// router idling at 3% look identical to one pinned at 100%, which is the
// opposite of what this chart is for.
function pctScale() {
  return { min: 0, max: 100, ticks: [0,25,50,75,100].map(v => ({ v: v, text: v + '%' })) };
}

function uptimeScale(lo, hi) {
  const H = 3600, D = 86400;
  const top = Math.max(hi || 0, H);
  const step = [900,1800,H,2*H,3*H,6*H,12*H,D,2*D,3*D,5*D,7*D,10*D,14*D,30*D,60*D,90*D,180*D]
    .find(s => top / s <= 3) || Math.ceil(top / (3 * 365 * D)) * 365 * D;
  const ticks = [];
  for (let v = 0; v < top + step; v += step)
    ticks.push({ v: v, text: v < H ? v/60 + 'm' : v < D ? +(v/H).toFixed(1) + 'h' : v/D + 'd' });
  return { min: 0, max: ticks[ticks.length-1].v, ticks: ticks };
}

// ── The daily summary ─────────────────────────────────────────────────────
// temp-daily.tsv:  day  key  name  min  max  mean  n
// See flush-temp-history.sh. The last column is missing in rows written before
// 1.2.0.
function parseDaily(text) {
  const rows = [];
  String(text || '').split('\n').forEach(line => {
    const f = line.split('\t');
    if (f.length < 6 || !/^\d{4}-\d\d-\d\d$/.test(f[0])) return;
    const lo = parseFloat(f[3]), hi = parseFloat(f[4]), avg = parseFloat(f[5]);
    if (isNaN(lo) || isNaN(hi) || isNaN(avg)) return;
    rows.push({ day: f[0], key: f[1], name: f[2], lo: lo, hi: hi, avg: avg,
                n: f.length > 6 ? parseInt(f[6], 10) || 0 : 0 });
  });
  return rows;
}

// One { avg, lo, hi } per name, each with a value for every day.
//
// Rows are matched by NAME first and only then by position. The file outlives
// the sensor list: after a sensor has been added, position 3 is a different
// one than it was last spring, while its name says what it is. The position
// covers the opposite case, a sensor that has since been given a better name.
function dailyColumns(rows, days, names, prefix) {
  const at = {};
  days.forEach((d, i) => { at[d] = i; });
  const cols = names.map(() => ({ avg: days.map(() => null), lo: days.map(() => null),
                                  hi: days.map(() => null), rank: [] }));
  rows.forEach(r => {
    if (r.key.slice(0, prefix.length) !== prefix || !/^\d+$/.test(r.key.slice(prefix.length))) return;
    const pos = parseInt(r.key.slice(prefix.length), 10) - 1;
    let i = (names[pos] === r.name) ? pos : names.indexOf(r.name), rank = 2;
    if (i < 0) { i = pos; rank = 1; }
    const c = cols[i], d = at[r.day];
    if (!c || (c.rank[d] || 0) >= rank) return;
    c.rank[d] = rank; c.avg[d] = r.avg; c.lo[d] = r.lo; c.hi[d] = r.hi;
  });
  return cols;
}

// ── The page's own parts ──────────────────────────────────────────────────
// "CPU Temp" is "CPU" on a page about temperatures, which leaves the room to
// the part of a name that tells it from the others. The whole name is in the
// tooltip. Unless two of them would then read the same.
function shortNames(names) {
  const cut = names.map(n => String(n).replace(/\s+temp(erature)?$/i, ''));
  return cut.every((n, i) => n && cut.indexOf(n) === i) ? cut : names;
}

// How many cards go side by side: as many as fit, but so that the rows come
// out even. Seven and one left over looks like a mistake.
function evenColumns(n, width, least, gap) {
  const most = Math.max(1, Math.floor((width + gap) / (least + gap)));
  return Math.ceil(n / Math.ceil(n / most));
}

// The last 24 hours of one reading as a line without axes. It fills the height
// with its own range, but with no less than `least`, or half a degree of noise
// would look like an event. Nor does it go below `floor`: a fan that stands
// still is a line along the bottom, not one through the middle.
function sparkline(times, data, now, least, floor) {
  const t0 = now - 86400, at = [];
  let lo = Infinity, hi = -Infinity;
  times.forEach((t, i) => {
    if (t < t0 || data[i] == null) return;
    at.push(i); lo = Math.min(lo, data[i]); hi = Math.max(hi, data[i]);
  });
  if (at.length < 2) return '';
  const span = Math.max(hi - lo, least), mid = (hi + lo + span) / 2;
  const top = floor == null ? mid : Math.max(mid, floor + span);
  const yOf = i => ((top - data[i]) / span * 100).toFixed(1);
  const far = (i, j) => times[j] - times[i] > STALE_AFTER;
  const d = at.map((i, k) => (k && !far(at[k-1], i) ? 'L' : 'M') +
    ((times[i] - t0) / 864).toFixed(1) + ' ' + yOf(i)).join('');
  const end = at[at.length-1];
  return '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '"/></svg>' +
    (now - times[end] < STALE_AFTER ? '<i style="top:' + yOf(end) + '%"></i>' : '');
}

// One reading: what it is, what it says now, its last 24 hours and its
// records. Sensors, fans, CPU and memory all use this one.
//
//   id, label, title, unit
//   ink       CSS colour of its line in the chart below
//   rows      which lines it has under the bar: hi, lo, av, md
//   reset     { title, run(button) }, or nothing to reset
//   over(on)  the pointer has come or gone
const RECORDS = { hi: [ '↑', _('highest') ], lo: [ '↓', _('lowest') ], av: [ '~', _('average') ],
                  md: [ '⚙\uFE0E', _('controlled by') ] };

function makeCard(o) {
  const num   = E('span', { class: 'th-val-num' }, '—');
  const val   = E('div', { class: 'th-val' }, [ num, E('span', { class: 'th-unit' }, [ o.unit ]) ]);
  const spark = E('div', { class: 'th-spark', title: _('The last 24 hours') });
  const fill  = E('div', { class: 'th-bar-fill', style: 'width:0%' });
  const rows  = {};
  o.rows.forEach(k => {
    const v = E('strong', {}, '—'), note = E('span', { class: 'th-stat-ts' });
    const word = RECORDS[k][1];
    rows[k] = { v: v, note: note, node: E('div', { class: 'th-stat th-' + k }, [
      E('span', { class: 'th-arrow-' + k, title: word, 'aria-label': word }, [ RECORDS[k][0] ]), v, note ]) };
  });
  let again = null;
  if (o.reset) {
    again = E('button', { type: 'button', class: 'th-plain th-reset-minmax',
                          title: o.reset.title, 'aria-label': o.reset.title }, '↺');
    again.addEventListener('click', () => o.reset.run(again));
  }
  const node = E('div', { class: 'cbi-section th-card', id: o.id, style: '--th-mark:' + o.ink }, kids([
    E('div', { class: 'th-label', title: o.title }, [ o.label ]),
    E('div', { class: 'th-now' }, [ val, spark ]),
    E('div', { class: 'th-bar' }, [ fill ]),
    E('div', { class: 'th-stats' }, o.rows.map(k => rows[k].node)),
    again
  ]));
  node.addEventListener('mouseenter', () => o.over(true));
  node.addEventListener('mouseleave', () => o.over(false));

  return {
    node: node,
    // text for the number, title for the exact one, part of 100 for the bar.
    now(text, title, part, state) {
      num.textContent = text;
      val.title = title;
      val.className = 'th-val' + (state === 'hot' ? ' th-c-hot' : state === 'warm' ? ' th-c-warn' : '');
      node.className = 'cbi-section th-card' + (state ? ' th-' + state : '');
      fill.style.width = Math.max(0, Math.min(100, part || 0)) + '%';
    },
    record(k, text, note, loud) {
      if (!rows[k]) return;
      rows[k].v.textContent = text;
      rows[k].note.textContent = rows[k].note.title = note;
      rows[k].node.classList.toggle('th-loud', !!loud);
    },
    trace(times, data, now, least, floor) { spark.innerHTML = sparkline(times, data, now, least, floor); }
  };
}

// The names under a chart. Real buttons, so they are reached with Tab and
// worked with Enter; what they stand for is said before what they do.
//
//   entries       { label, title, ink }
//   toggle(i)     show or hide it
//   over(i)       the pointer or the focus is on it; null when it has left
function makeLegend(entries, prefix, toggle, over) {
  const items = entries.map((e, i) => {
    const b = E('button', {
      type: 'button', class: 'th-plain th-legend-item', id: prefix + i, 'aria-pressed': 'true',
      style: '--th-mark:' + e.ink,
      title: (e.title ? e.title + '\n\n' : '') + _('Show or hide this line in the chart')
    }, [ E('span', { class: 'th-legend-dot' }), e.label ]);
    b.addEventListener('click', () => toggle(i));
    [ 'mouseenter', 'focus' ].forEach(t => b.addEventListener(t, () => over(i)));
    [ 'mouseleave', 'blur' ].forEach(t => b.addEventListener(t, () => over(null)));
    return b;
  });
  return {
    items: items,
    paint(series) {
      items.forEach((b, i) => {
        const off = !!(series[i] && series[i].hidden);
        b.classList.toggle('th-hidden', off);
        b.setAttribute('aria-pressed', off ? 'false' : 'true');
      });
    }
  };
}

function button(label, look, run) {
  const b = E('button', { type: 'button', class: 'btn cbi-button' + (look ? ' ' + look : '') }, [ label ]);
  if (run) b.addEventListener('click', () => run(b));
  return b;
}
const DO = 'cbi-button-action important', DANGER = 'cbi-button-negative important';

// Why something did not work, in words. A login that may only look is refused
// everything that changes something. (An upgrade is no reason: rpcd gives the
// open sessions the permissions of the new version when it reloads. Files
// copied over by hand are one, and there signing in again helps.)
const NOT_ALLOWED = _('this login is not allowed to do that. If it should be, sign out and in again.');
function denied(e) { return /access denied|permission denied|not permitted|-32002/i.test(String((e && e.message) || e)); }
function reason(e) {
  return denied(e) ? NOT_ALLOWED : String((e && e.message) || e || _('unknown error'));
}

// One row of a form, with LuCI's own classes, so every theme lays it out like
// the rest of its forms.
function formRow(title, field, about, forId) {
  const label = { class: 'cbi-value-title' };
  if (forId) label.for = forId;
  return E('div', { class: 'cbi-value' }, [
    E('label', label, [ title ]),
    E('div', { class: 'cbi-value-field' }, kids([
      E('div', { class: 'th-row' }, field),
      about ? (about.nodeType ? about : E('div', { class: 'cbi-value-description' }, [ about ])) : null
    ]))
  ]);
}

// A number with its unit. The id prefix keeps the labels' `for` attributes
// unique across the page.
function mkField(id, title, unit, value, min, max, about) {
  const input = E('input', {
    type: 'number', class: 'cbi-input-text', id: 'th-set-' + id,
    min: String(min), max: String(max), step: '1', value: String(value)
  });
  return { input: input, node: formRow(title, [ input, E('span', {}, [ unit ]) ], about, 'th-set-' + id) };
}

// A card that opens and closes, like the ones on the Overview page.
function makePanel(title, cls, children) {
  return E('details', { class: 'cbi-section th-panel ' + cls }, [
    E('summary', {}, [ E('h3', {}, [ title ]) ])
  ].concat(children));
}

// ── View ──────────────────────────────────────────────────────────────────
return view.extend({
  _root: null,
  _data: null,      // the last full payload
  _gotData: 0,      // when it, or the last live one, arrived
  _win: null,       // the stretch of time all three charts show
  _longWin: null,   // the same for the long-term view, which counts in days
  _long: null,      // the daily summary while the long-term view is open
  _chart: null, _sysChart: null, _uptimeChart: null,
  _series: [], _sysSeries: [], _labels: [],
  _cards: null,     // { temps, fans, sys }, see makeCard()
  _fanTop: [],      // { rpm, ts }: the highest on record of each fan
  _fanSeen: [],     // the highest known, which its bar is measured by
  _manual: null,    // { percent, until } while a manual speed is in force
  _legend: null, _sysLegend: null,
  _ranges: [],
  _statusEls: null, _ageEl: null, _bannerEl: null, _fanEls: null,
  _notice: null,    // how the last action went, see showBanner()
  _warnings: [],    // what is wrong with the data, see checkSchema()
  _flushBusy: false, _fanBusy: false,
  _pollFn: null,    // the poll callback itself — poll.remove() matches on it
  _wakeFn: null,    // the visibilitychange listener
  _themeObs: null, _sizeObs: null, _schemeMq: null, _schemeFn: null, _timers: [],
  _initRaf: null,
  _destroyed: false,

  fetchFull() {
    return request.get(CGI_URL, { timeout: 15000 })
      .then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); });
  },

  fetchLive() {
    return request.get(CGI_URL + '?live=1', { timeout: 6000 })
      .then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); });
  },

  // ── Mutating operations ────────────────────────────────────────────────
  // ubus first: luci.temp-status.flush / .reset are rpcd write methods, so
  // they run behind LuCI's session — the only authenticated path this package
  // has. The CGI equivalents are unauthenticated by construction and are
  // gated off automatically wherever either ubus object answers (see the
  // CGI's cgi_write=auto logic). mutate() below has the order they are tried.
  callFlush: rpc.declare({
    object: 'luci.temp-status',
    method: 'flush',
    expect: { '': {} }
  }),

  callReset: rpc.declare({
    object: 'luci.temp-status',
    method: 'reset',
    params: [ 'sensor' ],
    expect: { '': {} }
  }),

  // OpenWrt 21.02 has no ucode, so luci.temp-status never registers there.
  // luci.temp-history is an rpcd SHELL plugin providing the same two mutating
  // methods; rpcd has supported those since long before ucode, so it exists on
  // every version. Same LuCI session, same ACL — this is what makes 21.02
  // authenticated rather than falling through to the unauthenticated CGI.
  callFlushCompat: rpc.declare({
    object: 'luci.temp-history',
    method: 'flush',
    expect: { '': {} }
  }),

  callResetCompat: rpc.declare({
    object: 'luci.temp-history',
    method: 'reset',
    params: [ 'sensor' ],
    expect: { '': {} }
  }),

  // Its own method and its own cutoff file: `reset` is keyed by sensor index,
  // and a system column numbered 0 would silently share sensor 0.
  callResetSys: rpc.declare({
    object: 'luci.temp-status', method: 'resetSys',
    params: [ 'col' ], expect: { '': {} }
  }),
  callResetSysCompat: rpc.declare({
    object: 'luci.temp-history', method: 'resetSys',
    params: [ 'col' ], expect: { '': {} }
  }),

  callSetFan: rpc.declare({
    object: 'luci.temp-status', method: 'setFan',
    params: [ 'percent', 'minutes' ], expect: { '': {} }
  }),
  callAutoFan: rpc.declare({
    object: 'luci.temp-status', method: 'autoFan', expect: { '': {} }
  }),
  callSetFanCompat: rpc.declare({
    object: 'luci.temp-history', method: 'setFan',
    params: [ 'percent', 'minutes' ], expect: { '': {} }
  }),
  callAutoFanCompat: rpc.declare({
    object: 'luci.temp-history', method: 'autoFan', expect: { '': {} }
  }),

  // GL.iNet thermal setpoints. getSetpoints is a READ method, but it goes
  // through the same mutate() tier ladder as the writes rather than the CGI:
  // the CGI is unauthenticated, and the answer names the router's model and
  // firmware layout, which is not something to hand out unauthenticated for
  // the sake of saving one fork.
  callGetSetpoints: rpc.declare({
    object: 'luci.temp-status', method: 'getSetpoints', expect: { '': {} }
  }),
  callSetSetpoints: rpc.declare({
    object: 'luci.temp-status', method: 'setSetpoints',
    params: [ 'min', 'max' ], expect: { '': {} }
  }),
  callResetSetpoints: rpc.declare({
    object: 'luci.temp-status', method: 'resetSetpoints', expect: { '': {} }
  }),
  callGetSetpointsCompat: rpc.declare({
    object: 'luci.temp-history', method: 'getSetpoints', expect: { '': {} }
  }),
  callSetSetpointsCompat: rpc.declare({
    object: 'luci.temp-history', method: 'setSetpoints',
    params: [ 'min', 'max' ], expect: { '': {} }
  }),
  callResetSetpointsCompat: rpc.declare({
    object: 'luci.temp-history', method: 'resetSetpoints', expect: { '': {} }
  }),

  // Model and firmware. Read-only, but ubus rather than the CGI for the same
  // reason as the setpoints: /www/cgi-bin is unauthenticated, and a firmware
  // version is the first thing worth knowing if you are looking for a router
  // with a published CVE.
  callGetDevice: rpc.declare({
    object: 'luci.temp-status', method: 'getDevice', expect: { '': {} }
  }),
  callGetDeviceCompat: rpc.declare({
    object: 'luci.temp-history', method: 'getDevice', expect: { '': {} }
  }),

  // Logged thermal events. ubus-only, and for a stronger reason than the
  // others: this returns lines from the SYSTEM LOG, which is the one place on
  // a router where unrelated daemons write text nobody audited. Putting that
  // behind an unauthenticated CGI would be handing out a window into the whole
  // machine to anyone who can reach port 80.
  callGetEvents: rpc.declare({
    object: 'luci.temp-status', method: 'getEvents',
    params: [ 'limit' ], expect: { '': {} }
  }),
  callGetEventsCompat: rpc.declare({
    object: 'luci.temp-history', method: 'getEvents',
    params: [ 'limit' ], expect: { '': {} }
  }),

  // Start a fresh series. ubus-only: destructive and unauthenticated have no
  // business in the same endpoint.
  callResetHistory: rpc.declare({
    object: 'luci.temp-status', method: 'resetHistory',
    params: [ 'scope' ], expect: { '': {} }
  }),
  callResetHistoryCompat: rpc.declare({
    object: 'luci.temp-history', method: 'resetHistory',
    params: [ 'scope' ], expect: { '': {} }
  }),

  // Merges a backup the page has uploaded. Downloading one needs no method:
  // LuCI runs the helper itself and streams its output, see doBackup().
  callRestoreBackup: rpc.declare({
    object: 'luci.temp-status', method: 'restoreBackup', expect: { '': {} }
  }),
  callRestoreBackupCompat: rpc.declare({
    object: 'luci.temp-history', method: 'restoreBackup', expect: { '': {} }
  }),

  _useCompat:   false,
  _useCgiWrite: false,

  // The break-glass route, for flush and reset with rpcd dead. It carries no
  // credentials, because there is no way to: uhttpd forwards only a fixed list
  // of request headers to a CGI script, and LuCI's session cookie is limited
  // to /cgi-bin/luci, so neither a custom header nor the cookie would ever
  // reach it. The CGI checks that this is a POST from its own origin, and
  // refuses altogether while either ubus object answers.
  cgiMutation(query, timeout) {
    return request.request(CGI_URL + '?' + query, {
      method:  'POST',
      timeout: timeout || 10000
    }).then(r=>{
      // LuCI's Response.json() is SYNCHRONOUS — it is JSON.parse(this.text()),
      // returning a plain object and throwing on bad JSON. It is not a
      // promise, so it has no .catch(). Chaining .catch() onto it, which
      // threw TypeError on every call and made a completely successful flush
      // report "Flush failed" on any router using this fallback path.
      let body;
      try {
        body = r.json();
      } catch (e) {
        return { status: 'error', error: _('bad response from the server') + ' (HTTP ' + r.status + ')' };
      }
      if (!r.ok || (body && body.error))
        return { status: 'error', error: (body && body.error) || ('HTTP ' + r.status) };
      return body;
    });
  },

  // Three tiers, tried in order and remembered once one answers:
  //   1. luci.temp-status   — ucode plugin, 22.03+, authenticated
  //   2. luci.temp-history  — rpcd shell plugin, all versions, authenticated
  //   3. the CGI            — break-glass, unauthenticated, normally refused
  // Only a missing object moves down a tier. A method answering
  // {status:"error"} answered fine, and a login that may not do something may
  // not do it by another way either.
  mutate(kind, arg, timeout) {
    const query = (kind === 'flush')    ? 'flush=1'
                : (kind === 'resetSys') ? 'reset=sys'+encodeURIComponent(arg)
                :                         'reset='+encodeURIComponent(arg);

    // Fan control exists ONLY over ubus. There is deliberately no CGI verb
    // for it: the CGI is unauthenticated, and writing pwm_enable is not
    // something an unauthenticated endpoint should ever be able to do. The
    // setpoint methods are ubus-only for the same reason — they rewrite files
    // under /lib and /www.
    const primary = () => {
      switch (kind) {
        case 'flush':          return this.callFlush();
        case 'reset':          return this.callReset(arg);
        case 'resetSys':       return this.callResetSys(arg);
        case 'setFan':         return this.callSetFan(arg.percent, arg.minutes);
        case 'autoFan':        return this.callAutoFan();
        case 'getSetpoints':   return this.callGetSetpoints();
        case 'setSetpoints':   return this.callSetSetpoints(arg.min, arg.max);
        case 'resetSetpoints': return this.callResetSetpoints();
        case 'getDevice':      return this.callGetDevice();
        case 'getEvents':      return this.callGetEvents(arg || 60);
        case 'resetHistory':   return this.callResetHistory(arg);
        case 'restoreBackup':  return this.callRestoreBackup();
      }
    };
    const secondary = () => {
      switch (kind) {
        case 'flush':          return this.callFlushCompat();
        case 'reset':          return this.callResetCompat(arg);
        case 'resetSys':       return this.callResetSysCompat(arg);
        case 'setFan':         return this.callSetFanCompat(arg.percent, arg.minutes);
        case 'autoFan':        return this.callAutoFanCompat();
        case 'getSetpoints':   return this.callGetSetpointsCompat();
        case 'setSetpoints':   return this.callSetSetpointsCompat(arg.min, arg.max);
        case 'resetSetpoints': return this.callResetSetpointsCompat();
        case 'getDevice':      return this.callGetDeviceCompat();
        case 'getEvents':      return this.callGetEventsCompat(arg || 60);
        case 'resetHistory':   return this.callResetHistoryCompat(arg);
        case 'restoreBackup':  return this.callRestoreBackupCompat();
      }
    };
    const isFan = (kind === 'setFan' || kind === 'autoFan');
    const isSetp = (kind === 'getSetpoints' || kind === 'setSetpoints' ||
                    kind === 'resetSetpoints');
    const isDev = (kind === 'getDevice');
    const isEvt = (kind === 'getEvents');
    const isRst = (kind === 'resetHistory' || kind === 'restoreBackup');
    const ubusOnly = isFan || isSetp || isDev || isEvt || isRst;

    if (this._useCgiWrite && !ubusOnly)
      return this.cgiMutation(query, timeout);

    const changes = !(isDev || isEvt || kind === 'getSetpoints');
    const refused = { status: 'error', error: NOT_ALLOWED };

    const compat = ()=> {
      this._useCompat = true;
      return secondary().catch(e => {
        if (changes && denied(e)) return refused;
        if (isSetp)
          // Not an error the page should shout about: a router with no ubus
          // backend at all simply has no setpoint support, which is the same
          // outcome as a router that is not GL.iNet. The section stays hidden.
          return { supported: false, reason: 'no ubus backend' };
        if (isDev)
          // Same: the footer is decoration. An empty object draws nothing.
          return {};
        if (isEvt)
          // A router with no ubus backend cannot show events, and that is not
          // a failure worth a banner — the panel says so in its own body.
          return { supported: false, reason: _('needs the ubus backend'), events: [] };
        if (isRst)
          // Unlike the read-only degradations above, silence here would be
          // wrong: the user asked for something and nothing happened. Say so.
          return { status: 'error',
                   error: _('the ubus backend did not answer. If the package was just upgraded, run /etc/init.d/rpcd reload on the router — rpcd only learns about new methods when it does.') };
        if (isFan)
          return { status:'error',
                   error: _('fan control needs the ubus backend — check `ubus list | grep temp`') };
        this._useCgiWrite = true;
        return this.cgiMutation(query, timeout);
      });
    };

    if (this._useCompat)
      return compat();
    return primary().catch(e => (changes && denied(e)) ? refused : compat());
  },

  // The setpoint state rides along with the first payload rather than being
  // fetched after render: it decides whether a whole section of the Settings
  // panel exists, and building the panel twice would make it appear a moment
  // after the page settled. It is deliberately NOT re-fetched by the 60-second
  // poller — nothing changes it except this page.
  load() {
    return Promise.all([
      this.fetchFull().catch(e=>({ error: e.message })),
      this.mutate('getSetpoints', null, 8000)
          .catch(()=>({ supported: false, reason: 'unreachable' })),
      this.mutate('getDevice', null, 8000).catch(()=>({}))
    ]).then(([data, sp, dev])=>{
      if (data && !data.error) { data.setpoints = sp; data.device = dev; }
      return data;
    });
  },

  // ── Cards ──────────────────────────────────────────────────────────────
  // Sensors first, then the fans, then CPU and memory: the order they have in
  // the charts below, and each in the colour of its line there.
  buildCards(data) {
    const self = this, short = shortNames(data.sensors);
    const records = _('Forget the highest and lowest of');
    const temps = data.sensors.map((name, i) => makeCard({
      id: 'th-card-' + i, label: short[i], unit: '°C', rows: [ 'hi', 'lo', 'av' ],
      // What the sensor is, where that is known. The name alone is not
      // redundant either: the label is cut off when it does not fit.
      title: name + (sensorHint(name) ? '\n\n' + sensorHint(name) : ''),
      ink: 'var(--th-s' + (i % LINES.dark.length) + ')',
      reset: { title: records + ' ' + name, run: b => self.doResetMinMax(i, b, name) },
      over: on => self.standOut(self._chart, on ? short[i] : null)
    }));
    // No records to reset, and no lowest: the older readings that arrive here
    // each stand for an hour or four and carry the highest of it.
    const mode = !!(data.fan_state && data.fan_state.controllable);
    const fans = (data.fans || []).map((name, k) => makeCard({
      label: name, title: name, unit: 'rpm', rows: mode ? [ 'hi', 'av', 'md' ] : [ 'hi', 'av' ],
      ink: 'var(--th-f' + (k % 2) + ')',
      over: on => self.standOut(self._chart, on ? name : null)
    }));
    const sys = !this.hasSys(data) ? [] : SYSTEM.map((t, j) => makeCard({
      label: t.card, title: t.card, unit: '%', rows: [ 'hi', 'lo', 'av' ],
      ink: 'var(--th-s' + t.ink + ')',
      reset: { title: records + ' ' + t.card, run: b => self.doResetSys(j, b, t.card) },
      over: on => self.standOut(self._sysChart, on ? t.name : null)
    }));
    this._cards = { temps: temps, fans: fans, sys: sys };
    return temps.concat(fans, sys).map(c => c.node);
  },

  hasSys(data) { return !!(data.sys_now || (data.sys_history && data.sys_history.length)); },

  standOut(chart, label) { if (chart) chart.only(label); },

  // Called with the 60-second live payload and with the full one. The live
  // one has no records in it, so those are left alone rather than blanked, or
  // they would flicker away and back every minute.
  updateCards(data) {
    this.updateUptimeNow(data);
    const c = this._cards;
    if (!c) return;
    // First, because the card of a fan goes by what these two find.
    if (data.history) this.updateTraces(data);
    this.updateFanMode(data);
    const { current=[], min=[], max=[], min_ts=[], max_ts=[], avg_today=[] } = data;
    const have = v => v != null && !isNaN(parseFloat(v));

    c.temps.forEach((card, i) => {
      // A sensor that cannot be read reports 0.
      const v = parseFloat(current[i]), ok = v > 0;
      card.now(ok ? String(Math.round(v)) : '—', ok ? v.toFixed(1) + ' °C' : '',
        ok ? (v - 20) / 80 * 100 : 0, ok && v >= TH.crit ? 'hot' : ok && v >= TH.warn ? 'warm' : '');
      const deg = t => have(t) ? parseFloat(t).toFixed(1) + '°' : '—';
      if (max.length) {
        card.record('hi', deg(max[i]), fmtDT(max_ts[i]));
        card.record('lo', deg(min[i]), fmtDT(min_ts[i]));
      }
      if (avg_today.length) card.record('av', deg(avg_today[i]), _('avg today'));
    });

    // Fans are a list of their own. -1 or null is a fan without a tachometer;
    // 0 is one that has stopped, which must not read the same.
    //
    // The record is of one reading every 15 minutes, and a fan that is running
    // right now may never have been running at one of those. So what it does
    // now counts too, or the card says "highest 0" beside 5000 rpm.
    if (data.fan_rpm) c.fans.forEach((card, k) => {
      const n = data.fan_rpm[k] == null ? NaN : parseInt(data.fan_rpm[k], 10), ok = n >= 0;
      const top = this._fanTop[k] || { rpm: -1, ts: 0 };
      this._fanSeen[k] = Math.max(this._fanSeen[k] || 0, top.rpm, ok ? n : 0);
      // A manual speed is a share of full already.
      const share = !(n > 0) ? 0 : this._manual ? this._manual.percent : n / this._fanSeen[k] * 100;
      card.now(ok ? String(n) : '—', ok ? fmtRpm(n) : '', share, '');
      if (n > 0 && n > top.rpm) card.record('hi', String(n), _('now'));
      else card.record('hi', top.rpm < 0 ? '—' : String(top.rpm),
        top.rpm < 0 ? '' : top.rpm ? fmtDT(top.ts) : _('no run recorded'));
    });

    if (data.sys_now) c.sys.forEach((card, j) => {
      const n = parseFloat(data.sys_now[SYSTEM[j].key]), ok = n >= 0;
      // One decimal is noise at this size. The exact figure is in the title
      // and in the tooltip of the chart.
      card.now(ok ? String(Math.round(n)) : '—', ok ? fmtPct(n) : '', ok ? n : 0, '');
    });
    if (data.sys_max && data.sys_min) c.sys.forEach((card, j) => {
      card.record('hi', fmtPct(data.sys_max[j]), fmtDT((data.sys_max_ts || [])[j]));
      card.record('lo', fmtPct(data.sys_min[j]), fmtDT((data.sys_min_ts || [])[j]));
    });
    if (data.sys_avg_today) c.sys.forEach((card, j) =>
      card.record('av', fmtPct(data.sys_avg_today[j]), _('avg today')));

  },

  // What the full payload adds to the cards: the last 24 hours, and the
  // records of the fan, which are worked out here.
  updateTraces(data) {
    const c = this._cards, now = data.now || Date.now() / 1000;
    const rows = data.history || [], times = rows.map(r => r.ts);
    c.temps.forEach((card, i) =>
      card.trace(times, rows.map(r => (r.t && r.t[i] > 0) ? r.t[i] : null), now, 6));

    const sys = data.sys_history || [], st = sys.map(r => r.ts);
    c.sys.forEach((card, j) => card.trace(st, sys.map(r => r[SYSTEM[j].col]), now, 15, 0));

    const fan = data.fan_history || [], ft = fan.map(r => r.ts);
    c.fans.forEach((card, k) => {
      const v = fan.map(r => (r.r && r.r[k] != null && r.r[k] >= 0) ? r.r[k] : null);
      let top = -1, day = 0, n = 0;
      v.forEach((x, i) => {
        if (x == null) return;
        if (top < 0 || x > v[top]) top = i;
        if (ft[i] >= now - 86400) { day += x; n++; }
      });
      card.record('av', n ? String(Math.round(day / n)) : '—', _('avg 24 h'));
      card.trace(ft, v, now, 600, 0);
      this._fanTop[k] = top < 0 ? { rpm: -1, ts: 0 } : { rpm: v[top], ts: ft[top] };
    });
  },

  // Whose hands the fan is in. On its card too, because the panel with the
  // controls is usually closed and a manual speed should not go unnoticed. A
  // time of day, not minutes left: this only comes with the full payload.
  updateFanMode(data) {
    const st = data.fan_state;
    if (!st || !st.controllable || !this._cards) return;
    const ext = st.external && st.external.name;
    this._manual = st.mode !== 'manual' ? null
      : { percent: st.percent || 0, until: Date.now() + (st.remaining || 0) * 1000 };
    this._cards.fans.forEach(card => this._manual
      ? card.record('md', this._manual.percent + '%', _('manual until') + ' ' + hhmm(new Date(this._manual.until)), true)
      : card.record('md', _('auto'), ext || _('kernel')));
  },

  // How far back the charts can go: from the oldest reading, but no further
  // than max_rows allows, up to now. "Now" is the router's clock, so a
  // collector that has stopped leaves a visible hole at the right-hand end
  // instead of a chart that simply looks finished.
  setExtent(data) {
    const all = [ data.history, data.uptime, data.sys_history, data.fan_history ]
      .filter(r => r && r.length);
    if (!all.length || !this._win) return;
    const end = Math.max(data.now || 0, ...all.map(r => r[r.length-1].ts));
    const start = Math.min(...all.map(r => r[0].ts));
    this._win.extent(Math.max(start, end - (data.max_rows || 2880) * COLLECT_INTERVAL), end);
  },

  // { index: [from, to] } for every point the CGI found an outage in front of.
  holes(times, gaps) {
    const out = {};
    (gaps || []).forEach(g => {
      const i = indexFrom(times, g[1]);
      if (i > 0 && i < times.length && times[i-1] <= g[0]) out[i] = g;
    });
    return out;
  },

  // Points older than two days stand for an hour or four, and carry the
  // highest reading of it. The tooltip says so, or a peak would seem to have
  // happened at a moment it did not.
  // The same goes for several that the chart has joined.
  pointTitle(times, now) {
    const lasts = t => {
      const age = (now || times[times.length-1]) - t;
      return age <= 172800 ? 0 : age <= 604800 ? 3600 : 14400;
    };
    return (from, to) => {
      const step = lasts(times[to]);
      if (from === to && !step) return fmtDT(times[to]);
      // Where the steps get shorter the last long one is cut off by the next.
      const end = Math.min(step ? (Math.floor(times[to] / step) + 1) * step : times[to] + COLLECT_INTERVAL,
                           times[to+1] || Infinity);
      return fmtDT(times[from]) + ' – ' + hhmm(new Date(end * 1000)) + ', ' + _('highest');
    };
  },

  // What has been hidden stays hidden, by name, when the lines are rebuilt.
  hiddenNames(series) {
    const hidden = {};
    series.forEach(s => { hidden[s.label] = s.hidden; });
    return hidden;
  },

  updateChart(data) {
    if (!this._chart || !data.history || !data.sensors) return;
    this.setExtent(data);
    const times = data.history.map(r => r.ts), hidden = this.hiddenNames(this._series);
    const series = shortNames(data.sensors).map((name, i) => ({
      label: name, ink: i, hidden: hidden[name] || false,
      data: data.history.map(r => (r.t && r.t[i] > 0) ? r.t[i] : null)
    }));

    // The fan is drawn under the temperatures, over the same stretch of time
    // and under the same crosshair, because "it got warm and the fan spun up"
    // is one question.
    //
    // Looked up by timestamp, not by position: both files are thinned out
    // alike, but a router that was given a fan later has fewer rows for it,
    // and lining them up by index would plot it against the wrong moments.
    const fanRows = data.fan_history || [];
    if (fanRows.length && data.fans && data.fans.length) {
      const byTs = {};
      fanRows.forEach(r => { byTs[r.ts] = r.r; });
      data.fans.forEach((name, k) => series.push({
        label: name, ink: k, fan: true, hidden: hidden[name] || false,
        data: times.map(ts => {
          const v = byTs[ts] ? byTs[ts][k] : null;
          return (v == null || v < 0) ? null : v;
        })
      }));
    }

    this._labels = times;
    this._series = series;
    this.fanRoom();
    this._chart.update(times, series, {
      win: this._win, breaks: this.holes(times, data.gaps),
      title: this.pointTitle(times, data.now)
    });
    if (this._legend) this._legend.paint(series);
  },

  // Taller while there is a fan under the temperatures, so they keep theirs.
  fanRoom() {
    if (this._plot) this._plot.classList.toggle('th-with-fan', this._series.some(s => s.fan && !s.hidden));
  },

  // Live uptime, straight from /proc/uptime in the payload rather than derived
  // from the newest recorded sample plus elapsed time. That derivation is
  // correct right up until the router reboots, and then it reports days of
  // uptime for a machine that came up two minutes ago — precisely the moment
  // somebody is looking at this number.
  updateUptimeNow(data) {
    const el = this._uptimeNowEl;
    if (!el) return;
    const u = data ? data.uptime_now : null;
    // Absent on an older CGI still being served from a browser cache mid-
    // upgrade. Say nothing rather than printing "0m" for a router that has
    // been up for a fortnight.
    el.textContent = (u == null || u === '' || !(Number(u) >= 0)) ? '' : fmtUptimeLong(u);
  },

  // Uptime is a sawtooth: it climbs until the router restarts and starts
  // again from nothing. The payload has one point an hour or four for the
  // older part, and the exact moment of every restart, which is enough to
  // draw it as it was rather than as a slope between two points.
  updateUptime(data) {
    if (!this._uptimeChart || !data.uptime) return;
    this.setExtent(data);
    const boots = data.reboots || [], gaps = data.gaps || [];
    const times = [], up = [], breaks = {};
    let b = 0, t0 = 0, u0 = 0;                  // t0, u0: the last thing known
    const put = (t, u) => { times.push(t); up.push(u); t0 = t; u0 = u; };

    data.uptime.forEach(p => {
      for (; b < boots.length && boots[b] <= p.ts; b++) {
        const boot = boots[b];
        if (times.length && boot > t0) {
          // Up to the restart. Unless recording had already stopped: when it
          // went down is then unknown, so the line ends where the data does.
          const gap = gaps.find(g => g[0] >= t0 && g[0] < boot && g[1] >= boot);
          const end = gap ? gap[0] : boot;
          if (end > t0) put(end, u0 + end - t0);
          if (gap) breaks[times.length] = [ gap[0], boot ];
        }
        if (!breaks[times.length]) breaks[times.length] = true;
        put(boot, 0);
      }
      put(p.ts, p.u);
    });

    this._uptimeChart.update(times, [ { label: _('Uptime'), ink: 0, data: up } ],
      { win: this._win, breaks: breaks, marks: boots });
  },

  // Thresholds ride along with the full payload rather than needing their own
  // request. Live polls do not carry them (the CGI deliberately skips the uci
  // read on that 60-second path), so the last full payload's values stand.
  applyThresholds(data) {
    const w = parseFloat(data.warn), c = parseFloat(data.crit);
    let changed = false;
    if (!isNaN(w) && w > 0 && w !== TH.warn) { TH.warn = w; changed = true; }
    if (!isNaN(c) && c > 0 && c !== TH.crit) { TH.crit = c; changed = true; }
    return changed;
  },

  // Two kinds of message share this place. What is wrong with the data is
  // worked out again with every refresh. How an action went is said once and
  // stays for a minute, because the refresh that follows an action used to
  // wipe it off again after two seconds.
  showBanner(text) {
    this._notice = text ? { text: text, until: Date.now() + 60000 } : null;
    this.paintBanner();
  },

  paintBanner() {
    if (!this._bannerEl) return;
    const said = this._notice && Date.now() < this._notice.until ? [ this._notice.text ] : [];
    const text = said.concat(this._warnings).join('\n');
    this._bannerEl.textContent = text;
    this._bannerEl.style.display = text ? '' : 'none';
  },

  // Every problem worth reporting, gathered in one place and shown
  // TOGETHER. The old code called showBanner() several times and the last
  // call won, so a fan fault could be silently replaced by a schema note —
  // and which one you saw depended on the order of the ifs. Severity order:
  // hardware failing, then nothing being recorded, then the data being
  // misread.
  checkSchema(data) {
    const msgs = [];

    // A fan that was told to spin and is not spinning. The collector decides
    // this over consecutive samples, so it is not a spin-up artefact.
    const stalls = (data.fan_stall || []).filter(f => f && f.name);
    if (stalls.length) {
      const names = stalls.map(f => f.name).join(', ');
      const since = stalls[0].since ? ' ' + _('since') + ' ' + fmtDT(stalls[0].since) : '';
      msgs.push(_('FAN FAULT:') + ' ' + names + ' ' +
                _('is being driven but reports no rotation') + since +
                ' — ' + _('check for a blockage or a disconnected header.'));
    }

    // Nothing being recorded looks exactly like nothing happening: the chart
    // simply stops moving. The router's own clock is used, not the browser's,
    // because a desktop a few minutes out would otherwise cry wolf.
    const stale = this.sampleAge(data);
    if (stale !== null && stale > STALE_AFTER)
      msgs.push(_('Collection appears to have stopped:') + ' ' +
                _('the newest sample is') + ' ' + fmtAge(stale) + ' ' + _('old') +
                ' — ' + _('check that the 15-minute cron entry still exists (crontab -l).'));

    if (data.fan_schema === 'unreadable')
      msgs.push(_('fan-sensors.conf could not be read by the history CGI, so the page is showing no fan even if one exists. Run /usr/libexec/temp-history/fan-control.sh status over SSH to see the fan directly, and check logread.'));
    else if (data.fan_schema === 'mismatch')
      msgs.push(!(data.fans && data.fans.length)
        ? _('fan-history.tsv holds a recorded fan series, but no fan is listed in fan-sensors.conf any more — so nothing is being collected. If the fan is still there, re-run discovery; the next flush will move the old file aside.')
        : _('The fan set in fan-sensors.conf no longer matches the columns recorded in fan-history.tsv. The next flush will move the old file aside and start a fresh series.'));

    if (data.schema === 'unreadable')
      msgs.push(_('The history files could not be read on the router — the page is showing what little arrived. Check that /root/website is intact and see logread.'));
    else if (data.schema === 'mismatch')
      msgs.push(_('The sensor layout in temp-sensors.conf no longer matches the columns recorded in temp-history.tsv. Historical rows are being read with the current layout and may be wrong. The next flush will move the old file aside and start a fresh series.'));

    this._warnings = msgs;
    this.paintBanner();
  },

  // Seconds since the newest recorded sample, by the ROUTER's clock, or null
  // when the payload cannot say (an older CGI, or a router with no data yet).
  sampleAge(data) {
    if (!data || !data.now || !data.last_sample) return null;
    const age = data.now - data.last_sample;
    return (age >= 0) ? age : 0;
  },

  updateFanControl(data) {
    const els = this._fanEls;
    if (!els) return;
    const st = data.fan_state;
    if (!st) return;

    const manual = (st.mode === 'manual');
    // The badge names the controller too. "automatic (kernel)" was the same
    // false claim in miniature on any router where a userspace daemon owns
    // the fan.
    const badgeCtl = (st.external && st.external.name) ? st.external.name : _('kernel');
    els.mode.textContent = manual
      ? _('manual') + ' · ' + Math.max(0, Math.round((st.remaining||0)/60)) + _('m left')
      : _('automatic') + ' (' + badgeCtl + ')';
    els.mode.className = 'th-fan-mode ' + (manual ? 'th-fan-manual' : 'th-fan-auto');

    // The floor MUST be applied before the value. A range input clamps an
    // out-of-range assignment to the bound in force at that moment, so with
    // the old order — value then min — lowering fan_min_percent from 25 to 10
    // and running the fan at 10% left the slider stuck showing 25 until the
    // page was reloaded, silently disagreeing with the fan.
    if (st.min_percent != null) els.slider.min = String(st.min_percent);

    // Don't fight the user while they are dragging.
    if (!els.dragging) {
      const pct = manual ? (st.percent||0)
                         : (st.fans && st.fans[0] && st.fans[0].percent != null ? st.fans[0].percent : 0);
      els.slider.value = String(pct);
      // Not pct: below the floor the slider has stopped at it, and what stands
      // here is what the button sets.
      els.pct.textContent = els.slider.value + '%';
    }
    // A driver with no pwmN_enable (the mainline pwm-fan) cannot be taken out
    // of the thermal governor's hands at all — a manual speed is written
    // straight to pwm and the governor may overwrite it whenever it next
    // acts. Say so, rather than letting a setting silently revert.
    const soft = !!(st.fans && st.fans.length && st.fans.some(f => f.has_enable === false));

    // Name whatever is ACTUALLY regulating the fan on this router, and only
    // that. This used to open with "The kernel thermal governor is managing
    // the fan" unconditionally and then append "gl_fan is also managing this
    // fan" — two claims that contradict each other, the first of them false
    // wherever the second is true. On GL.iNet firmware gl_fan is a userspace
    // daemon polling once a second, and it is frequently the ONLY controller
    // in normal operation: on that firmware the thermal zone's lowest trip
    // point is 85°C, so below that the kernel governor does not touch the fan
    // at all. "The governor is managing it" was true in the abstract and
    // wrong about the router in front of you.
    const ext     = st.external;
    const extName = (ext && ext.name) ? ext.name : null;
    const minPct  = (st.min_percent != null) ? st.min_percent : 25;

    let base;
    if (manual) {
      base = (extName
        ? _('Automatic control returns to') + ' ' + extName + ' ' + _('when the override expires, or immediately if any sensor reaches')
        : _('Kernel control returns when the override expires, or immediately if any sensor reaches')
      ) + ' ' + TH.crit + '°C.';
    } else if (extName) {
      base = extName + ' ' + _('is managing this fan');
      if (ext.threshold != null)
        base += ', ' + _('ramping it from') + ' ' + ext.threshold + '°C';
      base += '. ' + _('The kernel thermal governor does not take over until its own trip points, which are usually far higher.') +
              ' ' + _('Minimum manual speed is') + ' ' + minPct + '%.';
    } else {
      base = _('The kernel thermal governor is managing the fan.') +
             ' ' + _('Minimum manual speed is') + ' ' + minPct + '%.';
    }

    let caveat = '';
    if (extName) {
      caveat = ' ' + extName + ' ' +
               _('can overwrite a manual speed within a second of changing state.');
      if (ext.threshold != null)
        caveat += ' ' + _('Raise its threshold if you want the fan quieter all the time.');
    } else if (soft) {
      caveat = ' ' + _('This driver exposes no pwm_enable, so the governor is never disengaged and may override a manual speed at any time — treat it as a nudge, not a lock.');
    }
    els.note.textContent = base + caveat;
  },

  // ── CPU and memory ─────────────────────────────────────────────────────
  // Three series on one 0-100 axis: CPU, memory in use, and memory in use
  // counting cache. The last two are deliberately both present — on Linux
  // neither is the honest answer alone. A kernel with spare RAM fills it with
  // cache, so the cached figure sits near full on a healthy router and means
  // nothing by itself; the uncached one is what "running out" looks like. The
  // cache is the shaded part between the two.
  updateSysChart(data) {
    if (!this._sysChart) return;
    this.setExtent(data);
    const rows = data.sys_history || [], times = rows.map(r => r.ts);
    this.drawSys(times, SYSTEM.map(t => rows.map(r => r[t.col])), {
      win: this._win, breaks: this.holes(times, data.gaps),
      title: this.pointTitle(times, data.now)
    });
  },

  drawSys(times, cols, view) {
    const hidden = this.hiddenNames(this._sysSeries);
    this._sysSeries = SYSTEM.map((t, j) => ({
      label: t.name, ink: t.ink, data: cols[j], over: t.over, hidden: hidden[t.name] || false
    }));
    this._sysTimes = times;
    this._sysChart.update(times, this._sysSeries, view);
    if (this._sysLegend) this._sysLegend.paint(this._sysSeries);
  },

  // ── The long-term view ─────────────────────────────────────────────────
  // The 15-minute series ends after max_rows. What is kept for good is one
  // summary per sensor and day, and this draws it: the average as the line,
  // shaded from the day's lowest to its highest. It is what answers whether
  // the router runs hotter than it did in spring — and on one with a fan,
  // whether the fan has to work harder to keep it from doing so.
  //
  // Fetched when asked for, not with the page. It grows by a few hundred bytes
  // a day and most visits are about today.
  openLong(range) {
    const note = this._longNote;
    if (this._long) { this._longWin.last(range.secs); return Promise.resolve(); }
    note.textContent = _('Loading…');
    return request.get(CGI_URL + '?export=daily', { timeout: 15000 })
      .then(r => {
        if (r.status === 404) return '';
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(text => {
        if (this._destroyed) return;
        const rows = parseDaily(text);
        const days = rows.map(r => r.day).filter((d, i, all) => all.indexOf(d) === i).sort();
        if (days.length < 2) {
          note.textContent = _('The long-term view needs at least two complete days. A summary of each day is added in the night after it.');
          return;
        }
        this._long = { rows: rows, days: days };
        this.paintLong();
        this._longWin.last(range.secs);
      })
      .catch(e => { note.textContent = _('Could not load the daily summary:') + ' ' + reason(e); });
  },

  paintLong() {
    const data = this._data, rows = this._long.rows, days = this._long.days;
    // Noon, so a day's point sits in the middle of the day it stands for.
    const times = days.map(d => {
      const p = d.split('-');
      return new Date(+p[0], +p[1] - 1, +p[2], 12).getTime() / 1000;
    });
    const samples = {}, breaks = {};
    rows.forEach(r => { samples[r.day] = Math.max(samples[r.day] || 0, r.n); });
    times.forEach((t, i) => { if (i && t - times[i-1] > 1.5 * 86400) breaks[i] = true; });
    const view = {
      win: this._longWin, breaks: breaks,
      title: (from, to) => {
        if (from !== to) return fmtDay(times[from]) + ' – ' + fmtDay(times[to]);
        const n = samples[days[to]];
        return fmtDay(times[to]) + (n && n < 90 ? ', ' + n + ' ' + _('of 96 samples') : '');
      }
    };

    // By the names in the file, which are the whole ones.
    const hidden = this.hiddenNames(this._series), short = shortNames(data.sensors);
    const temps = dailyColumns(rows, days, data.sensors, '');
    const fans  = dailyColumns(rows, days, data.fans || [], 'f');
    const named = key => {
      const at = {};
      rows.forEach(r => { if (r.key === key) at[r.day] = r.avg; });
      return days.map(d => at[d] != null ? at[d] : null);
    };

    this._labels = times;
    this._series = short.map((name, i) => ({
      label: name, ink: i, hidden: hidden[name] || false,
      data: temps[i].avg, lo: temps[i].lo, hi: temps[i].hi
    })).concat((data.fans || []).map((name, k) => ({
      label: name, ink: k, fan: true, hidden: hidden[name] || false,
      data: fans[k].avg, lo: fans[k].lo, hi: fans[k].hi
    })));
    this.fanRoom();
    this._longWin.extent(times[0] - 43200, times[times.length-1] + 43200);
    this._chart.update(times, this._series, view);
    if (this._sysChart) this.drawSys(times, [ named('cpu'), named('mem'), named('memc') ], view);
    if (this._legend) this._legend.paint(this._series);

    // The highest each sensor has ever been. The cards only know the last
    // max_rows, so this is where a hot afternoon in July can still be found.
    const note = this._longNote;
    note.textContent = days.length + ' ' + _('days since') + ' ' + fmtDay(times[0]) + '. ' + _('Highest ever recorded:') + ' ';
    let any = false;
    short.forEach((name, i) => {
      let v = null, when = '';
      temps[i].hi.forEach((h, d) => { if (h != null && (v === null || h > v)) { v = h; when = fmtDay(times[d]); } });
      const now = data.max ? data.max[i] : null;
      if (now != null && (v === null || now > v)) { v = now; when = fmtDay((data.max_ts || [])[i]); }
      if (v === null) return;
      note.appendChild(E('span', {}, [ (any ? ', ' : '') + name + ' ' ]));
      note.appendChild(E('strong', {}, [ toDisp(v) + '°' ]));
      note.appendChild(E('span', {}, [ ' (' + when + ')' ]));
      any = true;
    });

    this._ranges.forEach(r => {
      if (!r.long) return;
      // "1y" and "All" are the same thing until there is more than a year.
      const over = days.length > 366;
      if (r.key === '1y') r.secs = over ? 365 * 86400 : 0;
      else r.btn.style.display = over ? '' : 'none';
    });
    this.paintLabels();
  },

  closeLong() {
    if (!this._long) return;
    this._long = null;
    this._longNote.textContent = '';
    this.updateChart(this._data);
    this.updateSysChart(this._data);
    this.paintLabels();
  },

  // What the two charts show in the long-term view, said in their headings.
  paintLabels() {
    const long = !!this._long;
    if (this._chartAbout) this._chartAbout.textContent = long ? _('Daily average, shaded from the lowest to the highest') : '';
    if (this._sysAbout)   this._sysAbout.textContent   = long ? _('Daily average') : '';
    this.paintRanges();
  },

  applyFull(data) {
    if (!data || data.error) return;
    this._data = data;
    this._gotData = Date.now();
    if (this.applyThresholds(data) && this._chart)
      this._chart.redraw();
    this.updateCards(data);
    this.updateUptime(data);
    // A refresh must not throw anyone out of the long-term view.
    if (this._long) this.paintLong();
    else { this.updateChart(data); this.updateSysChart(data); }
    this.updateRanges(data);
    this.updateFanControl(data);
    this.updateStatus(data);
    this.checkSchema(data);
  },

  // The line under the title. Its elements are built once in render(); this
  // only writes text.
  updateStatus(data) {
    const els = this._statusEls;
    if (!els) return;
    els.rows.textContent    = (data.total_rows || 0) + ' ' + _('entries');
    els.sensors.textContent = (data.sensors || []).length + ' ' + _('sensors');
    els.buf.textContent     = data.buf_rows ? data.buf_rows + ' ' + _('of them still in RAM') : _('all of them saved to flash');

    // Age of the newest recorded sample, from the ROUTER's clock — comparing
    // against the browser's would report a stalled collector on any desktop
    // whose time is a few minutes out, which is most of them.
    const el = this._ageEl;
    if (el) {
      const age = this.sampleAge(data);
      // No timestamps in this payload at all: say nothing rather than
      // guessing. An empty history is not a stopped collector.
      el.textContent = age === null ? '' : _('Last sample') + ' ' + (age < 60 ? _('just now') : fmtAge(age) + ' ' + _('ago')) + '. ';
      el.className   = 'th-age' + (age !== null && age > STALE_AFTER ? ' th-age-stale' : '');
    }
  },

  doFlush() {
    if (this._flushBusy) return;
    const btn = this._statusEls && this._statusEls.flushBtn;
    const say = (text, busy) => { if (btn) { btn.textContent = text; btn.disabled = !!busy; } };
    this._flushBusy = true;
    say(_('Flushing…'), true);
    this.mutate('flush', null, 10000)
      .then(d => {
        const st = d && d.status, n = (d && d.flushed_temp) || 0;
        say(st === 'busy'  ? _('Flush already running')
          : st === 'error' ? _('Flush failed')
          : st === 'clock' ? _('Flush postponed')
          : _('Flushed') + ' ✓ (' + n + ' ' + (n === 1 ? _('row') : _('rows')) + ')', true);
        if (d && d.rotated)
          this.showBanner(_('Sensor layout changed — the previous history was kept as') +
                          ' ' + d.rotated + ' ' + _('and a fresh series was started.'));
        // "Flush failed" on its own tells you nothing. Put the actual reason
        // where it can be read.
        if (st === 'error')
          this.showBanner(_('Flush failed:') + ' ' + (d.error || _('unknown error')));
        if (st === 'clock')
          this.showBanner(_('Flush postponed: the router clock has not been set since it started, so the readings would be saved under the wrong date. They stay in RAM until it has been.'));
        setTimeout(() => {
          this._flushBusy = false;
          say(_('Flush to Flash'));
          this.refresh();
        }, 2000);
      })
      .catch(e => {
        say(_('Flush failed'));
        this.showBanner(_('Flush failed:') + ' ' + reason(e));
        this._flushBusy = false;
      });
  },

  // Everything again, for after something has been changed.
  refresh() {
    if (this._destroyed) return Promise.resolve();
    return this.fetchFull().then(f => { if (!this._destroyed) this.applyFull(f); }).catch(() => {});
  },

  // Not undoable from the page — the cutoff lands in /root/website/ and the
  // old records stop being reported — so it is asked first.
  forget(kind, which, btn, name) {
    if (!window.confirm(_('Clear the highest and lowest reading of') + ' ' + name + '?\n\n' +
        _('The card starts looking for new ones from now on. The charts and the long-term view keep theirs.'))) return;
    btn.disabled = true;
    this.mutate(kind, which, 8000)
      .then(d => {
        if (d && d.status === 'error')
          this.showBanner(_('Could not reset min/max:') + ' ' + (d.error || _('unknown error')));
        return this.refresh();
      })
      .catch(() => {})
      .then(() => { btn.disabled = false; });
  },
  doResetMinMax(i, btn, name) { this.forget('reset', i, btn, name); },
  doResetSys(j, btn, name)    { this.forget('resetSys', j, btn, name); },

  // ── Settings ───────────────────────────────────────────────────────────
  // Thresholds and retention live in uci (temp_history.main) so the shell
  // scripts, the ucode backend and this page all read one source of truth.
  // Written through LuCI's uci module, which means the write goes through the
  // session's ACL — the same authenticated path the mutations now use.
  // cgi_write is deliberately NOT exposed here: it is a security setting, not
  // a preference, and it should take a deliberate SSH visit to change.
  buildSettings(data) {
    const self = this;
    const fWarn = mkField('warn', _('Warning'),  '°C', TH.warn, 1, 200,
      _('Amber from this temperature on, and an event when a sensor crosses it.'));
    const fCrit = mkField('crit', _('Critical'), '°C', TH.crit, 1, 200,
      _('Red from this temperature on, and an event when a sensor crosses it.'));
    // 90 days at most. Every row is read on every full refresh, and a year of
    // them takes the router nine times as long. Going further back is what the
    // long-term view is for. A larger number set over SSH is left alone.
    const rows = data && data.max_rows ? data.max_rows : 2880;
    const maxRows = Math.max(8640, rows);
    const fRows = mkField('rows', _('History'), _('rows'), rows, 10, maxRows,
      _('How far back the 15-minute history goes. 96 rows are a day, so 2880 is 30 days. One summary a day is kept for good either way.'));

    // The manual-speed floor. Only offered where there is a fan to apply
    // it to — on passively cooled hardware it would be a setting for nothing.
    // The right value is a property of the specific fan, not a safe default:
    // a PWM fan needs more duty to START from stopped than to keep running,
    // so the number worth putting here is the lowest percent that reliably
    // restarts it, which is usually a little above the lowest that keeps it
    // turning.
    const fanSt   = data && data.fan_state;
    const showFan = !!(fanSt && fanSt.controllable && fanSt.control_enabled);
    const fFanMin = showFan
      ? mkField('fanmin', _('Slowest fan speed'), '%', fanSt.min_percent != null ? fanSt.min_percent : 25, 0, 100,
          _('Asking for less than this gets this instead, so the page cannot stall the fan. Lower it only as far as your fan will still start from a standstill. 0 removes the floor entirely.'))
      : null;

    const msg = E('span', { class: 'th-msg' });
    const save = button(_('Save'), DO, () => {
      const w = parseInt(fWarn.input.value, 10);
      const c = parseInt(fCrit.input.value, 10);
      const r = parseInt(fRows.input.value, 10);

      if (!(w > 0) || !(c > 0) || !(r >= 10)) {
        msg.textContent = _('Enter positive numbers, and at least 10 history rows.');
        return;
      }
      if (r > maxRows) {
        msg.textContent = _('History rows can be at most') + ' ' + maxRows + '.';
        return;
      }
      if (c <= w) {
        msg.textContent = _('Critical must be higher than Warning.');
        return;
      }

      let fm = null;
      if (fFanMin) {
        fm = parseInt(fFanMin.input.value, 10);
        if (!(fm >= 0 && fm <= 100)) {
          msg.textContent = _('The slowest fan speed must be between 0 and 100 %.');
          return;
        }
      }

      save.disabled = true;
      msg.textContent = _('Saving…');

      uci.load('temp_history').then(() => {
        uci.set('temp_history', 'main', 'warn_temp', String(w));
        uci.set('temp_history', 'main', 'crit_temp', String(c));
        uci.set('temp_history', 'main', 'max_rows',  String(r));
        if (fm !== null)
          uci.set('temp_history', 'main', 'fan_min_percent', String(fm));
        return uci.save();
      }).then(() => uci.apply()).then(() => {
        save.disabled = false;
        msg.textContent = _('Saved.');
        // Repaint immediately rather than waiting for the next full poll.
        TH.warn = w; TH.crit = c;
        if (self._chart) self._chart.redraw();
        return self.refresh();
      }).catch(e => {
        save.disabled = false;
        msg.textContent = _('Save failed:') + ' ' + reason(e);
      });
    });

    // Two versions, not one: PKG_VERSION is baked into THIS file, so it is
    // whatever the browser actually loaded, while data.version comes from the
    // CGI on the router. They differ exactly when a cached copy of the page is
    // being served after an upgrade — which has cost real time in this
    // project, and which no amount of "did you hard-reload?" reliably
    // establishes.
    const routerVer = data && data.version ? data.version : null;
    const stale = !!(routerVer && PKG_VERSION !== 'dev' && routerVer !== PKG_VERSION);

    return makePanel(_('Settings'), 'th-settings', kids([
      fWarn.node, fCrit.node, fRows.node, fFanMin ? fFanMin.node : null,
      formRow('', [ save, msg ]),
      this.buildSetpoints(data),   // null on anything but GL.iNet firmware
      this.buildBackup(data),
      this.buildResetHistory(data),
      E('div', { class: 'th-version th-msg' }, kids([
        E('span', {}, [ 'luci-app-temp-history ' + PKG_VERSION ]),
        stale ? E('strong', { class: 'th-version-stale' },
          [ '  ' + _('router has') + ' ' + routerVer + ' — ' + _('reload this page (Ctrl-Shift-R)') ]) : null
      ]))
    ]));
  },

  // ── Backup, restore and export ─────────────────────────────────────────
  // A reboot flushes and a firmware upgrade keeps the files. What is left is a
  // factory reset, and moving to another router.
  //
  // Downloaded through LuCI's own command runner and uploaded through its own
  // upload dialog, both behind the session and both limited by the ACL to
  // exactly this helper and exactly this one file.
  buildBackup(data) {
    const self = this;
    const msg = E('div', { class: 'cbi-value-description' }, [
      _('One file with everything recorded here, the sensor names and the settings above. Restoring adds to what is already there and removes nothing.') ]);

    // Raw series for a spreadsheet. Plain links, not a fetch-and-blob: the
    // browser streams them straight from the CGI.
    const links = [
      [ 'temp',   _('Temperatures'),   'temp-history.tsv' ],
      (data.fans && data.fans.length) ? [ 'fan', _('Fan'), 'fan-history.tsv' ] : null,
      [ 'sys',    _('CPU and memory'), 'sys-history.tsv' ],
      [ 'uptime', _('Uptime'),         'uptime-history.tsv' ],
      [ 'daily',  _('Daily summary'),  'temp-daily.tsv' ]
    ].filter(l => l).map(l => E('a', {
      class: 'btn cbi-button th-export', href: CGI_URL + '?export=' + l[0], download: l[2]
    }, [ l[1] ]));

    return E('div', { class: 'th-backup-box' }, [
      E('h4', {}, _('Backup and export')),
      formRow(_('Backup'), [
        button(_('Download backup'), '', b => self.doBackup(data, msg, b)),
        button(_('Restore a backup…'), '', b => self.doRestore(msg, b))
      ], msg),
      formRow(_('Export'), links, _('Plain tables for a spreadsheet, tab-separated.'))
    ]);
  },

  doBackup(data, msg, btn) {
    btn.disabled = true;
    msg.textContent = _('Collecting…');
    return fs.exec_direct('/usr/libexec/temp-history/backup.sh', [ 'create' ], 'blob')
      .then(blob => {
        if (!blob || !(blob.size > 100)) throw new Error(_('the router sent an empty file'));
        // Named after the router, for anyone with more than one of them.
        const model = String((data.device && data.device.model) || '')
          .replace(/^GL\.iNet /, '').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-|-$/g, '');
        const d = new Date(), two = n => String(n).padStart(2, '0');
        const name = [ 'temp-history', model, d.getFullYear() + '-' + two(d.getMonth()+1) + '-' + two(d.getDate()) ]
          .filter(p => p).join('_') + '.tar.gz';
        const url = URL.createObjectURL(blob);
        const a = E('a', { href: url, download: name, style: 'display:none' });
        this._root.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        msg.textContent = _('Saved as') + ' ' + name + '.';
      })
      .catch(e => {
        const why = reason(e);
        msg.textContent = _('Backup failed:') + ' ' + why + (why === NOT_ALLOWED ? '' : ' — ' +
          _('over SSH: sh /usr/libexec/temp-history/setup.sh backup /tmp/temp-history.tar.gz'));
      })
      .then(() => { btn.disabled = false; });
  },

  doRestore(msg, btn) {
    btn.disabled = true;
    return ui.uploadFile('/tmp/temp-history-restore.tar.gz')
      .then(() => {
        msg.textContent = _('Restoring…');
        return this.mutate('restoreBackup', null, 60000);
      })
      .then(r => {
        if (!r || r.status !== 'ok') {
          msg.textContent = _('Restore failed:') + ' ' + ((r && r.error) || _('unknown error'));
          return;
        }
        msg.textContent = _('Restored from the backup of') + ' ' + fmtDay(r.created) + ': ' +
          (r.rows || 0) + ' ' + _('readings') + ', ' + (r.days || 0) + ' ' + _('days of summaries') + ', ' +
          (r.events || 0) + ' ' + _('events') + '.' +
          (r.sensors < r.sensors_in_backup
            ? ' ' + r.sensors + ' ' + _('of') + ' ' + r.sensors_in_backup + ' ' + _('sensors in it exist on this router.') : '') +
          ' ' + _('Reloading the page…');
        // The sensor names, their order and the settings may all be different
        // now, and the page is built around them.
        setTimeout(() => { if (!this._destroyed) window.location.reload(); }, 4000);
      })
      .catch(e => {
        // Closing the upload dialog ends up here as well, and needs no comment.
        const m = reason(e);
        if (!/cancel/i.test(m)) msg.textContent = _('Restore failed:') + ' ' + m;
      })
      .then(() => { btn.disabled = false; });
  },

  // ── Starting a fresh series ────────────────────────────────────────────
  // TWO buttons, not one, because the two actions differ in kind and a single
  // "wipe" would have to be as frightening as its worst half.
  //
  //   Rebuild daily summary  is a REPAIR. roll_daily recomputes every complete
  //                          day still in temp-history.tsv on the next flush,
  //                          so almost nothing is lost. No confirmation.
  //   Wipe all history       is the only irreversible action in the package.
  //                          Confirmed, and the dialog names the row count so
  //                          the number itself gives you pause.
  //
  // Neither deletes: the helper renames each file to <name>.<timestamp>.old,
  // the same thing a sensor-set change already does. A mis-click costs an
  // `mv` over SSH rather than six months of readings, and the page says where
  // the old files went.
  buildResetHistory(data) {
    const self = this;
    const msg = E('div', { class: 'cbi-value-description' }, [
      _('Nothing is deleted. Each file is renamed to .old beside itself, and the daily summary is the only part that rebuilds.') ]);

    return E('div', { class: 'th-reset-box' }, [
      E('h4', {}, _('Start a fresh series')),
      formRow('', [
        button(_('Rebuild daily summary'), '', () => self.doResetHistory('daily', msg, null)),
        button(_('Wipe all history'), DANGER, () => self.doResetHistory('all', msg,
          _('Set every series aside and start again?') + '\n\n' +
          _('This covers temperatures, fan, CPU/memory, uptime, the daily summary and the event log') +
          ' — ' + ((data && data.total_rows) || 0) + ' ' + _('recorded rows') + '.\n\n' +
          _('Nothing is deleted: each file is renamed to .old beside itself, and the daily summary is the only part that rebuilds.')))
      ], msg)
    ]);
  },

  doResetHistory(scope, msg, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return Promise.resolve();
    msg.textContent = _('Working…');
    return this.mutate('resetHistory', scope, 15000)
      .then(r => {
        if (!r || r.status !== 'ok') {
          msg.textContent = _('Failed:') + ' ' +
            ((r && r.error) ? r.error : _('unknown error'));
          return;
        }
        // Say where it went. "Done" would leave the one fact that makes this
        // recoverable — the .old files — undiscoverable.
        const files = Array.isArray(r.rotated) ? r.rotated : [];
        msg.textContent = (r.rotated_files || 0) + ' ' + _('file(s) set aside') +
          ', ' + (r.rotated_rows || 0) + ' ' + _('rows') +
          (files.length ? ' — ' + files.join(', ') : '');
        return this.refresh();
      })
      .catch(e => {
        msg.textContent = _('Failed:') + ' ' + reason(e);
      });
  },

  // ── GL.iNet thermal setpoints ──────────────────────────────────────────
  // Returns null unless the backend reported GL.iNet stock firmware, so on
  // every other router the section does not exist rather than existing greyed
  // out — the same rule the fan control follows on passively cooled hardware.
  //
  // These are NOT the warning and critical fields above. Those two colour this
  // page and nothing else. These change what the gl_fan daemon regulates
  // against, by rewriting its config and the library it sources, and they
  // persist until changed back or until a firmware upgrade replaces the files.
  //
  // Minimum and Maximum are the only editable values, per the shell script
  // this was ported from. Fan-On and Warning are shown read-only and carried
  // through: the backend clamps them into the new band only when the band
  // would otherwise exclude them, and says so when it did.
  buildSetpoints(data) {
    let sp = data && data.setpoints;
    if (!sp || !sp.supported) return null;

    const self  = this;
    const limit = (typeof sp.limit === 'number') ? sp.limit : 120;

    const fMin = mkField('spmin', _('Minimum'), '°C', sp.min, 0, limit,
      _('The temperature at which the fan starts, at its lowest duty. Raising it keeps the fan off longer.'));
    const fMax = mkField('spmax', _('Maximum'), '°C', sp.max, 0, limit,
      _('The top of the range the controller will accept. Stock firmware caps this at 90 °C.'));

    const ro   = E('div', { class: 'th-setp-ro' });
    const msg  = E('span', { class: 'th-msg' });
    const note = E('div', { class: 'cbi-value-description th-lines th-setp-note' });

    // Only offered where GL's admin bundles actually exist. On a community
    // build running on GL hardware the system half still works and this half
    // would be a switch for nothing.
    const uiCheck = sp.ui_available
      ? E('input', { type: 'checkbox', id: 'th-set-spui' })
      : null;
    if (uiCheck) uiCheck.checked = !!sp.ui_patch;

    const paintAll = s => {
      sp = s;
      fMin.input.value = String(s.min);
      fMax.input.value = String(s.max);
      if (uiCheck) uiCheck.checked = !!s.ui_patch;
      // Mark the ones that do not reach the daemon. Presenting Fan-On and
      // Warning identically implied they carry equal weight; on GL.iNet
      // the init script passes only Fan-On, so Warning is a stored number the
      // running fan never sees. Saying "carried through unchanged" about both
      // was true about what this page does and misleading about what it means.
      ro.textContent = '';
      [ _('Fan-On') + ' ', E('strong', {}, [ s.fan_on + ' °C' ]), ', ' + _('Warning') + ' ',
        E('strong', {}, [ s.warn + ' °C' ]), s.warn_live === 0 ? ' ' + _('(not passed to the daemon)') : ''
      ].forEach(p => ro.appendChild(p.nodeType ? p : document.createTextNode(p)));

      const lines = [];
      // The backend reads gl_fan's init script to see which UCI options it
      // actually passes to the daemon. On GL.iNet firmware 4.9.1 it
      // passes only the fan-on target, so the minimum never reaches the
      // process. That does NOT make it useless — it is what GL's own admin
      // page uses as the lower bound of its fan slider, which is the reason
      // that slider refuses to go below 70 out of the box. Say what it does
      // control, rather than implying it controls nothing.
      if (s.min_live === 0)
        lines.push(_('The gl_fan daemon is started with the Fan-On target only, so the minimum is not passed to it. What the minimum sets is the lower bound of the fan slider on GL’s own admin page — the floor that otherwise stops you choosing a lower Fan-On there.'));
      if (!s.running)
        lines.push(_('The gl_fan daemon is not running, so these values are stored but nothing is regulating against them.'));
      // A snapshot baseline is honestly weaker than /rom, and the difference
      // matters: it was taken from whatever state the files were in the first
      // time this ran, which is only "factory" if nothing had patched them
      // before. Say so rather than letting "restore factory defaults" imply
      // more than it can deliver.
      if (s.baseline === 'snapshot')
        lines.push(_('No read-only firmware copy (/rom) on this device — "factory" here means the state these files were in when this package first touched them.'));
      lines.push(_('Restoring factory defaults also puts GL’s own admin web-UI files back, which removes any other patch applied to them.'));
      note.textContent = lines.join('\n');
    };

    // The backend may have taken a while (it gunzips and rewrites firmware
    // bundles, then restarts the daemon) and the ubus call can time out while
    // the work still completes. So every path — success, refusal and error —
    // ends by re-reading the real state rather than by trusting what was asked
    // for, and the message says what is actually configured now.
    let apply = null, reset = null;
    const busy = on => { apply.disabled = on; reset.disabled = on; };
    const reread = okText => self.mutate('getSetpoints', null, 8000).then(fresh => {
      if (self._destroyed) return;
      if (fresh && fresh.supported) paintAll(fresh);
      if (okText) msg.textContent = okText;
      busy(false);
    }).catch(() => { busy(false); });
    const failed = why => {
      msg.textContent = _('Setpoints:') + ' ' + why;
      return reread(null);
    };

    apply = button(_('Apply setpoints'), DO, () => {
      const lo = parseInt(fMin.input.value, 10);
      const hi = parseInt(fMax.input.value, 10);

      if (!(lo >= 0 && lo <= limit) || !(hi >= 0 && hi <= limit)) {
        msg.textContent = _('Setpoints must be between 0 and') + ' ' + limit + ' °C.';
        return;
      }
      if (!(hi > lo)) {
        msg.textContent = _('Maximum must be above minimum.');
        return;
      }
      // 90 °C is where stock firmware stops on purpose. Past it the operator
      // is choosing to run hotter than the vendor allows for, so the choice is
      // made explicitly rather than by a slider drifting.
      if (hi > 90 && !window.confirm(
            _('A maximum above 90 °C lets the fan controller be told to tolerate temperatures the firmware normally refuses. Most silicon is rated to about 105 °C; past that you risk throttling or an emergency shutdown.') +
            '\n\n' + _('Set the maximum to') + ' ' + hi + ' °C?'))
        return;

      busy(true);
      msg.textContent = _('Applying…');

      // The web-UI opt-in is a preference, so it is written through LuCI's uci
      // module on the same authenticated path as the fields above — not passed
      // as an argument to the setpoint call. The backend reads it when it runs,
      // so it has to be committed BEFORE the call, not alongside it.
      const want = uiCheck ? (uiCheck.checked ? '1' : '0') : null;
      const pre = (want === null || want === String(sp.ui_patch ? 1 : 0))
        ? Promise.resolve()
        : uci.load('temp_history')
             .then(() => { uci.set('temp_history', 'main', 'glfan_ui_patch', want); return uci.save(); })
             .then(() => uci.apply());

      pre.then(() => self.mutate('setSetpoints', { min: lo, max: hi }, 60000))
        .then(d => {
          if (d && d.status === 'error') return failed(d.error || _('unknown error'));
          // "adjusted" names the values the backend had to move to keep the
          // hierarchy intact. Silently moving someone's Fan-On target and not
          // saying so is how a fan ends up behaving differently for no visible
          // reason.
          let t = _('Applied.');
          if (d && d.adjusted)
            t += ' ' + _('Adjusted to fit the new range:') + ' ' + d.adjusted + '.';
          if (d && d.ui_patched)
            t += ' ' + _('Hard-reload GL’s admin page (Ctrl-Shift-R) to see it there.');
          return reread(t);
        })
        .catch(e => failed(reason(e)));
    });

    reset = button(_('Restore factory defaults'), '', () => {
      if (!window.confirm(
            _('Restore the firmware’s factory fan setpoints?') + '\n\n' +
            _('This puts back /lib/functions/gl_util.sh, the gl_fan config and GL’s admin web-UI files from the firmware image, removing any other patch applied to them.')))
        return;
      busy(true);
      msg.textContent = _('Restoring…');
      self.mutate('resetSetpoints', null, 60000)
        .then(d => (d && d.status === 'error')
          ? failed(d.error || _('unknown error')) : reread(_('Factory defaults restored.')))
        .catch(e => failed(reason(e)));
    });

    paintAll(sp);
    return E('div', { class: 'th-setp' }, kids([
      E('h4', {}, [ _('Fan setpoints of the firmware') + ' (gl_fan' + (sp.model ? ', ' + sp.model : '') + ')' ]),
      fMin.node, fMax.node,
      formRow(_('Carried through'), [ ro ]),
      uiCheck ? formRow(_('GL’s own admin page'), [ uiCheck,
        E('label', { for: 'th-set-spui' }, [ _('Widen the range of the slider there too') ]) ]) : null,
      formRow('', [ apply, reset, msg ], note)
    ]));
  },

  // ── Fan control ────────────────────────────────────────────────────────
  // The helper may apply a floor rather than the exact value asked for, so
  // the state is read again afterwards rather than assumed.
  fanCall(kind, arg, btn) {
    if (this._fanBusy) return;
    this._fanBusy = true;
    btn.disabled = true;
    const fail = why => this.showBanner(_('Fan control:') + ' ' + why);
    this.mutate(kind, arg, 10000)
      .then(d => {
        if (d && d.status === 'error') { fail(d.error || _('unknown error')); return; }
        this.showBanner('');
        return this.refresh();
      })
      .catch(e => fail(reason(e)))
      .then(() => { this._fanBusy = false; btn.disabled = false; });
  },

  // Returns null when there is nothing to control, so a passively cooled
  // router shows no fan UI at all rather than a dead widget.
  buildFanControl(data) {
    const st = data.fan_state;
    if (!st || !st.controllable || !st.control_enabled) return null;
    const self = this;

    const mode   = E('span', { class: 'th-fan-mode th-fan-auto' }, '…');
    const slider = E('input', {
      type: 'range', class: 'th-fan-slider',
      min: String(st.min_percent != null ? st.min_percent : 25),
      max: '100', step: '5', value: '50',
      'aria-label': _('Fan speed percent')
    });
    const pct   = E('span', { class: 'th-fan-pct' }, '50%');
    const note  = E('div', { class: 'cbi-value-description' });
    const apply = button(_('Set'), DO, b => {
      const v = parseInt(slider.value, 10);
      if (!(v >= 0 && v <= 100)) return;
      els.dragging = false;
      self.fanCall('setFan', { percent: v, minutes: st.default_minutes || 30 }, b);
    });
    const auto = button(_('Back to automatic'), '', b => {
      els.dragging = false;
      self.fanCall('autoFan', null, b);
    });

    const els = { mode: mode, slider: slider, pct: pct, apply: apply, auto: auto, note: note, dragging: false };
    this._fanEls = els;

    slider.addEventListener('input', () => { els.dragging = true; pct.textContent = slider.value + '%'; });
    slider.addEventListener('change', () => { els.dragging = false; });

    return makePanel(_('Fan control'), 'th-fan-box', [
      formRow(_('Now'), [ mode ]),
      formRow(_('Speed'), [ slider, pct, apply, auto ], note)
    ]);
  },

  // ── Events ─────────────────────────────────────────────────────────────
  // Threshold crossings, fan stalls, cancelled overrides and series set aside.
  // They are kept in the package's own log as well as in syslog, so a router
  // that shut down from heat can still say so after it has come back.
  //
  // Fetched LAZILY, on first expand, rather than with the page payload. Most
  // visits are "what is it doing right now", and reading the log
  // for a panel nobody opened would be a fork per page load for nothing. It is
  // also deliberately not on the 60-second poller: events are read when asked
  // for, not streamed.
  buildEvents() {
    const self = this;
    this._evtBody = E('div', { class: 'th-evt-body' }, [
      E('div', { class: 'th-evt-empty' }, _('Loading…'))
    ]);
    this._evtLoaded = false;

    const box = makePanel(_('Events'), 'th-evt-box', [
      E('div', { class: 'th-evt-head' }, [
        E('span', { class: 'th-evt-note' },
          _('Threshold crossings, fan stalls and anything else worth knowing about later, newest first. Kept across reboots.')),
        button(_('Refresh'), 'th-evt-refresh', () => self.loadEvents())
      ]),
      this._evtBody
    ]);
    // <details> fires toggle on open AND close; only the first open should
    // fetch. Later opens reuse what is there, and Refresh is how you re-read.
    box.addEventListener('toggle', () => {
      if (box.open && !self._evtLoaded) self.loadEvents();
    });
    return box;
  },

  loadEvents(limit) {
    if (!this._evtBody) return Promise.resolve();
    this._evtLoaded = true;
    return this.mutate('getEvents', limit || 60, 8000)
      .catch(() => ({ supported: false, reason: _('unreachable'), events: [] }))
      .then(r => { this.renderEvents(r); })
      .catch(() => {});
  },

  renderEvents(r) {
    const body = this._evtBody;
    if (!body) return;
    body.textContent = '';

    const evts = (r && Array.isArray(r.events)) ? r.events : [];
    if (!evts.length) {
      // Three different nothings, and they are worth telling apart: a router
      // with no backend, a router with no logread, and — the good one — a
      // router that has simply never run hot.
      const why = (r && r.supported === false && r.reason)
        ? _('Events unavailable: ') + r.reason
        : _('Nothing logged. No sensor has crossed a threshold and no fan has stalled.');
      body.appendChild(E('div', { class: 'th-evt-empty' }, [ why ]));
      return;
    }

    evts.forEach(e => {
      // err is the crit crossings and the stalled fans; warning and notice are
      // the approach and the recovery. Colour follows the same three-way split
      // the cards use, so "red on this page" always means the same thing.
      const lvl = String(e && e.level || '').toLowerCase();
      const cls = (lvl === 'err' || lvl === 'crit' || lvl === 'alert' || lvl === 'emerg')
        ? ' th-evt-err'
        : (lvl === 'warning' || lvl === 'warn') ? ' th-evt-warn' : '';
      body.appendChild(E('div', { class: 'th-evt-row' + cls }, [
        E('span', { class: 'th-evt-ts' }, [ (e && e.t) ? fmtEventTime(e.t) : String(e && e.ts || '') ]),
        E('span', { class: 'th-evt-msg' }, [ String(e && e.msg || '') ])
      ]));
    });

    if (r.total > evts.length)
      body.appendChild(button(_('Show all') + ' ' + r.total, 'th-evt-more', () => this.loadEvents(500)));
  },

  // ── Device / firmware footer ───────────────────────────────────────────
  // Returns null when nothing is known, so a router that answered with an
  // empty object gets no empty bar at the foot of the page.
  //
  // Every field is independently optional: the GL block is absent on vanilla
  // OpenWrt, /tmp/sysinfo/model is absent on a few boards, and a container has
  // neither. Each piece is emitted only if it exists, rather than printing
  // "unknown" three times.
  buildDevice(data) {
    const d = data && data.device;
    if (!d) return null;
    const gl = !d.gl_version ? '' : 'GL ' + d.gl_version + (d.gl_type ? ' ' + d.gl_type : '') +
      (d.gl_build ? ' build ' + d.gl_build : '') + (d.gl_date ? ' (' + d.gl_date + ')' : '');
    const parts = [ d.model, gl, d.openwrt, d.kernel ? 'Linux ' + d.kernel : '' ];
    if (!parts.some(p => p)) return null;
    return E('div', { class: 'th-device' }, kids(parts.map((p, i) => p
      ? E('span', { class: 'th-dev-part' + (i ? '' : ' th-dev-model') }, [ p ]) : null)));
  },

  // ── Ranges ─────────────────────────────────────────────────────────────
  // Every chart follows, because they share one window. Comparing "was it hot
  // because it was busy" across two charts showing two different stretches is
  // exactly the question this page is meant to answer, and answering it wrongly
  // is worse than not offering the button.
  //
  // The uptime chart is the exception in the long-term view: uptime is not in
  // the daily summary, so it goes on showing what there is of it.
  setRange(range) {
    if (!this._chart) return;
    if (range.long) {
      this._win.last(0);
      this.openLong(range);
      return;
    }
    this.closeLong();
    this._longNote.textContent = '';
    this._win.last(range.secs);
  },

  buildRanges(data) {
    const defs = [
      { key:'24h', secs:86400 }, { key:'7d', secs:604800 },
      { key:'full', secs:0 },
      { key:'1y', secs:0, long:true }, { key:'all', secs:0, long:true }
    ];
    this._ranges = defs.map(r => {
      r.btn = E('button', { type: 'button', class: 'th-plain th-range-btn' }, [ r.key ]);
      r.btn.addEventListener('click', () => this.setRange(r));
      return r;
    });
    this._ranges.find(r => r.key === '1y').btn.title =
      _('One average per day, kept for good');
    const all = this._ranges.find(r => r.key === 'all').btn;
    all.textContent = _('All');
    all.style.display = 'none';
    // One for all the charts, since they always show the same stretch.
    this._resetZoom = E('button', { type: 'button', class: 'th-plain th-reset-zoom', style: 'display:none' },
      _('Reset zoom'));
    this._resetZoom.addEventListener('click', () => (this._long ? this._longWin : this._win).last(0));
    this.updateRanges(data);
    this.paintRanges();
    return E('div', { class: 'th-tools' }, [
      this._resetZoom,
      E('div', { class: 'th-ranges', role: 'group', 'aria-label': _('Time range') }, this._ranges.map(r => r.btn))
    ]);
  },

  // How much history there is to choose from follows max_rows.
  updateRanges(data) {
    const rows = data.max_rows || 2880;
    this._ranges.forEach(r => {
      if (r.key === 'full') r.btn.textContent = fmtSpan(rows);
      else if (!r.long) r.btn.style.display = (r.secs / COLLECT_INTERVAL < rows) ? '' : 'none';
    });
  },

  // None is lit while a dragged range is showing: it is not any of them.
  paintRanges() {
    const long = !!this._long, win = long ? this._longWin : this._win;
    const span = win ? win.span() : 0;
    const lit = this._ranges.find(r => !!r.long === long && r.secs === span);
    this._ranges.forEach(r => {
      r.btn.classList.toggle('th-active', r === lit);
      r.btn.setAttribute('aria-pressed', r === lit ? 'true' : 'false');
    });
    if (this._resetZoom) this._resetZoom.style.display = (win && win.picked()) ? '' : 'none';
  },

  toggleLine(chart, series, legend, i) {
    if (!chart || !series[i]) return;
    series[i].hidden = !series[i].hidden;
    legend.paint(series);
    this.fanRoom();
    chart.redraw();
  },

  // ── The page ───────────────────────────────────────────────────────────
  render(data) {
    this._destroyed = false;
    const root = this._root = E('div', { class: 'cbi-map th-root' }, [ E('style', {}, [ STYLE ]) ]);
    const put = nodes => { kids(nodes).forEach(n => root.appendChild(n)); return root; };

    if (!data || data.error || !data.sensors || !data.sensors.length) {
      this.restyle();
      return put([
        pageTitle(_('Temperature History')),
        E('div', { class: 'cbi-map-descr' }, [ data && data.error
          ? _('Error: ') + data.error
          : _('No data yet. The first reading is taken within 15 minutes. To take one now, run /usr/libexec/temp-history/collect-temp-history.sh over SSH and reload this page.') ])
      ]);
    }

    // Apply the payload's thresholds BEFORE anything reads them. The cards
    // colour themselves by them, and buildSettings() seeds its fields from TH —
    // without this both used the compiled-in 65/80 until the first full poll
    // ten minutes later, so a router configured to 70/85 showed the wrong
    // colours (and the wrong numbers in Settings) on load.
    this.applyThresholds(data);
    this._data = data;
    this._gotData = Date.now();
    this._series = [];
    this._fanTop = [];
    this._fanSeen = [];
    this._manual = null;
    this._notice = null;
    this._warnings = [];
    this._sysSeries = [];
    this._win = makeTimeWindow();
    this._longWin = makeTimeWindow();
    this._win.onChange(() => this.paintRanges());
    this._longWin.onChange(() => this.paintRanges());
    // Before anything is on screen, so nothing is seen changing colour.
    this.restyle();

    // ── Title and status ─────────────────────────────────────────────────
    // How old the newest sample is comes first. There is a banner for
    // collection having stopped outright, but until that fires a frozen
    // history is indistinguishable from a quiet one, because the cards keep
    // updating from a direct sensor read. "4 minutes ago" is reassurance and
    // "6 hours ago" is caught by eye before the chart is misread as a flat
    // afternoon.
    const flushBtn = button(_('Flush to Flash'), '', () => this.doFlush());
    flushBtn.id = 'th-flush-btn';
    flushBtn.title = _('Commit the RAM buffer to flash storage now');
    this._ageEl = E('span', { class: 'th-age' });
    this._statusEls = { rows: E('span'), sensors: E('span'), buf: E('span'), flushBtn: flushBtn };
    this._bannerEl = E('div', { class: 'alert-message warning th-banner', style: 'display:none' });

    // ── Cards and charts ─────────────────────────────────────────────────
    this._cardsEl = E('div', { class: 'th-cards' }, this.buildCards(data));

    const about = () => E('span', { class: 'th-h-note' });
    this._chartAbout = about();
    this._sysAbout   = about();
    this._longNote   = E('div', { class: 'th-long-note' });
    this._plot       = E('div', { class: 'th-plot th-plot-main' });
    const uptimePlot = E('div', { class: 'th-plot' });
    const sysPlot    = this.hasSys(data) ? E('div', { class: 'th-plot' }) : null;

    const names = shortNames(data.sensors);
    const fans  = (data.fan_history && data.fan_history.length && data.fans) ? data.fans : [];
    this._legend = makeLegend(
      names.map((n, i) => ({ label: n, title: sensorHint(data.sensors[i]), ink: 'var(--th-s' + (i % LINES.dark.length) + ')' }))
        .concat(fans.map((n, k) => ({ label: n, ink: 'var(--th-f' + (k % 2) + ')' }))),
      'th-litem-',
      i => this.toggleLine(this._chart, this._series, this._legend, i),
      i => this.standOut(this._chart, i === null ? null : names.concat(fans)[i]));
    this._sysLegend = !sysPlot ? null : makeLegend(
      SYSTEM.map(t => ({ label: t.name, ink: 'var(--th-s' + t.ink + ')' })), 'th-sitem-',
      i => this.toggleLine(this._sysChart, this._sysSeries, this._sysLegend, i),
      i => this.standOut(this._sysChart, i === null ? null : SYSTEM[i].name));

    // What the pointer can do, in the words that fit the pointer. The
    // stylesheet shows one of the two.
    const hint = E('div', { class: 'th-hint' }, [
      E('span', { class: 'th-hint-mouse' }, _('Drag to zoom in, double-click to zoom out')),
      E('span', { class: 'th-hint-touch' }, _('Slide a finger along a chart to read it'))
    ]);

    const chartBox = E('div', { class: 'cbi-section th-box' }, [
      E('h3', {}, [ _('Temperatures'), this._chartAbout ]),
      this.buildRanges(data),
      this._plot,
      E('div', { class: 'th-legend' }, this._legend.items.concat([ hint ])),
      this._longNote
    ]);
    const sysBox = !sysPlot ? null : E('div', { class: 'cbi-section th-box' }, [
      E('h3', {}, [ _('CPU and memory'), this._sysAbout ]),
      sysPlot,
      E('div', { class: 'th-legend' }, this._sysLegend.items)
    ]);
    // Current uptime beside the title. The number was only ever readable by
    // hovering the far right-hand end of the plot, which is a lot of mouse
    // travel for the one value most people came to read.
    this._uptimeNowEl = E('div', { class: 'th-tools th-uptime-now' });
    const uptimeBox = E('div', { class: 'cbi-section th-box' }, [
      E('h3', {}, [ _('Uptime'), E('span', { class: 'th-h-note' }, _('Dashed lines mark restarts')) ]),
      this._uptimeNowEl,
      uptimePlot
    ]);

    put([
      pageTitle(_('Temperature History')),
      E('div', { class: 'cbi-map-descr th-descr' }, [
        E('div', { class: 'th-about' }, [
          E('div', {}, _('Live readings, recent history and a long-term view.')),
          E('div', { class: 'th-status' }, [
            this._ageEl, this._statusEls.rows, ' ' + _('from') + ' ', this._statusEls.sensors,
            ', ' + _('one every 15 minutes') + ', ', this._statusEls.buf, '.' ])
        ]),
        E('div', { class: 'th-actions' }, [
          flushBtn,
          // A plain link, not a fetch-and-blob: the browser streams it straight
          // from the CGI, so a 30-day file never has to be held in memory. The
          // same absolute path the fetches use — not L.env.cgi_base, which
          // points at LuCI's own dispatcher rather than this sibling script.
          E('a', { class: 'btn cbi-button th-export', href: CGI_URL + '?export=temp', download: 'temp-history.tsv',
                   title: _('Download the raw 15-minute series as TSV, for a spreadsheet') }, _('Export TSV'))
        ])
      ]),
      E('div', { class: 'th-body' }, kids([
        this._bannerEl,
        this._cardsEl,
        chartBox,
        sysBox,                       // null when the router reported no CPU/memory
        uptimeBox,
        this.buildFanControl(data),   // null on passively cooled hardware
        this.buildEvents(),
        this.buildSettings(data),
        this.buildDevice(data)        // null when the router told us nothing
      ]))
    ]);
    this.updateCards(data);
    this.updateFanControl(data);
    this.updateStatus(data);
    this.checkSchema(data);

    // The charts need a place and a size, and the framework puts the page in
    // after this has returned, normally before the next frame. Retried
    // briefly rather than silently never building them if that ever changes.
    // Everything that would outlive the page is only set up once it is there.
    let tries = 0;
    const begin = () => {
      this._initRaf = null;
      if (this._destroyed) return;
      if (!root.isConnected) {
        if (++tries <= 60) this._initRaf = requestAnimationFrame(begin);
        return;
      }
      const unit = (s, v) => v == null ? '—' : s.fan ? fmtRpm(v) : v.toFixed(1) + ' °C';
      const bare = (s, v) => unit(s, v).replace(/ .*/, '');
      this._chart = makeTimeChart(this._plot, {
        name: _('Temperatures'),
        scale: tempScale,
        lines: () => [ { v: TH.warn, ink: LOOK.warn, text: _('Warning') + ' ' + TH.warn + '°' },
                       { v: TH.crit, ink: LOOK.hot,  text: _('Critical') + ' ' + TH.crit + '°' } ],
        text: (s, v, lo, hi) => unit(s, v) + (lo != null ? '  (' + bare(s, lo) + ' – ' + bare(s, hi) + ')' : '')
      });
      if (sysPlot) this._sysChart = makeTimeChart(sysPlot, {
        name: _('CPU and memory'),
        scale: pctScale, ink: s => s.over ? LOOK.cache : null, text: (s, v) => fmtPct(v)
      });
      this._uptimeChart = makeTimeChart(uptimePlot, {
        name: _('Uptime'),
        scale: uptimeScale, ink: () => LOOK.accent, whole: true, text: (s, v) => fmtUptimeLong(v)
      });
      this.layout();
      this.updateChart(data);
      this.updateUptime(data);
      this.updateSysChart(data);
      this.watch();
    };
    this._initRaf = requestAnimationFrame(begin);
    return root;
  },

  // Fits the page to its own width rather than the window's: how much a theme
  // leaves for it beside a menu is not known here.
  layout() {
    const el = this._cardsEl, w = el ? el.clientWidth : 0;
    if (!w) return;
    const em = LOOK.size || 13, gap = parseFloat(window.getComputedStyle(el).columnGap) || 8;
    el.style.gridTemplateColumns =
      'repeat(' + evenColumns(el.childElementCount, w, em * 10.6, gap) + ', minmax(0, 1fr))';
    this._root.classList.toggle('th-narrow', w < em * 46);
  },

  restyle() {
    readTheme(this._root, this._root.parentElement || document.getElementById('view') || document.body);
    [ this._chart, this._sysChart, this._uptimeChart ].forEach(c => { if (c) c.redraw(); });
  },

  // ── While the page is open ─────────────────────────────────────────────
  watch() {
    let count = 0;
    // poll.add() returns a boolean, not a handle — poll.remove() matches on
    // function identity, so keep a reference to the callback itself.
    //
    // A tab nobody is looking at does not ask. LuCI's own poller keeps going
    // in the background, which is the router reading its sensors once a minute
    // for a page that may have been left open for days.
    //
    // The poller calls this once as soon as it starts, which is right after
    // the page has fetched everything.
    this._pollFn = () => {
      if (this._destroyed || document.hidden || Date.now() - this._gotData < 30000) return Promise.resolve();
      // Or as soon as a manual speed should have run out, which the light
      // answer says nothing about.
      if (++count % 10 === 0 || (this._manual && Date.now() > this._manual.until + 5000)) return this.refresh();
      return this.fetchLive().then(live => {
        if (this._destroyed) return;
        if (live && !live.error) { this._gotData = Date.now(); this.updateCards(live); }
      }).catch(() => {});
    };
    poll.add(this._pollFn, 60);

    // Back in front: catch up at once instead of showing old numbers until the
    // next minute is over.
    this._wakeFn = () => {
      if (this._destroyed || document.hidden || Date.now() - this._gotData < 60000) return;
      this._gotData = Date.now();
      this.refresh();
    };
    document.addEventListener('visibilitychange', this._wakeFn);

    // The theme can change its colours under the page: a switch between light
    // and dark, or settings of its own that apply at once. Read a second time
    // after the change has faded in.
    const changed = () => {
      this._timers.forEach(clearTimeout);
      this._timers = [ 60, 500 ].map(ms => setTimeout(() => { if (!this._destroyed) this.restyle(); }, ms));
    };
    this._themeObs = new MutationObserver(changed);
    this._themeObs.observe(document.documentElement, { attributes: true });
    this._schemeMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    this._schemeFn = changed;
    if (this._schemeMq && this._schemeMq.addEventListener) this._schemeMq.addEventListener('change', changed);

    // Themes that change pages without reloading take the page out and say
    // nothing. Its size going to zero is the sign.
    this._sizeObs = new ResizeObserver(() => { if (this._root.isConnected) this.layout(); else this.destroy(); });
    this._sizeObs.observe(this._root);
  },

  handleSaveApply: null,
  handleSave:      null,
  handleReset:     null,

  destroy() {
    this._destroyed = true;

    // LuCI's poll registry is global — entries added by a view are NOT
    // removed when you navigate away from it. Without this the 60s poller
    // kept hitting the CGI (forking sh + awk on the router) for the rest of
    // the browser session, and every tenth tick pulled the full history.
    if (this._pollFn) { poll.remove(this._pollFn); this._pollFn = null; }
    if (this._wakeFn) { document.removeEventListener('visibilitychange', this._wakeFn); this._wakeFn = null; }
    if (this._schemeMq && this._schemeMq.removeEventListener) this._schemeMq.removeEventListener('change', this._schemeFn);
    if (this._themeObs) this._themeObs.disconnect();
    if (this._sizeObs)  this._sizeObs.disconnect();
    this._timers.forEach(clearTimeout);
    if (this._initRaf !== null) { cancelAnimationFrame(this._initRaf); this._initRaf = null; }
    [ '_chart', '_sysChart', '_uptimeChart' ].forEach(k => { if (this[k]) { this[k].destroy(); this[k] = null; } });

    [ '_schemeMq', '_themeObs', '_sizeObs', '_statusEls', '_bannerEl', '_fanEls', '_cards', '_cardsEl', '_ageEl',
      '_evtBody', '_uptimeNowEl', '_chartAbout', '_sysAbout', '_longNote', '_long', '_legend', '_sysLegend',
      '_plot', '_resetZoom' ].forEach(k => { this[k] = null; });
    this._ranges = [];
    this._timers = [];
  }
});
