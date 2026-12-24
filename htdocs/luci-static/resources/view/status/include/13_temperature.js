// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Void
'use strict';
'require baseclass';
'require rpc';

// Lettering and lines take the colour the section already has, fainter where
// they matter less. That is right on any theme, light or dark, without having
// to find out which one it is. Only the accent has to be looked up, see
// readTheme().
const STYLE = `
  .ts-grid {
    display: grid; gap: .75em;
    grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr));
  }
  .ts-card { position: relative; min-width: 0; padding: .75em .9em .95em; border-radius: var(--ts-round, 8px); }
  .ts-card::before {
    content: ""; position: absolute; left: 0; top: 0; right: 0; bottom: 0;
    border: 1px solid currentColor; border-radius: inherit; opacity: .2; pointer-events: none;
  }
  .ts-card.ts-warm::before { border-color: var(--ts-warn); opacity: 1; }
  .ts-card.ts-hot::before  { border: 2px solid var(--ts-hot); opacity: 1; }
  .ts-name {
    font-size: .95em; font-weight: 600; line-height: 1.35; opacity: .8;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .ts-val { margin: .1em 0 .2em; font-size: 1.9em; font-weight: 700; line-height: 1.2; white-space: nowrap; }
  .ts-num { color: var(--ts-accent); transition: color .3s; }
  .ts-warm .ts-num { color: var(--ts-warn); }
  .ts-hot  .ts-num { color: var(--ts-hot); }
  .ts-unit { margin-left: .25em; font-size: .5em; font-weight: 600; opacity: .8; }
  .ts-bar { position: relative; height: 4px; border-radius: 9px; overflow: hidden; }
  .ts-bar::before {
    content: ""; position: absolute; left: 0; top: 0; right: 0; bottom: 0;
    background: currentColor; opacity: .16;
  }
  .ts-bar-fill {
    position: relative; height: 100%; border-radius: 9px; background: var(--ts-bar);
    transition: width .6s ease;
  }
  .ts-warm .ts-bar-fill { background: var(--ts-warn); }
  .ts-hot  .ts-bar-fill { background: var(--ts-hot); }
`;

// ── The theme's accent ────────────────────────────────────────────────────
// The bars sit directly under LuCI's memory bars, and a colour that is right
// in one theme is wrong in the next. So none is picked here: a real LuCI
// progress bar in a real LuCI card is put on the page for a moment, out of
// sight, and whatever the theme paints it with is used for the bars and for
// the numbers above them. Any theme, no special cases.

// Any colour a stylesheet can hold, as [ r, g, b, alpha ]; null for none. The
// browser does the reading: next to rgb() there are lab(), oklch() and
// color(), and themes do use them.
let dab = null;
function parseColor(css) {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(css || '');
  if (m) return [ +m[1], +m[2], +m[3], m[4] == null ? 1 : m[4] / (m[5] ? 100 : 1) ];
  if (!css || css === 'none') return null;
  try {
    if (!dab) {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      dab = c.getContext('2d');
    }
    // Something that is no colour at all leaves the previous one in place.
    dab.fillStyle = '#010203'; dab.fillStyle = css;
    if (dab.fillStyle === '#010203') return null;
    dab.clearRect(0, 0, 1, 1); dab.fillRect(0, 0, 1, 1);
    const p = dab.getImageData(0, 0, 1, 1).data;
    return [ p[0], p[1], p[2], p[3] / 255 ];
  } catch (e) { return null; }
}

function mix(a, b, f) { return [0,1,2].map(i => Math.round(a[i] * f + b[i] * (1 - f))); }
function over(top, under) { return top ? mix(top, under, top[3] == null ? 1 : top[3]) : under; }
function paint(c) { return 'rgb(' + c.slice(0, 3).join(',') + ')'; }
function contrast(a, b) {
  const [x, y] = [a, b].map(c => {
    const f = c.slice(0, 3).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2] + 0.05;
  });
  return Math.max(x, y) / Math.min(x, y);
}
// Moved towards the text colour until it can be read. A colour chosen for a
// bar can be too pale for digits.
function readable(c, card, text) {
  for (let f = 1; f > 0; f -= 0.1) {
    const m = mix(c, text, f);
    if (contrast(m, card) >= 3) return m;
  }
  return text;
}

function readTheme(box) {
  const host = document.getElementById('view') || document.body;
  const fill = E('div', { style: 'width:100%;transition:none' });
  const card = E('div', { class: 'cbi-section',
    style: 'position:absolute;left:0;top:0;width:200px;visibility:hidden;transition:none' },
    [ E('div', { class: 'cbi-progressbar' }, [ fill ]) ]);
  host.appendChild(card);
  const cs = window.getComputedStyle(card), fs = window.getComputedStyle(fill);

  // What is behind the digits: whatever the card and its ancestors paint.
  let face = [255, 255, 255];
  const above = [];
  for (let el = card; el && el.nodeType === 1; el = el.parentElement) above.unshift(el);
  above.forEach(el => { face = over(parseColor(window.getComputedStyle(el).backgroundColor), face); });
  const text = over(parseColor(cs.color) || [34, 34, 34], face);

  // A flat colour, or a gradient. Of a gradient the number takes the end that
  // stands out more, because digits cannot be painted with one.
  const image = (fs.backgroundImage && fs.backgroundImage !== 'none') ? fs.backgroundImage : '';
  const accent = (image.match(/[a-z]+\([^()]*\)|#[0-9a-f]{3,8}/gi) || []).map(parseColor)
    .concat([ parseColor(fs.backgroundColor) ])
    .filter(c => c && c[3] > 0.5)
    .sort((a, b) => contrast(b, face) - contrast(a, face))[0] || [37, 125, 224];

  // Amber and red mean something here, so they come from the theme only where
  // it has its own for that.
  const named = (name, or) => {
    fill.style.color = 'var(--' + name + '-color-high, transparent)';
    const c = parseColor(fs.color);
    return paint(readable(c && c[3] ? over(c, face) : or, face, text));
  };
  const set = {
    accent: paint(readable(accent, face, text)), bar: image || paint(accent),
    warn: named('warn', [201, 138, 20]), hot: named('error', [220, 60, 55]),
    round: Math.round(Math.min(16, parseFloat(cs.borderTopLeftRadius) || 6) * 0.8) + 'px'
  };
  card.remove();
  Object.keys(set).forEach(k => box.style.setProperty('--ts-' + k, set[k]));
}

// Changes whenever the theme might have: it switches between light and dark,
// or has settings of its own that apply at once.
function themeState() {
  const r = document.documentElement;
  return Array.prototype.map.call(r.attributes, a => a.name + '=' + a.value).join(' ') +
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

// How many cards go side by side: as many as fit, but so that the rows come
// out even. Seven and one left over looks like a mistake.
function spread(grid) {
  const w = grid.clientWidth, n = grid.childElementCount;
  if (!w || !n) return;
  const cs = window.getComputedStyle(grid), gap = parseFloat(cs.columnGap) || 8;
  const most = Math.max(1, Math.floor((w + gap) / ((parseFloat(cs.fontSize) || 13) * 10.4 + gap)));
  grid.style.gridTemplateColumns = 'repeat(' + Math.ceil(n / Math.ceil(n / most)) + ', minmax(0, 1fr))';
}

// "CPU Temp" is "CPU" under the heading "Temperature", which leaves the room
// to the part of a name that tells it from the others. The whole name is in
// the tooltip. Unless two of them would then read the same.
function shortNames(names) {
  const cut = names.map(n => String(n).replace(/\s+temp(erature)?$/i, ''));
  return cut.every((n, i) => n && cut.indexOf(n) === i) ? cut : names;
}

// Names go in as [ name ], never as a bare string: LuCI's E() assigns a bare
// string to innerHTML, and they come from files on the router.
function makeCard(label, title, unit, bar) {
  const num  = E('span', { class: 'ts-num' }, '—');
  const val  = E('div', { class: 'ts-val' }, [ num, E('span', { class: 'ts-unit' }, [ unit ]) ]);
  const fill = E('div', { class: 'ts-bar-fill', style: 'width:0%' });
  const node = E('div', { class: 'ts-card' }, [ E('div', { class: 'ts-name', title: title }, [ label ]), val ]
    .concat(bar ? [ E('div', { class: 'ts-bar' }, [ fill ]) ] : []));
  return {
    node: node,
    now(text, exact, part, state) {
      num.textContent = text;
      val.title = exact;
      node.className = 'ts-card' + (state ? ' ts-' + state : '');
      fill.style.width = Math.max(0, Math.min(100, part || 0)) + '%';
    }
  };
}

const SYSTEM = [
  { key: 'cpu',        label: _('CPU usage') },
  { key: 'mem',        label: _('RAM used') },
  { key: 'mem_cached', label: _('RAM + cache') }
];

return baseclass.extend({
  title: _('Temperature'),
  viewName: 'temp-status',

  callStatus: rpc.declare({
    object: 'luci.temp-status',
    method: 'getStatus',
    expect: { '': {} }
  }),

  _useCgi: false,
  _box: null,      // what is on the page, and the cards in it
  _grid: null,
  _cards: null,
  _made: '',       // which readings they were made for
  _theme: '',      // and what the theme was like when it was last looked at
  _sizeObs: null,

  load() {
    // Prefer ubus: rpcd's ucode plugin keeps the script compiled and
    // resident, so this costs no fork at all. Falls back to the CGI's
    // ?live=1 endpoint (same shape, same temp-sensors.conf ordering)
    // when ubus is unavailable — e.g. OpenWrt 21.02, where ucode isn't
    // present until 22.03+ and luci.temp-status never registers.
    //
    // The ubus-vs-CGI choice is cached after the first *rejection*
    // (object truly not found) so a 21.02 router isn't retrying a
    // failing ubus call every poll. A successful-but-empty response
    // (e.g. temp-sensors.conf not written yet on first boot) does NOT
    // flip the cache — it just renders nothing this frame and tries
    // ubus again next poll, same as before.
    if (this._useCgi) {
      return fetch('/cgi-bin/get-temp-history.cgi?live=1')
        .then(r => r.ok ? r.json() : null)
        .catch(() => null);
    }
    return this.callStatus().catch(() => {
      this._useCgi = true;
      return fetch('/cgi-bin/get-temp-history.cgi?live=1')
        .then(r => r.ok ? r.json() : null)
        .catch(() => null);
    });
  },

  // The Overview page calls this every few seconds and replaces what is there
  // with what it gets back. Nothing comes back while the cards are in place:
  // they are brought up to date where they are, so the bars move to a new
  // value instead of being drawn again from scratch.
  render(data) {
    if (!data || !data.sensors || !data.sensors.length) return;
    const fans = data.fans || [];
    const made = JSON.stringify([ data.sensors, fans, !!data.sys_now ]);
    const there = !!this._box && this._box.isConnected && this._made === made;
    if (!there) {
      this._made = made;
      this._theme = '';
      this.build(data.sensors, fans, !!data.sys_now);
    }
    const theme = themeState();
    if (this._theme !== theme) {
      this._theme = theme;
      try { readTheme(this._box); } catch (e) { /* the cards are still readable without it */ }
    }
    this.update(data);
    if (!there) return this._box;
    spread(this._grid);
  },

  build(sensors, fans, sys) {
    const short = shortNames(sensors);
    this._cards = {
      temps: sensors.map((name, i) => makeCard(short[i], name, '°C', true)),
      fans:  fans.map(name => makeCard(name, name, 'rpm', false)),
      sys:   sys ? SYSTEM.map(t => makeCard(t.label, t.label, '%', true)) : []
    };
    this._grid = E('div', { class: 'ts-grid' },
      this._cards.temps.concat(this._cards.fans, this._cards.sys).map(c => c.node));
    this._box = E('div', { class: 'ts-box' }, [ E('style', {}, [ STYLE ]), this._grid ]);

    // Its width is only known once it is on the page.
    if (this._sizeObs) this._sizeObs.disconnect();
    if (window.ResizeObserver) {
      this._sizeObs = new window.ResizeObserver(() => spread(this._grid));
      this._sizeObs.observe(this._grid);
    }
  },

  update(data) {
    // Thresholds come from uci (temp_history.main) via the ubus backend.
    // The CGI's ?live=1 fallback does not carry them — that endpoint runs
    // every 60s and deliberately skips the uci read — so 21.02 routers keep
    // the compiled-in defaults here.
    const num  = (v, d) => { const n = parseFloat(v); return (n > 0) ? n : d; };
    const warm = num(data.warn, 65);
    const hot  = Math.max(num(data.crit, 80), warm + 1);

    // A sensor that cannot be read reports 0.
    this._cards.temps.forEach((c, i) => {
      const v = data.current ? parseFloat(data.current[i]) : NaN, ok = v > 0;
      c.now(ok ? String(Math.round(v)) : '—', ok ? v.toFixed(1) + ' °C' : '', ok ? (v - 20) / 80 * 100 : 0,
        ok && v >= hot ? 'hot' : ok && v >= warm ? 'warm' : '');
    });

    // Fans are not sensors, so they get cards of their own. -1 or null means
    // no tachometer; 0 means the fan has stopped, which must not read as "—".
    this._cards.fans.forEach((c, k) => {
      const raw = data.fan_rpm ? data.fan_rpm[k] : null, n = raw == null ? NaN : parseInt(raw, 10);
      c.now(n >= 0 ? String(n) : '—', n >= 0 ? n + ' rpm' : '', 0, '');
    });

    // CPU and memory, from sys_now — the same three numbers the Temperature
    // page shows, but WITHOUT the records: this widget is a glance at the
    // current state, and the records live on the page that keeps them.
    //
    // cpu is null until a baseline exists (the first poll after a reboot, or
    // the first ever), and 0 is a real reading — an idle router — so only null
    // and a negative become the em dash.
    this._cards.sys.forEach((c, j) => {
      const n = parseFloat(data.sys_now[SYSTEM[j].key]), ok = n >= 0;
      c.now(ok ? String(Math.round(n)) : '—', ok ? n.toFixed(1) + ' %' : '', ok ? n : 0, '');
    });
  }
});
