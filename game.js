'use strict';
/* ======================================================================
   PET PIXEL CAFE

   Sections
     1.  Config and data
     2.  Helpers (math, easing, colour)
     3.  Pixel art toolkit
     4.  Icons
     5.  3D sculptor (turns simple 3D shapes into shaded pixel art)
     6.  Animals
     7.  View and layout (responsive)
     8.  Audio
     9.  Particles
     10. Orders
     11. Shop and upgrades
     12. Customers (walk in, wait, react, walk out)
     13. Drink artwork
     14. Drink builder
     15. Street outside, weather and day/night cycle
     16. Cafe artwork and lighting
     17. Rendering: scene
     18. Rendering: buttons, tray and HUD
     19. Screens (title, end of day, shop)
     20. Game state, economy and saving
     21. Input and main loop

   Units: everything is positioned in "art pixels". View.S converts art
   pixels to real screen pixels, so no other code cares about screen size.
   ====================================================================== */


/* ======================================================================
   1. CONFIG AND DATA
   ====================================================================== */

const CONFIG = {
  dayLength: 90,          // seconds per day
  maxStep: 0.05,          // longest frame step, so a hidden tab never jumps ahead
  openHour: 6,            // clock time at the start of the day...
  closeHour: 23,          // ...and at the end
  lastOrder: 0.955,       // no new customers after this point in the day
  spawnDelay: 0.7,        // pause before the next animal walks in
  patience: { base: 27, perDay: 1.6, min: 12, perItem: 1.2 },
  tip: { base: 0.15, speed: 0.55 },   // share of the price; speed part scales with patience left
  perfectAt: 0.72,        // patience left for a drink to count as "perfect"
  comboStep: 0.25,        // each correct drink in a row adds this to the multiplier
  comboMax: 3,
  milestones: [10, 25, 50, 100, 200, 350, 500],   // total drinks served that earn confetti
};

const FONT = '"Press Start 2P", monospace';

const COLOR = {
  ink: '#3b2018',
  paper: '#fbebcd', paperDark: '#e3c596', paperLine: '#4b2a1d',
  wood: '#7a4c33', woodLight: '#9a6544', woodDark: '#4a2b1d', woodLine: '#20100b',
  cream: '#ffeccb', amber: '#ffc566', coin: '#ffd257',
};

const CANDY = ['#ff8a7a', '#7cc7e8', '#ffd257', '#9ccf74', '#d9a0e8'];

/* Cups are drawn from these numbers: h = height, top/bot = widths. */
const CUPS = {
  mug:  { h: 30, top: 30, bot: 28, round: true, handle: true,
          rim: '#f0d9b5', glass: '#e7c79b', line: '#5a3323' },
  tall: { h: 38, top: 26, bot: 20,
          rim: '#d3e6e6', glass: '#b3d0d2', line: '#41606a' },
  togo: { h: 36, top: 30, bot: 20, sleeve: '#8d5636',
          rim: '#fff3da', glass: '#dcb07c', line: '#5a3323' },
};

/* deep / mid = the plain drink, milky = the colour once milk is added. */
const BASES = {
  coffee: { deep: '#4a2a1a', mid: '#7a4a2c', milky: '#dcb183' },
  tea:    { deep: '#b4551f', mid: '#e08c3c', milky: '#f3cb98' },
  choco:  { deep: '#3a1c1e', mid: '#65352f', milky: '#bd8672' },
  matcha: { deep: '#4f7333', mid: '#86ad52', milky: '#cfe0a0' },
  berry:  { deep: '#a82f48', mid: '#e0637a', milky: '#f8bfc6' },
};

/* Everything on the menu. Some items stay hidden until bought in the shop. */
const STEPS = [
  { id: 'cup',     title: 'CUP',     color: '#e9a66b', items: ['mug', 'tall', 'togo'] },
  { id: 'base',    title: 'BASE',    color: '#d98a5c', items: ['coffee', 'tea', 'choco', 'matcha', 'berry'] },
  { id: 'milk',    title: 'MILK',    color: '#a9c4c9', items: ['milk'] },
  { id: 'topping', title: 'TOPPING', color: '#dba7a0', items: ['whip', 'sprinkles', 'boba', 'caramel', 'cherry', 'mallow'] },
];

const LABELS = {
  mug: 'MUG', tall: 'TALL', togo: 'TO-GO',
  coffee: 'COFFEE', tea: 'TEA', choco: 'CHOCO', matcha: 'MATCHA', berry: 'BERRY',
  milk: 'MILK', whip: 'WHIP', sprinkles: 'SPRINKLE', boba: 'BOBA',
  caramel: 'CARAMEL', cherry: 'CHERRY', mallow: 'MALLOW',
};

/* What each ingredient adds to the bill, in coins. */
const PRICE = {
  coffee: 5, tea: 5, choco: 6, matcha: 8, berry: 9, milk: 2,
  whip: 2, sprinkles: 2, boba: 3, caramel: 4, cherry: 4, mallow: 4,
};

const stepOf = id => STEPS.find(step => step.items.includes(id)).id;


/* ======================================================================
   2. HELPERS
   ====================================================================== */

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, rate, dt) => lerp(b, a, Math.exp(-rate * dt)); // frame-rate independent ease
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pick = list => list[Math.floor(Math.random() * list.length)];
const hash = n => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

const Ease = {
  outQuad: t => 1 - (1 - t) * (1 - t),
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOut: t => t * t * (3 - 2 * t),
  outBack: t => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  outBounce: t => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};

/* A springy number: set .t (target) or kick() it, then read .v */
class Spring {
  constructor(value = 0, stiffness = 260, damping = 14) {
    this.v = value; this.t = value; this.speed = 0;
    this.stiffness = stiffness; this.damping = damping;
  }
  kick(amount) { this.speed += amount; }
  step(dt) {
    this.speed += ((this.t - this.v) * this.stiffness - this.speed * this.damping) * dt;
    this.v += this.speed * dt;
  }
}

const rgbCache = new Map();
function rgb(color) {
  if (Array.isArray(color)) return color;
  let value = rgbCache.get(color);
  if (!value) {
    if (color[0] === '#') {
      const n = parseInt(color.slice(1), 16);
      value = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    } else value = color.match(/\d+/g).map(Number);            // "rgb(1,2,3)"
    rgbCache.set(color, value);
  }
  return value;
}
const css = c => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const mixRgb = (a, b, t) => {
  a = rgb(a); b = rgb(b);
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
};
const mix = (a, b, t) => css(mixRgb(a, b, t));


/* ======================================================================
   3. PIXEL ART TOOLKIT
   Pix is a tiny grid of colours we can draw shapes on. Sprites are painted
   once, enlarged by a whole number so pixels stay square, and then cached.
   ====================================================================== */

class Pix {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.data = new Array(w * h).fill(null);
  }
  get(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.data[y * this.w + x] : null;
  }
  set(x, y, c) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.data[y * this.w + x] = c;
    return this;
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }
  /* Calls fn(x, y) for every pixel inside a (rotated) oval. */
  eachOval(cx, cy, rx, ry, rot, fn) {
    const reach = Math.ceil(Math.max(rx, ry)) + 1, co = Math.cos(rot), si = Math.sin(rot);
    for (let y = Math.floor(cy - reach); y <= cy + reach; y++) {
      for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const u = dx * co + dy * si, v = dy * co - dx * si;
        if ((u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1) fn(x, y);
      }
    }
  }
  oval(cx, cy, rx, ry, c, rot = 0) {
    this.eachOval(cx, cy, rx, ry, rot, (x, y) => this.set(x, y, c));
    return this;
  }
  tri(ax, ay, bx, by, cx, cy, c) {
    const side = (x1, y1, x2, y2, x, y) => (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
    const x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.ceil(Math.max(ax, bx, cx));
    const y0 = Math.floor(Math.min(ay, by, cy)), y1 = Math.ceil(Math.max(ay, by, cy));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = side(ax, ay, bx, by, x + 0.5, y + 0.5);
      const q = side(bx, by, cx, cy, x + 0.5, y + 0.5);
      const r = side(cx, cy, ax, ay, x + 0.5, y + 0.5);
      if ((p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0)) this.set(x, y, c);
    }
    return this;
  }
  /* Draws rows of text, one character per pixel. Spaces and dots are empty. */
  rows(x, y, lines, colors) {
    lines.forEach((line, j) => [...line].forEach((ch, i) => {
      if (colors[ch]) this.set(x + i, y + j, colors[ch]);
    }));
    return this;
  }
  /* Wraps everything drawn so far in a one pixel outline. */
  outline(c) {
    const edge = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.get(x, y)) continue;
      if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) {
        edge.push(y * this.w + x);
      }
    }
    edge.forEach(i => { this.data[i] = c; });
    return this;
  }
  /* Draws a separate outlined layer on top, so overlapping parts stay readable. */
  part(line, draw) {
    const layer = new Pix(this.w, this.h);
    draw(layer);
    layer.outline(line);
    layer.data.forEach((c, i) => { if (c) this.data[i] = c; });
    return this;
  }
  render(k) {
    const surface = makeSurface(this.w, this.h, k);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w;) {
        const c = this.get(x, y);
        let run = 1;
        while (x + run < this.w && this.get(x + run, y) === c) run++;
        if (c) box(surface.g, x, y, run, 1, c);
        x += run;
      }
    }
    return surface;
  }
}

function makeSurface(w, h, k) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * k);
  c.height = Math.ceil(h * k);
  const g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, 0, 0);
  return { c, g, w, h, k };
}

function box(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

/* Sprite cache. It is emptied on resize so art is always repainted sharp. */
const Art = {
  cache: new Map(),
  get(key, build) {
    let item = this.cache.get(key);
    if (!item) { item = build(); this.cache.set(key, item); }
    return item;
  },
  sprite(key, w, h, draw) {
    return this.get(key, () => {
      const p = new Pix(w, h);
      draw(p);
      return p.render(View.KS);
    });
  },
  glow(color) {
    return this.get('glow' + color, () => {
      const s = makeSurface(64, 64, 1), [r, g, b] = rgb(color);
      const fade = s.g.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, `rgba(${r},${g},${b},1)`);
      fade.addColorStop(0.25, `rgba(${r},${g},${b},.5)`);
      fade.addColorStop(0.6, `rgba(${r},${g},${b},.13)`);
      fade.addColorStop(1, `rgba(${r},${g},${b},0)`);
      box(s.g, 0, 0, 64, 64, fade);
      return s;
    });
  },
};

/* Draws a sprite. ax/ay is the anchor (0.5, 1 = bottom centre). */
function drawSprite(g, spr, x, y, o = {}) {
  const { ax = 0.5, ay = 0.5, sx = 1, sy = sx, rot = 0, alpha = 1 } = o;
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  if (rot) g.rotate(rot);
  g.scale(sx, sy);
  g.drawImage(spr.c, -spr.w * ax, -spr.h * ay, spr.w, spr.h);
  g.restore();
}

/* Traces a rectangle with chunky stair-step corners. */
const CORNERS = { 1: [1], 2: [2, 1], 3: [3, 1, 1], 4: [4, 2, 1, 1], 5: [5, 3, 2, 1, 1] };
function pixelPath(g, x, y, w, h, r = 3) {
  const cut = CORNERS[r], n = cut.length;
  g.beginPath();
  for (let i = n - 1; i >= 0; i--) { g.lineTo(x + cut[i], y + i + 1); g.lineTo(x + cut[i], y + i); }
  for (let i = 0; i < n; i++) { g.lineTo(x + w - cut[i], y + i); g.lineTo(x + w - cut[i], y + i + 1); }
  for (let i = n - 1; i >= 0; i--) { g.lineTo(x + w - cut[i], y + h - i - 1); g.lineTo(x + w - cut[i], y + h - i); }
  for (let i = 0; i < n; i++) { g.lineTo(x + cut[i], y + h - i); g.lineTo(x + cut[i], y + h - i - 1); }
  g.closePath();
}

/* Outlined panel with a light top edge and a darker lip at the bottom. */
function panel(g, x, y, w, h, { fill, line, lip, shine = 'rgba(255,255,255,.6)', r = 3, depth = 2 }) {
  pixelPath(g, x, y, w, h, r); g.fillStyle = line; g.fill();
  pixelPath(g, x + 1, y + 1, w - 2, h - 2, r); g.fillStyle = lip || fill; g.fill();
  pixelPath(g, x + 1, y + 1, w - 2, h - 2 - (lip ? depth : 0), r); g.fillStyle = fill; g.fill();
  if (shine) box(g, x + r + 2, y + 2, w - r * 2 - 4, 1, shine);
}

/* Text is centred vertically on y. Press Start 2P glyphs are 7/8 tall. */
function text(g, str, x, y, size, color, { align = 'center', outline = null } = {}) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  const tx = align === 'center' ? x + size / 16 : x, ty = y + size * 0.4375;
  if (outline) {
    g.strokeStyle = outline;
    g.lineWidth = Math.max(2, size * 0.38);
    g.lineJoin = 'round';
    g.strokeText(str, tx, ty);
  }
  g.fillStyle = color;
  g.fillText(str, tx, ty);
}

/* Largest size (up to max) at which a string fits a width. */
const fitSize = (str, width, max) => Math.min(max, width / Math.max(1, str.length));


/* ======================================================================
   4. ICONS (20 x 20)
   ====================================================================== */

const ICONS = {
  mug(p) {
    p.part('#5a3323', q => {
      q.rect(14, 7, 3, 8, '#e0b98a').rect(17, 8, 1, 6, '#e0b98a').rect(14, 9, 2, 4, null);
      q.rect(3, 5, 11, 11, '#f0d9b5').rect(4, 16, 9, 1, '#c99a68').rect(11, 6, 3, 10, '#d3a674').rect(3, 5, 11, 2, '#fff0d6').rect(4, 8, 1, 6, '#fff6e6');
    });
    p.rows(6, 9, ['#.#', '###', '.#.'], { '#': '#c94f42' });
  },
  tall(p) {
    p.part('#41606a', q => {
      for (let i = 0; i < 15; i++) { const cut = Math.floor(i / 6); q.rect(5 + cut, 3 + i, 10 - cut * 2, 1, '#b9d6d8'); }
      q.rect(5, 3, 10, 2, '#eaf5f2').rect(12, 5, 1, 11, '#85adb3').rect(7, 6, 1, 7, '#ffffff');
    });
  },
  togo(p) {
    p.part('#5a3323', q => {
      for (let i = 0; i < 13; i++) { const cut = Math.floor(i / 5); q.rect(5 + cut, 5 + i, 10 - cut * 2, 1, '#dcb07c'); }
      q.rect(12, 6, 2, 8, '#c08f5c').rect(4, 4, 12, 2, '#fff3da').rect(6, 2, 8, 2, '#fff3da').rect(6, 9, 8, 5, '#8d5636');
    });
    p.rows(8, 10, ['#..#', '####', '.##.'], { '#': '#ffeccb' });
  },
  coffee(p) {
    const bean = (x, y, rot) => p.part('#2f170e', q => {
      q.oval(x, y, 5.4, 3.8, '#8a5232', rot).oval(x - 0.6, y - 1, 3.6, 1.8, '#b37749', rot);
      for (let i = -4; i <= 4; i++) {
        const bend = Math.sin(i * 0.8) * 0.8;
        q.set(Math.round(x - 0.5 + i * Math.cos(rot) - bend * Math.sin(rot)), Math.round(y - 0.5 + i * Math.sin(rot) + bend * Math.cos(rot)), '#2f170e');
      }
    });
    bean(7, 7, -0.7); bean(12.5, 13, 0.5);
  },
  tea(p) {
    p.part('#8a4a1f', q => {
      q.rect(5, 8, 10, 10, '#fff3dc').rect(7, 6, 6, 2, '#fff3dc').rect(6, 12, 8, 5, '#e08c3c').rect(6, 12, 8, 1, '#ffbf6e').rect(13, 8, 2, 10, '#e9d3ae');
    });
    p.rect(10, 2, 1, 4, '#8a4a1f').rect(11, 2, 3, 1, '#8a4a1f');
    p.part('#46602c', q => q.rect(14, 2, 4, 5, '#9ab95c'));
  },
  choco(p) {
    p.part('#2a1216', q => {
      q.rect(4, 2, 12, 11, '#6d3a33');
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
        q.rect(4 + x * 4, 2 + y * 4, 3, 1, '#9a5f50').rect(7 + x * 4, 2 + y * 4, 1, 4, '#4a2422').rect(4 + x * 4, 5 + y * 4, 4, 1, '#4a2422');
      }
    });
    p.part('#6b1f1c', q => {
      q.rect(3, 11, 14, 7, '#cf4f40').rect(3, 14, 14, 2, '#ffc94f').rect(14, 11, 3, 7, '#a83a30');
      for (let x = 3; x < 17; x += 2) q.set(x, 10, '#ffe9c0');
    });
  },
  matcha(p) {
    p.part('#2f4a1e', q => q.oval(10, 8, 7, 4, '#86ad52').oval(9, 7, 4.6, 2, '#b4d07a'));
    p.part('#5a3323', q => q.rect(3, 9, 14, 4, '#e9d3ae').rect(4, 13, 12, 3, '#d3b083').rect(6, 16, 8, 2, '#b98d5e').rect(3, 9, 14, 1, '#fff3dc'));
    p.part('#2f4a1e', q => q.oval(14.5, 4, 3.2, 1.9, '#9ac763', -0.7));
  },
  berry(p) {
    p.part('#6b1726', q => {
      q.oval(10, 10, 6.5, 5, '#e0435a').tri(4, 11, 16, 11, 10, 19, '#e0435a').oval(8, 9, 2.4, 2, '#f4808c').rect(13, 9, 2, 4, '#b82d45');
    });
    [[7, 12], [10, 10], [13, 12], [9, 15], [11, 13]].forEach(([x, y]) => p.set(x, y, '#ffd98a'));
    p.part('#2f4a1e', q => q.rows(5, 3, ['#..##..#..', '.########.', '..#.##.#..'], { '#': '#86ad52' }));
  },
  milk(p) {
    p.part('#3f5868', q => {
      q.tri(10, 1, 4, 8, 16, 8, '#e6f0ee').rect(7, 2, 6, 2, '#8db9c9').rect(4, 8, 12, 10, '#fffdf6').rect(13, 8, 3, 10, '#d3dfdd').rect(4, 11, 12, 4, '#8db9c9').rect(13, 11, 3, 4, '#6f9fb2');
    });
    p.rows(8, 11, ['#..#', '####', '.##.'], { '#': '#fffdf6' });
  },
  whip(p) {
    p.part('#8c6148', q => {
      q.oval(10, 15, 8, 3.2, '#fff9ee').oval(10, 16, 7.4, 2, '#e6cdb2').oval(10, 11.4, 6, 2.8, '#fff9ee').oval(10.4, 12.6, 5, 1.4, '#e6cdb2');
      q.oval(10, 7.8, 4, 2.4, '#fff9ee').oval(10.4, 8.8, 3, 1.1, '#e6cdb2').oval(10.6, 4.6, 2, 2.2, '#fff9ee').set(11, 1, '#fff9ee');
    });
  },
  sprinkles(p) {
    p.part('#5a3323', q => q.rect(5, 7, 10, 11, '#fff6e2').rect(6, 2, 8, 5, '#cf4f40').rect(6, 2, 8, 1, '#f08a72').rect(13, 7, 2, 11, '#e0cba8'));
    [[6, 9], [9, 8], [12, 10], [7, 12], [10, 11], [6, 15], [9, 14], [12, 13], [11, 16], [8, 16]].forEach(([x, y], i) => {
      p.set(x, y, CANDY[i % 5]).set(x + (i % 2), y + ((i + 1) % 2), CANDY[i % 5]);
    });
    p.set(8, 4, '#6b1f1c').set(11, 4, '#6b1f1c');
  },
  boba(p) {
    [[6, 15], [14, 15], [10, 9], [10, 16], [5.5, 9.5], [14.5, 9.5], [10, 4.5]].forEach(([x, y]) => p.part('#1c0d0e', q => {
      q.oval(x, y, 2.9, 2.9, '#5a3430').set(Math.floor(x - 1), Math.floor(y - 1), '#d3a48c');
    }));
  },
  caramel(p) {
    p.part('#5a2c10', q => {
      q.rect(5, 8, 10, 10, '#d9822e').rect(6, 8, 2, 9, '#f7b55c').rect(12, 8, 3, 10, '#b3621d').rect(7, 5, 6, 3, '#fff0d0').tri(10, 0, 8, 5, 12, 5, '#cf4f40');
    });
    p.rect(6, 11, 8, 4, '#ffeccb').rows(8, 12, ['#..#', '.##.'], { '#': '#8a4a1f' });
  },
  cherry(p) {
    p.rows(6, 2, ['......##', '....##.#', '..##...#', '.#.....#', '.#....#.', '#.....#.'], { '#': '#5c7a34' });
    for (const [x, y] of [[6.5, 13], [13, 14]]) {
      p.part('#5c1018', q => q.oval(x, y, 4, 4, '#d4313f').oval(x - 1.2, y - 1.2, 1.4, 1.2, '#ff9a94').oval(x + 1, y + 2, 2, 1, '#a81f32'));
    }
    p.part('#2f4a1e', q => q.oval(16, 3.5, 2.6, 1.6, '#86ad52', 0.4));
  },
  mallow(p) {
    for (const [x, y, c] of [[3, 10, '#fff8ec'], [10, 11, '#ffd2c4'], [6, 4, '#fff8ec']]) {
      const shade = mix(c, '#b98d6e', 0.35);
      p.part('#8c6148', q => q.rect(x, y, 7, 6, c).rect(x, y, 7, 1, '#ffffff').rect(x + 5, y + 1, 2, 5, shade).rect(x, y + 5, 7, 1, shade));
    }
  },
  bell(p) {
    p.part('#5c3510', q => {
      q.rows(2, 2, ['......####......', '......####......', '.......##.......', '....########....', '..############..', '.##HH########oo.', '.#HH#########oo.', '##H#########ooo#', '##H#########ooo#', '############oooo', 'oooooooooooooooo'],
        { '#': '#f7bf45', H: '#fff3c0', o: '#c9862a' });
    });
    p.part('#33190f', q => q.rect(2, 14, 16, 3, '#7a4c33').rect(2, 14, 16, 1, '#b37a50'));
  },
  trash(p) {
    p.part('#3b1a14', q => {
      q.rect(5, 7, 10, 11, '#ffeccb').rect(3, 4, 14, 2, '#ffeccb').rect(8, 2, 4, 2, '#ffeccb');
      for (const x of [7, 10, 13]) q.rect(x, 9, 1, 7, '#b5523f');
    });
  },
  heart(p) {
    p.part('#5c1418', q => q.rows(4, 5, ['.##...##.', '#HH#.####', '#H#######', '########o', '.######o.', '..####o..', '...##o...', '....o....'], { '#': '#ee6352', H: '#ffc9ae', o: '#c23c3c' }));
  },
  coin(p) {
    p.part('#6b3f10', q => q.oval(10, 10, 7, 7, '#e09a2c').oval(9.5, 9.5, 6.2, 6.2, '#ffd257').oval(10, 10, 4.4, 4.4, '#f0b03a'));
    p.rows(7, 7, ['##.##', '#####', '#####', '.###.', '..#..'], { '#': '#fff0b0' });
  },
  cushion(p) {
    p.part('#4a1a1c', q => {
      q.oval(10, 11, 8.4, 5.6, '#cf4f40').oval(9, 9.4, 6, 3, '#ee8166');
      for (const [x, y] of [[2, 7], [16, 7], [2, 14], [16, 14]]) q.rect(x, y, 2, 2, '#ffc94f');
    });
    p.rows(8, 9, ['#..#', '####', '.##.'], { '#': '#ffeccb' });
  },
  soundOn(p) {
    p.rows(3, 5, ['....##.....', '...###...#.', '######.#..#', '######.#..#', '######.#..#', '######.#..#', '...###...#.', '....##.....'], { '#': '#ffeccb' });
  },
  soundOff(p) {
    p.rows(3, 5, ['....##.....', '...###.....', '######.#.#.', '######..#..', '######..#..', '######.#.#.', '...###.....', '....##.....'], { '#': '#c08a68' });
  },
};
const icon = id => Art.sprite('icon-' + id, 20, 20, ICONS[id]);


/* ======================================================================
   5. 3D SCULPTOR
   A very small 3D renderer. A model is a list of ellipsoids. For every
   pixel we find the nearest surface, light it from the lamp above (with
   real cast shadows) and snap the result to a few tones, so it still reads
   as pixel art. Turning the model (yaw) lets animals look around.
   x = right, y = down, z = towards the viewer.
   ====================================================================== */

const blob = (x, y, z, rx, ry, rz, mat, rot = 0) => ({ x, y, z, rx, ry, rz, mat, rot });

/* A chain of spheres through the given points: ears, tails, limbs. */
function tube(points, r0, r1, mat, flat = 1) {
  const list = [];
  for (let s = 0; s < points.length - 1; s++) {
    const [a, b] = [points[s], points[s + 1]];
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 1.5));
    for (let i = s ? 1 : 0; i <= n; i++) {
      const f = i / n, along = (s + f) / (points.length - 1), r = lerp(r0, r1, along);
      list.push(blob(lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f), r, r, r * flat, typeof mat === 'function' ? mat({ along }) : mat));
    }
  }
  return list;
}

const unit = ([x, y, z]) => { const n = Math.hypot(x, y, z); return [x / n, y / n, z / n]; };
const LAMP = unit([-0.42, -0.74, 0.56]), RIM = unit([0.8, -0.35, -0.45]);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(n => (n + 0.5) / 16);
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
const TONES = 8;

/* Shadow-to-highlight colours for one material. Shadows lean plum, lights lean gold. */
const rampCache = new Map();
function ramp(color) {
  if (!rampCache.has(color)) {
    const base = rgb(color), dark = mixRgb(base.map(v => v * 0.34), '#40182c', 0.36), list = [];
    for (let i = 0; i < TONES; i++) {
      const t = i / (TONES - 1);
      list.push(css(t < 0.66 ? mixRgb(dark, base, Math.pow(t / 0.66, 0.85)) : mixRgb(base, '#fff1c9', (t - 0.66) / 0.34 * 0.6)));
    }
    rampCache.set(color, list);
  }
  return rampCache.get(color);
}

function sculpt(p, shapes, yaw = 0, { ox = 32.5, gloss = 0.1 } = {}) {
  const co = Math.cos(yaw), si = Math.sin(yaw);
  const turn = (x, y, z) => [x * co + z * si, y, z * co - x * si];
  const solids = shapes.map(s => {
    const cr = Math.cos(s.rot), sr = Math.sin(s.rot), [x, y, z] = turn(s.x, s.y, s.z);
    const axes = [turn(cr, sr, 0), turn(-sr, cr, 0), turn(0, 0, 1)], inv = [1 / s.rx, 1 / s.ry, 1 / s.rz];
    const b = axes.map((a, i) => a[2] * inv[i]), l = axes.map((a, i) => (a[0] * LAMP[0] + a[1] * LAMP[1] + a[2] * LAMP[2]) * inv[i]);
    const reach = Math.max(s.rx, s.ry, s.rz) + 0.5;
    return { x: x + ox, y, z, axes, inv, b, l, mat: s.mat, reach2: reach * reach, bb: b[0] * b[0] + b[1] * b[1] + b[2] * b[2], ll: l[0] * l[0] + l[1] * l[1] + l[2] * l[2] };
  });
  const local = (s, dx, dy, dz) => s.axes.map((a, i) => (dx * a[0] + dy * a[1] + dz * a[2]) * s.inv[i]);
  const depth = new Float32Array(p.w * p.h).fill(-999), level = new Float32Array(p.w * p.h), color = new Array(p.w * p.h).fill(null);

  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const px = x + 0.5, py = y + 0.5, i = y * p.w + x;
    let hit = null, z = -999;
    for (const s of solids) {
      const dx = px - s.x, dy = py - s.y;
      if (dx * dx + dy * dy > s.reach2) continue;
      const a = local(s, dx, dy, 0), ab = a[0] * s.b[0] + a[1] * s.b[1] + a[2] * s.b[2];
      const d = ab * ab - s.bb * (a[0] * a[0] + a[1] * a[1] + a[2] * a[2] - 1);
      if (d < 0) continue;
      const t = (Math.sqrt(d) - ab) / s.bb;
      if (s.z + t > z) { z = s.z + t; hit = s; }
    }
    if (!hit) continue;

    const q = local(hit, px - hit.x, py - hit.y, z - hit.z);
    const n = unit([0, 1, 2].map(k => q[0] * hit.inv[0] * hit.axes[0][k] + q[1] * hit.inv[1] * hit.axes[1][k] + q[2] * hit.inv[2] * hit.axes[2][k]));
    const facing = n[0] * LAMP[0] + n[1] * LAMP[1] + n[2] * LAMP[2];

    let shade = 1;                                             // is something between us and the lamp?
    if (facing > 0) for (const s of solids) {
      if (s === hit) continue;
      const a = local(s, px - s.x, py - s.y, z - s.z), al = a[0] * s.l[0] + a[1] * s.l[1] + a[2] * s.l[2];
      const d = al * al - s.ll * (a[0] * a[0] + a[1] * a[1] + a[2] * a[2] - 1);
      if (d > 0 && (-al - Math.sqrt(d)) / s.ll > 1) { shade = 0.35; break; }
    }
    const rim = Math.pow(1 - clamp(n[2], 0, 1), 2) * Math.max(0, n[0] * RIM[0] + n[1] * RIM[1] + n[2] * RIM[2]);
    const spec = Math.pow(Math.max(0, facing), 18) * gloss * shade;
    depth[i] = z;
    level[i] = 0.3 + 0.2 * (0.5 - n[1] * 0.5) + 0.5 * Math.max(0, facing) * shade + rim * 0.45 + spec;
    color[i] = typeof hit.mat === 'function' ? hit.mat({ u: q[0], v: q[1], w: q[2] }) : hit.mat;
  }

  // Crease shadows where one part sits well in front of another, then snap to tones
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const i = y * p.w + x;
    if (!color[i]) continue;
    let front = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < p.w && ny < p.h) front = Math.max(front, depth[ny * p.w + nx] - depth[i]);
    }
    const v = level[i] - (front > 2.2 ? 0.26 : front > 1.3 ? 0.1 : 0);
    const tone = clamp(Math.floor(v * TONES + (bayer(x, y) - 0.5) * 0.55), 0, TONES - 1);
    p.set(x, y, ramp(color[i])[tone]);
  }

  // Dark outline tinted by whatever it touches
  const edge = [];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (p.get(x, y)) continue;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < p.w && ny < p.h && color[ny * p.w + nx]) { edge.push([x, y, mix(color[ny * p.w + nx], '#24101a', 0.78)]); break; }
    }
  }
  edge.forEach(([x, y, c]) => p.set(x, y, c));
  return p;
}


/* ======================================================================
   6. ANIMALS
   Each species is a 3D model plus a face drawn on top. Three fur colours
   each. Fox, panda and penguin are unlocked in the shop.
   ====================================================================== */

const PET = { w: 65, h: 80, sink: 19, turn: 0.2 };   // sink = rows hidden behind the counter, turn = radians per yaw step
const PINK = '#f0958f', EYE = '#26141c', NOSE = '#5a2a30';

const fur = (main, belly, extra) => ({ main, belly, extra });
const mirror = make => [make(-1), make(1)].flat();

/* Round body with a pale tummy, and two little arms. */
const petBody = (c, arm = c.main) => [
  blob(0, 64, 0, 13, 17, 11, q => (q.w > 0.1 && (q.u / 0.66) ** 2 + ((q.v - 0.1) / 0.8) ** 2 < 1 ? c.belly : c.main)),
  ...mirror(s => blob(s * 11.5, 60, 6, 4.2, 9, 4.6, arm, s * -0.18)),
];
const pointyEars = (c, x, y, tipX, tipY, tip = c.main) => mirror(s => [
  ...tube([[s * x, y, 1], [s * tipX, tipY, 0]], 6.6, 1, ({ along }) => (along > 0.62 ? tip : c.main), 0.6),
  ...tube([[s * x, y + 1, 4.4], [s * (tipX - 0.4), tipY + 4.5, 2.4]], 3.8, 0.7, PINK, 0.5),
]);

const SPECIES = {
  cat: {
    tones: [fur('#e8924a', '#fbe3c2', '#b9602a'), fur('#8e93a8', '#eceaf0', '#5f647c'), fur('#f1dcbc', '#fff6e6', '#d49a5c')],
    model: c => [
      ...petBody(c),
      blob(0, 35, 4, 18.5, 14.2, 15, q => (q.v < -0.3 && (Math.abs(q.u) < 0.07 || Math.abs(Math.abs(q.u) - 0.25) < 0.06) && q.w > 0.1) || (Math.abs(q.u) > 0.82 && Math.abs(((q.v + 1) * 5) % 2 - 1) < 0.5 && q.v > 0 && q.v < 0.5) ? c.extra : c.main),
      ...pointyEars(c, 10.5, 26, 14.5, 11),
      ...mirror(s => blob(s * 3.1, 41, 16, 4, 3, 3.4, c.belly)),
      ...tube([[10, 76, -8], [20, 70, -8], [23, 58, -7], [19, 49, -7]], 3.4, 2.8, ({ along }) => (along > 0.72 ? c.extra : c.main)),
      blob(0, 49.5, 2, 11.5, 2.2, 10.5, '#c94f42'), blob(0, 52.5, 12.5, 2.5, 2.5, 2.5, '#ffc94f'),
    ],
    eyes: [8, 34], nose: [0, 38.6, 19.5], mouth: 41.5, blush: [13.5, 40],
  },
  bunny: {
    tones: [fur('#f3e4d8', '#fffaf2', '#f0a79c'), fur('#c79a78', '#f6e2cd', '#ea9d8e'), fur('#e9b3ae', '#fff0ea', '#e0807f')],
    model: c => [
      ...petBody(c),
      blob(0, 37, 4, 17.5, 13.8, 14.5, c.main),
      ...mirror(s => [
        ...tube([[s * 6, 27, 1], [s * 7.6, 15, 0], [s * 9.2, 5, -2]], 4.6, 3.4, c.main, 0.75),
        ...tube([[s * 6.2, 25, 4], [s * 7.6, 15, 2.8], [s * 9, 7, 0.4]], 2.5, 1.6, c.extra, 0.6),
      ]),
      ...mirror(s => blob(s * 3.1, 43, 15.6, 3.8, 2.9, 3.2, c.belly)),
      ...[0, 1, 2, 3, 4].map(i => blob(11 + Math.cos(i * 1.257) * 2.7, 26.5 + Math.sin(i * 1.257) * 2.7, 13, 1.9, 1.9, 1.4, '#fff3d6')),
      blob(11, 26.5, 14.6, 1.7, 1.7, 1.4, '#ffb93f'),
    ],
    eyes: [8, 36], nose: [0, 40.8, 18.8], mouth: 43.5, teeth: true, blush: [13, 42],
  },
  bear: {
    tones: [fur('#b9794a', '#eccb9f', '#eccb9f'), fur('#7d4c34', '#d1a27c', '#d1a27c'), fur('#ecdcc6', '#fffaf0', '#e8b7a4')],
    model: c => [
      ...petBody(c),
      ...mirror(s => [blob(s * 13.4, 23.5, 0, 6.2, 6.2, 4.6, c.main), blob(s * 13.4, 24, 3.2, 3.6, 3.6, 2.4, c.extra)]),
      blob(0, 36, 4, 18.8, 14.6, 15, c.main),
      blob(0, 41.6, 15, 7.8, 5.6, 6, c.belly),
      blob(0, 38.9, 20.6, 2.9, 1.9, 1.6, NOSE),
      blob(0, 50.5, 2, 13, 3, 11.6, q => (Math.abs((Math.atan2(q.u, q.w) * 3.2) % 1) < 0.28 ? '#f3dba8' : '#4f8a78')),
      ...tube([[6, 51, 11.5], [7.4, 61, 12.5]], 2.8, 3.2, ({ along }) => (along > 0.6 && along < 0.85 ? '#f3dba8' : '#4f8a78'), 0.6),
    ],
    eyes: [8, 34], mouth: 43.4, blush: [14, 41],
  },
  frog: {
    gloss: 0.3,
    tones: [fur('#86b452', '#eef0bd', '#e0a33a'), fur('#5fa88a', '#def0d0', '#d96d55'), fur('#c9b04a', '#f8efc0', '#7a9c4c')],
    model: c => [
      ...petBody(c),
      blob(0, 38, 4, 20, 12.6, 15, c.main),
      ...mirror(s => blob(s * 10.6, 26.5, 5, 6.8, 6.8, 6.4, c.main)),
      ...mirror(s => tube([[s * 1, 51, 12.5], [s * 7.5, 51, 11.5]], 1.4, 3.5, c.extra, 0.7)), blob(0, 51, 13.6, 2, 2.2, 2, '#fff0cc'),
    ],
    eyes: [10.6, 26, 11.6], mouth: 41.5, wide: true, blush: [14.5, 40.5],
  },
  fox: {
    shop: true, tip: 0.2,
    tones: [fur('#dd7433', '#fff1dc', '#42242a'), fur('#b9b4b8', '#ffffff', '#4a4450'), fur('#a8533a', '#fbe3c8', '#2c1a22')],
    model: c => [
      ...petBody(c, c.extra),
      blob(0, 36, 4, 18.4, 13.8, 15, q => (q.v > 0.12 && Math.abs(q.u) > 0.2 - q.v * 0.2 && q.w > -0.2 ? c.belly : c.main)),
      ...pointyEars(c, 11, 26, 15, 9, c.extra),
      ...tube([[0, 41, 14], [0, 42, 21]], 5, 2.7, c.belly), blob(0, 40.4, 23.4, 1.9, 1.5, 1.4, NOSE),
      ...tube([[8, 76, -8], [20, 70, -8], [25, 58, -8], [22, 46, -8]], 4.2, 4.6, ({ along }) => (along > 0.7 ? c.belly : c.main)),
      blob(22, 43, -8, 2.8, 3.6, 2.8, c.belly),
    ],
    eyes: [8.4, 34.5], mouth: 45.5, blush: [13.6, 41.5],
  },
  panda: {
    shop: true, tip: 0.3,
    tones: [fur('#f6eee2', '#fffdf6', '#3a2c34'), fur('#f3dfc8', '#fff6e8', '#6d4030'), fur('#eee6ee', '#ffffff', '#4c4560')],
    model: c => [
      ...petBody(c, c.extra),
      ...mirror(s => blob(s * 13.6, 23.5, 0, 6.3, 6.3, 4.8, c.extra)),
      blob(0, 36, 4, 18.8, 14.6, 15, q => {
        const x = Math.abs(q.u) - 0.45, y = q.v + 0.1;
        return q.w > 0 && ((x * 0.85 - y * 0.5) / 0.19) ** 2 + ((y * 0.85 + x * 0.5) / 0.36) ** 2 < 1 ? c.extra : c.main;
      }),
      blob(0, 41.6, 15.6, 5.4, 4, 4.6, c.belly), blob(0, 39.4, 20, 2.5, 1.7, 1.5, NOSE),
      blob(0, 50.5, 2, 12.6, 2.8, 11.4, '#d95f45'), ...mirror(s => tube([[0, 52, 13], [s * 4, 57, 13.5]], 1.8, 2.6, '#d95f45', 0.6)),
    ],
    eyes: [8, 34.5], mouth: 43, blush: [13.8, 42],
  },
  penguin: {
    shop: true, tip: 0.4, gloss: 0.2,
    tones: [fur('#39465e', '#fff6e6', '#f2a23c'), fur('#6a7f9c', '#ffffff', '#f0863c'), fur('#4b3a44', '#fff0dc', '#f2a23c')],
    model: c => [
      blob(0, 64, 0, 13.4, 17, 11.4, q => (q.w > 0.05 && (q.u / 0.74) ** 2 + ((q.v - 0.1) / 0.95) ** 2 < 1 ? c.belly : c.main)),
      ...mirror(s => blob(s * 13.4, 60, 2, 3.4, 10, 5, c.main, s * -0.28)),
      blob(0, 36.5, 4, 18, 14.6, 15, q => {
        const x = Math.abs(q.u) - 0.36;
        return q.w > 0 && ((x / 0.42) ** 2 + ((q.v - 0.02) / 0.52) ** 2 < 1 || ((q.u / 0.66) ** 2 + ((q.v - 0.45) / 0.42) ** 2 < 1)) ? c.belly : c.main;
      }),
      blob(0, 39.6, 20, 3.4, 2, 4, c.extra),
      blob(0, 26.6, 3, 15, 8, 13, '#c94f42'), blob(0, 30.4, 4, 17.3, 2.8, 15.2, '#f6dfb4'), blob(0, 17.4, 2, 3.6, 3.6, 3.6, '#f6dfb4'),
    ],
    eyes: [7.4, 36.5], mouth: 44, blush: [12.6, 42],
  },
};

/* Faces are stamped in pixels, but placed on the 3D head so they turn with it. */
function petFace(p, sp, mood, yaw) {
  const co = Math.cos(yaw), si = Math.sin(yaw);
  const stamp = (x, y, z, rows, colors, flip) => {
    const lines = flip ? rows.map(r => [...r].reverse().join('')) : rows;
    p.rows(Math.round(32.5 + x * co + z * si - lines[0].length / 2), Math.round(y - lines.length / 2), lines, colors);
  };
  const ink = { '#': EYE, W: '#ffffff', w: '#e9d8c8' };

  // Eyes
  const [ex, ey, ez = 16.6] = sp.eyes;
  const OPEN = ['.###.', '#WW##', '#WW##', '####w', '.###.'];
  for (const s of [-1, 1]) {
    if (mood === 'blink') stamp(s * ex, ey + 1, ez, ['#...#', '.###.'], ink);
    else if (mood === 'happy') stamp(s * ex, ey, ez, ['..#..', '.###.', '##.##', '#...#'], ink);
    else if (mood === 'angry') {
      stamp(s * ex, ey + 1, ez, ['#W##', '####', '.##.'], ink);
      stamp(s * ex, ey - 2, ez, ['##....', '.####.', '...###'], ink, s > 0);
    } else {
      stamp(s * ex, ey, ez, OPEN, ink);
      if (mood === 'sad' || mood === 'worried') stamp(s * (ex + 0.5), ey - 4.5, ez, ['...##', '.##..'], ink, s > 0);
      if (mood === 'sad') stamp(s * ex, ey + 5, ez, ['Bb', 'BB', 'BB', 'BB'], { B: '#8fd0f0', b: '#e8f8ff' });
    }
    if (Math.abs(yaw) < 0.5) stamp(s * sp.blush[0], sp.blush[1], 10, ['PPPP', 'PPPP'], { P: PINK });
  }

  if (sp.nose) stamp(sp.nose[0], sp.nose[1], sp.nose[2], ['###', '.#.'], { '#': NOSE });

  const red = { '#': '#4a1a24', R: '#a83c48', P: '#f28c8c', W: '#ffffff' }, z = 19, y = sp.mouth;
  if (mood === 'happy') stamp(0, y + 1.5, z, sp.wide ? ['#.........#', '###########', '.#RRRRRRR#.', '..#RPPPR#..', '...#####...'] : ['#######', '#RRRRR#', '.#PPP#.', '..###..'], red);
  else if (mood === 'sad' || mood === 'worried') stamp(0, y + 1, z, ['.###.', '#...#'], red);
  else if (mood === 'angry') stamp(0, y + 1, z, ['.#..#.', '#.##.#'], red);
  else if (sp.wide) stamp(0, y, z, ['#.............#', '.##.........##.', '...#########...'], red);
  else if (sp.teeth) stamp(0, y, z, ['#..#..#', '.#####.', '..#W#..', '..###..'], red);
  else stamp(0, y, z, ['#..#..#', '.##.##.'], red);
}

/* Models are sculpted once per fur colour and angle; moods only redo the face. */
const petModels = new Map();
function petPix(species, tone, yaw) {
  const key = `${species}-${tone}-${yaw}`, sp = SPECIES[species];
  if (!petModels.has(key)) petModels.set(key, sculpt(new Pix(PET.w, PET.h), sp.model(sp.tones[tone]), yaw * PET.turn, sp));
  return petModels.get(key);
}
const petSprite = (species, tone, mood, yaw = 0) => Art.sprite(`pet-${species}-${tone}-${mood}-${yaw}`, PET.w, PET.h, p => {
  p.data = petPix(species, tone, yaw).data.slice();
  petFace(p, SPECIES[species], mood, yaw * PET.turn);
});

/* Height of the animal above the counter, ears included. */
function petHeight(species) {
  const sp = SPECIES[species];
  if (!sp.height) sp.height = PET.h - PET.sink - Math.floor(petPix(species, 0, 0).data.findIndex(Boolean) / PET.w);
  return sp.height;
}

const pawSprite = (species, tone) => Art.sprite(`paw-${species}-${tone}`, 13, 10, p => {
  const c = SPECIES[species].tones[tone], dark = species === 'fox' || species === 'panda' ? c.extra : c.main;
  sculpt(p, [blob(0, 5, 0, 4.6, 3.5, 4, dark)], 0, { ox: 6.5 });
  p.set(5, 7, mix(dark, '#24101a', 0.7)).set(7, 7, mix(dark, '#24101a', 0.7));
});

const rainCloudSprite = () => Art.sprite('rain-cloud', 41, 24, p => {
  sculpt(p, [blob(-10, 14, 0, 8, 6, 6, '#8c93a6'), blob(0, 10.5, 1, 10, 8, 8, '#a9afc0'), blob(10, 14, 0, 8, 6, 6, '#8c93a6'), blob(0, 15.5, 2, 14, 4.6, 6, '#9aa1b3')], 0, { ox: 20.5 });
  p.rect(16, 12, 2, 2, EYE).rect(23, 12, 2, 2, EYE).rows(18, 16, ['.###.', '#...#'], { '#': EYE });
});

const angerSprite = () => Art.sprite('anger', 14, 14, p => {
  p.part('#fff3dc', q => q.rows(2, 2, ['..#...#...', '..#...#...', '###...###.', '..........', '..........', '..........', '###...###.', '..#...#...', '..#...#...'], { '#': '#e0442f' }));
});


/* ======================================================================
   7. VIEW AND LAYOUT
   ====================================================================== */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const View = {
  W: 480, H: 270,     // size of the stage in art pixels
  S: 2,               // screen pixels per art pixel
  K: 2, KS: 3,        // whole-number scales used to paint backgrounds and sprites
  portrait: false,
  L: {},              // positions of everything, rebuilt on resize and after shopping

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const winW = Math.max(1, window.innerWidth), winH = Math.max(1, window.innerHeight);
    const aspect = winW / winH;
    let w, h;

    this.portrait = aspect < 1;
    if (this.portrait) {
      w = 270; h = w / aspect;
      if (h < 440) { h = 440; w = h * aspect; }
      h = Math.min(h, 600);
    } else {
      h = 270; w = h * aspect;
      if (w < 400) { w = 400; h = Math.min(w / aspect, 340); }
      w = Math.min(w, 640);
    }

    this.S = Math.min(winW * ratio / w, winH * ratio / h);
    this.W = Math.ceil(w);
    this.H = Math.ceil(h);
    canvas.width = Math.round(w * this.S);
    canvas.height = Math.round(h * this.S);
    canvas.style.width = canvas.width / ratio + 'px';
    canvas.style.height = canvas.height / ratio + 'px';
    this.K = clamp(Math.ceil(this.S), 1, 8);
    this.KS = clamp(Math.ceil(this.S * 1.3), 2, 10);
    this.refresh();
  },

  refresh() {
    Art.cache.clear();
    this.layout();
  },

  layout() {
    const { W, H, portrait } = this, L = this.L = {};
    this.planRows();
    const rows = L.rows.length;
    L.trayH = portrait ? Math.round(rows === 2 ? clamp(H * 0.29, 136, 170) : clamp(H * 0.345, 168, 200)) : rows === 1 ? 78 : 98;
    L.counterH = portrait ? 30 : 26;
    L.trayY = H - L.trayH;
    L.counterY = L.trayY - L.counterH;       // back edge of the counter; animals stand behind it
    const wall = L.counterY;

    if (portrait) {
      L.petScale = clamp((wall - 130) / 170, 1, 1.35);
      L.cupScale = 1.12;
      L.seatX = Math.round(W * 0.26);
      L.stationX = Math.round(W * 0.66);
      L.window = { x: 12, y: 42, w: Math.round(W * 0.52), h: Math.round(clamp(wall * 0.34, 66, 130)) };
      const boardX = L.window.x + L.window.w + 14;
      L.board = { x: boardX, y: 46, w: W - boardX - 8, h: Math.min(92, L.window.h - 2) };
      L.shelf = { x: 8, y: L.window.y + L.window.h + (wall > 300 ? 52 : 44), w: W - 16 };
      L.lamps = [[W * 0.3, 36], [W * 0.79, 33]];
      L.machineX = null;
      const at = f => ({ x: Math.round(L.shelf.x + L.shelf.w * f), y: L.shelf.y });
      L.decor = { flowers: at(0.07), candles: at(0.2), cake: at(0.37), record: at(0.57) };
      L.jarsFrom = 0.7;
    } else {
      L.petScale = clamp(wall / 166, 0.95, 1.2);
      L.cupScale = L.petScale * 0.96;
      L.seatX = Math.round(W * 0.355);
      L.stationX = L.seatX + Math.round(82 * L.petScale);
      L.window = { x: 14, y: 32, w: Math.round(W * 0.47) - 14, h: wall - 32 - 25 };
      const boardW = Math.round(clamp(W * 0.235, 88, 134));
      L.board = { x: W - 10 - boardW, y: 36, w: boardW, h: Math.round(clamp(wall - 100, 48, 92)) };
      L.shelf = { x: L.board.x + 4, y: L.board.y + L.board.h + 28, w: boardW - 8 };
      L.lamps = [[W * 0.235, 33], [W * 0.5, 30], [Math.min(W * 0.72, L.board.x - 15), 33]];
      L.machineX = Math.round(W * 0.1);
      const from = L.stationX + 54, room = W - 6 - from, at = f => ({ x: Math.round(from + room * f), y: wall + 13 });
      L.decor = { flowers: { x: Math.round(W * 0.225), y: wall + 12 }, candles: at(0.15), cake: at(0.42), record: at(0.79) };
      L.jarsFrom = 0;
    }
    L.lamps = L.lamps.map(([x, y]) => ({ x: Math.round(x), y }));
    L.lights = portrait ? [...L.lamps, { x: Math.round(W * 0.46), y: wall - 78 }] : L.lamps;   // phones need a little extra over the counter
    L.decor.neon = { x: L.window.x + Math.round(L.window.w * 0.2), y: L.window.y + (portrait ? 34 : 38) };

    L.cupY = L.counterY + (portrait ? 20 : 17);
    L.bubble = { w: 118, h: 64, s: portrait ? Math.min(1.15, (W - L.seatX - 48) / 118) : 1 };
    L.bubble.x = Math.min(L.seatX + 37 * L.petScale, W - 5 - L.bubble.w * L.bubble.s);
    L.bubble.y = Math.max(28, L.cupY - 62 * L.cupScale - L.bubble.h * L.bubble.s - (portrait ? 10 : 0));

    L.hooks = Math.max(2, Math.round(W / 96));
    L.coin = { x: W - 88, y: 14 };
    this.placeTiles();
  },

  /* Splits the ingredient groups into rows so tiles stay big enough to tap. */
  planRows() {
    const { W, L, portrait } = this, count = id => available(id).length;
    const total = STEPS.reduce((n, s) => n + count(s.id), 0);
    L.serveW = portrait ? 0 : Math.round(clamp(W * 0.15, 62, 88));
    if (portrait) {
      L.rows = count('base') <= 3 && count('topping') <= 3
        ? [['cup', 'base'], ['milk', 'topping', 'serve']]
        : [['cup', 'serve'], ['base', 'milk'], ['topping']];
    } else {
      const size = (W - 16 - L.serveW - 8 - 24 - (total - 4) * 3) / total;
      L.rows = size >= 33 ? [['cup', 'base', 'milk', 'topping']] : [['cup', 'base'], ['milk', 'topping']];
    }
  },

  placeTiles() {
    const { W, portrait, L } = this, pad = 8, gap = 3, groupGap = 8;
    const labelH = portrait || L.rows.length === 1 ? 13 : 11;
    const groups = row => row.filter(id => id !== 'serve');
    const count = row => groups(row).reduce((n, id) => n + available(id).length, 0);
    const room = W - pad * 2 - (L.serveW ? L.serveW + groupGap : 0);
    const size = Math.min(portrait ? 56 : 47, ...L.rows.map(row =>
      (room - groupGap * (groups(row).length - 1) - gap * (count(row) - groups(row).length) - (row.includes('serve') ? 66 : 0)) / count(row)));
    const width = row => count(row) * size + gap * (count(row) - groups(row).length) + groupGap * (groups(row).length - 1);
    const widest = Math.max(...L.rows.filter(r => !r.includes('serve')).map(width));
    const rowH = (L.trayH - 9) / L.rows.length;

    L.labels = [];
    L.tiles = [];
    L.rows.forEach((row, r) => {
      const top = L.trayY + 8 + r * rowH;
      let x = pad + (room - (row.includes('serve') ? widest : width(row))) / 2;
      for (const id of row) {
        if (id === 'serve') {
          L.serve = { x, y: top + 1, w: pad + (room + widest) / 2 - x, h: rowH - 6 };
          continue;
        }
        const from = x, step = STEPS.find(s => s.id === id);
        for (const item of available(id)) {
          L.tiles.push({ id: item, step, x, y: top + labelH, w: size, h: rowH - labelH - 4 });
          x += size + gap;
        }
        x -= gap;
        L.labels.push({ step, x: from, y: top, w: x - from });
        x += groupGap;
      }
    });
    if (!portrait) L.serve = { x: W - pad - L.serveW, y: L.trayY + 10, w: L.serveW, h: L.trayH - 17 };
    const t = portrait ? 25 : 21;
    L.trash = { x: L.stationX + 26 * L.cupScale, y: L.cupY - t + 2, w: t, h: t };
  },
};


/* ======================================================================
   8. AUDIO
   Every sound is generated on the spot with the Web Audio API.
   ====================================================================== */

const Sound = {
  ctx: null,
  out: null,
  muted: false,

  /* Browsers only allow audio after the first tap or click. */
  unlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!this.ctx && Context) {
      this.ctx = new Context();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  envelope(volume, at, length) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    g.connect(this.out);
    return g;
  },

  tone(from, { to = from, length = 0.1, type = 'triangle', volume = 0.2, delay = 0 } = {}) {
    const at = this.ctx.currentTime + delay, osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    osc.connect(this.envelope(volume, at, length));
    osc.start(at);
    osc.stop(at + length + 0.02);
  },

  pour(length = 0.45) {
    const at = this.ctx.currentTime, size = Math.floor(this.ctx.sampleRate * length);
    const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter();
    noise.buffer = buffer;
    filter.type = 'bandpass';
    filter.Q.value = 2.5;
    filter.frequency.setValueAtTime(500, at);
    filter.frequency.exponentialRampToValueAtTime(1500, at + length);
    noise.connect(filter);
    filter.connect(this.envelope(0.22, at, length));
    noise.start(at);
  },

  play(name) {
    if (this.muted || !this.ctx) return;
    const run = (notes, gap, o) => notes.forEach((n, i) => this.tone(n, { ...o, delay: i * gap }));
    ({
      click: () => this.tone(520, { to: 720, length: 0.06, volume: 0.16 }),
      drop: () => this.tone(760, { to: 420, length: 0.09, volume: 0.16 }),
      pour: () => this.pour(),
      serve: () => run([1318, 1976], 0.05, { length: 0.5, type: 'sine', volume: 0.2 }),
      coin: () => run([988, 1319], 0.06, { length: 0.13, type: 'square', volume: 0.06 }),
      perfect: () => run([784, 988, 1175, 1568], 0.07, { length: 0.2, volume: 0.17 }),
      error: () => run([233, 175], 0.13, { length: 0.2, type: 'sawtooth', volume: 0.08 }),
      angry: () => run([196, 185, 131], 0.1, { length: 0.16, type: 'sawtooth', volume: 0.08 }),
      nope: () => this.tone(190, { to: 150, length: 0.09, type: 'square', volume: 0.07 }),
      buy: () => run([659, 880, 1175], 0.08, { length: 0.22, volume: 0.17 }),
      confetti: () => run([523, 659, 784, 1047, 1319], 0.06, { length: 0.26, volume: 0.14 }),
      dayEnd: () => run([784, 659, 587, 523], 0.16, { length: 0.42, type: 'sine', volume: 0.2 }),
      start: () => run([523, 659, 784], 0.1, { length: 0.28, type: 'sine', volume: 0.2 }),
    })[name]();
  },
};


/* ======================================================================
   9. PARTICLES
   ====================================================================== */

const calmMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const Particles = {
  list: [],

  add(p) {
    if (this.list.length > 500) this.list.shift();
    this.list.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, life: 1, age: 0, size: 2, alpha: 1 }, p));
  },

  heart(x, y) {
    this.add({ kind: 'heart', x, y, vx: rand(-14, 14), vy: rand(-42, -24), drag: 0.8, life: rand(0.9, 1.5), size: rand(0.55, 0.95), phase: rand(0, TAU) });
  },
  sparkle(x, y, color = '#ffe49a') {
    const a = rand(0, TAU), v = rand(20, 70);
    this.add({ kind: 'sparkle', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 10, drag: 3, life: rand(0.5, 0.9), size: rand(1.5, 3.5), color });
  },
  steam(x, y, strength = 1) {
    this.add({ kind: 'steam', x: x + rand(-4, 4), y, vx: rand(-2, 2), vy: rand(-13, -8), life: rand(1.4, 2.3), size: rand(1.4, 2.6), phase: rand(0, TAU), alpha: 0.34 * strength });
  },
  rain(x, y) {
    this.add({ kind: 'rain', x, y, vy: 95, life: 0.32 });
  },
  puff(x, y, dir) {
    this.add({ kind: 'puff', x, y, vx: dir * rand(25, 50), vy: rand(-18, -4), drag: 3, life: rand(0.4, 0.7), size: rand(2, 4) });
  },
  splash(x, y, color, n = 5) {
    for (let i = 0; i < n; i++) this.add({ kind: 'drop', x, y, vx: rand(-34, 34), vy: rand(-62, -25), g: 260, life: rand(0.3, 0.5), size: rand(1, 2.2), color });
  },
  note(x, y) {
    this.add({ kind: 'note', x, y, vx: rand(3, 9), vy: rand(-15, -10), life: 2.4, phase: rand(0, TAU), color: pick(['#ffc566', '#ffeccb', '#f0958f']) });
  },
  text(str, x, y, color = COLOR.cream, size = 8, delay = 0) {
    this.add({ kind: 'text', str, x, y, vy: -26, drag: 1.6, life: 1.5, age: -delay, color, size });
  },

  /* Coins pop out of a happy customer and arc up into the coin counter. */
  coins(x, y, total) {
    const n = Math.min(9, total);
    for (let i = 0; i < n; i++) {
      const value = Math.floor(total * (i + 1) / n) - Math.floor(total * i / n);
      this.add({ kind: 'coin', x, y, from: [x, y], bend: [x + rand(-46, 30), y - rand(30, 74)], life: 0.75, age: -i * 0.06, onEnd: () => Game.coinLanded(value) });
    }
  },

  confetti(amount = 90) {
    const { W } = View;
    for (let i = 0; i < (calmMotion ? amount / 4 : amount); i++) {
      const left = i % 2 === 0;
      this.add({
        kind: 'confetti', x: left ? -4 : W + 4, y: rand(60, 120), vx: (left ? 1 : -1) * rand(60, 520), vy: rand(-230, -60), g: 210, drag: 1.5,
        life: rand(1.8, 3), size: rand(2.4, 4.4), phase: rand(0, TAU), color: pick([...CANDY, '#ffeccb']),
      });
    }
  },

  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      if (p.age < 0) continue;
      p.vy += p.g * dt;
      const slow = Math.exp(-p.drag * dt);
      p.vx *= slow; p.vy *= slow;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    const done = this.list.filter(p => p.age >= p.life);
    this.list = this.list.filter(p => p.age < p.life);
    done.forEach(p => p.onEnd && p.onEnd());
  },

  draw(g) {
    for (const p of this.list) {
      if (p.age < 0) continue;
      const t = p.age / p.life;
      if (p.kind === 'heart') {
        const s = p.size * Ease.outBack(Math.min(1, t * 5));
        drawSprite(g, icon('heart'), p.x + Math.sin(p.phase + p.age * 5) * 3, p.y, { sx: s * 0.75, alpha: clamp((1 - t) * 3, 0, 1) });
      } else if (p.kind === 'sparkle') {
        const s = p.size * Math.sin(Math.min(1, t * 1.1) * Math.PI);
        box(g, p.x - s, p.y - 0.5, s * 2, 1, p.color);
        box(g, p.x - 0.5, p.y - s, 1, s * 2, p.color);
      } else if (p.kind === 'steam') {
        g.globalAlpha = p.alpha * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.05));
        const s = p.size * (1 + t * 1.1), sx = p.x + Math.sin(p.phase + p.age * 3) * 2.5;
        pixelPath(g, sx - s, p.y - s, s * 2, s * 2, s > 3 ? 2 : 1); g.fillStyle = '#fff1dc'; g.fill();
      } else if (p.kind === 'rain') {
        box(g, p.x, p.y, 1, 4, '#8fc4ea');
      } else if (p.kind === 'puff') {
        g.globalAlpha = 1 - t;
        const s = p.size * (1 + t);
        pixelPath(g, p.x - s, p.y - s, s * 2, s * 2, 1); g.fillStyle = '#ffeedb'; g.fill();
      } else if (p.kind === 'drop') {
        box(g, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
      } else if (p.kind === 'note') {
        g.globalAlpha = Math.sin(t * Math.PI);
        const x = p.x + Math.sin(p.phase + p.age * 3) * 3;
        box(g, x, p.y + 4, 3, 2, p.color); box(g, x + 2, p.y - 2, 1, 7, p.color); box(g, x + 3, p.y - 2, 2, 2, p.color);
      } else if (p.kind === 'coin') {
        const e = Ease.inOut(t), q = 1 - e, a = p.from, b = p.bend, c = [View.L.coin.x, View.L.coin.y];
        const x = q * q * a[0] + 2 * q * e * b[0] + e * e * c[0], y = q * q * a[1] + 2 * q * e * b[1] + e * e * c[1];
        drawSprite(g, icon('coin'), x, y, { sx: 0.6 * Math.max(0.15, Math.abs(Math.cos(p.age * 13))), sy: 0.6 });
      } else if (p.kind === 'confetti') {
        g.globalAlpha = clamp((1 - t) * 3, 0, 1);
        const flip = Math.abs(Math.sin(p.phase + p.age * 9));
        box(g, p.x - p.size / 2, p.y - p.size * flip / 2, p.size, Math.max(0.6, p.size * flip), p.color);
      } else if (p.kind === 'text') {
        g.globalAlpha = clamp((1 - t) * 3, 0, 1);
        const s = Ease.outBack(Math.min(1, t * 6));
        g.save(); g.translate(p.x, p.y); g.scale(s, s);
        text(g, p.str, 0, 0, p.size, p.color, { outline: '#2b130d' });
        g.restore();
      }
      g.globalAlpha = 1;
    }
  },
};


/* ======================================================================
   10. ORDERS
   A drink is { cup, base, milk, toppings }, for both orders and creations.
   ====================================================================== */

const emptyDrink = () => ({ cup: null, base: null, milk: false, toppings: [] });
const available = stepId => STEPS.find(s => s.id === stepId).items.filter(id => Shop.unlocked(id));

const Orders = {
  generate(day) {
    // The very first customer keeps it simple so new players can learn.
    if (Game.totalServed === 0 && day === 1) return { cup: 'mug', base: 'coffee', milk: true, toppings: [] };

    const roll = Math.random();
    let count = roll < 0.45 ? 0 : 1;                            // day 1: none or one topping
    if (day >= 2) count = roll < 0.2 ? 0 : roll < 0.85 ? 1 : 2;
    if (day >= 4) count = roll < 0.1 ? 0 : roll < 0.5 ? 1 : 2;
    if (day >= 6) count = roll < 0.25 ? 1 : roll < 0.7 ? 2 : 3;

    const wanted = [...available('topping')].sort(() => Math.random() - 0.5).slice(0, count);
    return {
      cup: pick(available('cup')),
      base: pick(available('base')),
      milk: Math.random() < 0.55,
      toppings: available('topping').filter(id => wanted.includes(id)),
    };
  },

  patienceFor(order, day) {
    const p = CONFIG.patience;
    return (Math.max(p.min, p.base - (day - 1) * p.perDay) + this.list(order).length * p.perItem) * Shop.patienceBoost();
  },

  /* Ingredient ids in the order you would click them. */
  list(d) {
    return [d.cup, d.base, d.milk && 'milk', ...d.toppings].filter(Boolean);
  },

  price(d) { return this.list(d).reduce((sum, id) => sum + (PRICE[id] || 0), 0); },

  compare(order, drink) {
    const missing = this.list(order).filter(id => !this.list(drink).includes(id));
    const extra = this.list(drink).filter(id => !this.list(order).includes(id));
    const full = id => (id === 'sprinkles' ? 'SPRINKLES' : LABELS[id]);
    let message = '';
    if (order.cup !== drink.cup) message = 'WRONG CUP!';
    else if (order.base !== drink.base) message = 'WRONG DRINK!';
    else if (missing.length) message = `FORGOT ${full(missing[0])}!`;
    else if (extra.length) message = `NO ${full(extra[0])} PLEASE!`;
    return { ok: !missing.length && !extra.length, missing, message };
  },

  name(d) {
    const base = {
      coffee: ['COFFEE', 'LATTE'], tea: ['TEA', 'MILK TEA'], choco: ['HOT CHOCO', 'MILK CHOCO'],
      matcha: ['MATCHA', 'MATCHA LATTE'], berry: ['BERRY TEA', 'BERRY MILK'],
    }[d.base][d.milk ? 1 : 0];
    if (d.toppings.length > 2) return 'ULTRA ' + base;
    if (d.toppings.length > 1) return 'DELUXE ' + base;
    const prefix = { whip: 'FLUFFY ', sprinkles: 'PARTY ', boba: 'BOBA ', caramel: 'CARAMEL ', cherry: 'CHERRY ', mallow: 'MALLOW ' }[d.toppings[0]] || '';
    return prefix + base;
  },
};


/* ======================================================================
   11. SHOP AND UPGRADES
   Game.owned maps an item id to how many levels have been bought.
   ====================================================================== */

const Shop = {
  items: [
    { id: 'matcha',  kind: 'drink',   name: 'MATCHA',   note: 'NEW DRINK',    price: [80] },
    { id: 'berry',   kind: 'drink',   name: 'BERRY',    note: 'NEW DRINK',    price: [140] },
    { id: 'caramel', kind: 'topping', name: 'CARAMEL',  note: 'NEW TOPPING',  price: [70] },
    { id: 'cherry',  kind: 'topping', name: 'CHERRY',   note: 'NEW TOPPING',  price: [110] },
    { id: 'mallow',  kind: 'topping', name: 'MALLOW',   note: 'NEW TOPPING',  price: [160] },
    { id: 'cushion', kind: 'boost',   name: 'CUSHION',  note: 'PATIENCE+15%', price: [90, 180, 320] },
    { id: 'fox',     kind: 'pet',     name: 'FOX',      note: 'TIPS +20%',    price: [120] },
    { id: 'panda',   kind: 'pet',     name: 'PANDA',    note: 'TIPS +30%',    price: [200] },
    { id: 'penguin', kind: 'pet',     name: 'PENGUIN',  note: 'TIPS +40%',    price: [300] },
    { id: 'flowers', kind: 'decor',   name: 'FLOWERS',  note: 'TIPS +5%',     price: [50] },
    { id: 'candles', kind: 'decor',   name: 'CANDLES',  note: 'TIPS +5%',     price: [80] },
    { id: 'record',  kind: 'decor',   name: 'RECORDS',  note: 'TIPS +5%',     price: [150] },
    { id: 'cake',    kind: 'decor',   name: 'CAKE',     note: 'TIPS +5%',     price: [200] },
    { id: 'neon',    kind: 'decor',   name: 'NEON PAW', note: 'TIPS +5%',     price: [280] },
  ],
  colors: { drink: '#d98a5c', topping: '#dba7a0', boost: '#8fbf6a', pet: '#e9b45f', decor: '#9db7c4' },

  find(id) { return this.items.find(item => item.id === id); },
  level(id) { return Game.owned[id] || 0; },
  unlocked(id) { return !this.find(id) || this.level(id) > 0; },
  soldOut(item) { return this.level(item.id) >= item.price.length; },
  price(item) { return item.price[this.level(item.id)]; },

  patienceBoost() { return 1 + this.level('cushion') * 0.15; },
  tipBoost(species) {
    const decor = this.items.filter(item => item.kind === 'decor' && this.level(item.id)).length;
    return 1 + decor * 0.05 + (SPECIES[species].tip || 0);
  },
  species() { return Object.keys(SPECIES).filter(s => !SPECIES[s].shop || this.unlocked(s)); },

  buy(id) {
    const item = this.find(id), b = UI.button('buy-' + id);
    if (this.soldOut(item)) return;
    if (Game.coins < this.price(item)) {
      b.shake = 1;
      Sound.play('nope');
      return;
    }
    Game.coins -= this.price(item);
    Game.shownCoins = Game.coins;
    Game.owned[id] = this.level(id) + 1;
    Save.write();
    Sound.play('buy');
    b.lift.kick(6);
    for (let i = 0; i < 18; i++) {
      Particles.sparkle(b.x + b.w / 2 + rand(-20, 20), b.y + b.h / 2 + rand(-26, 26), pick(['#ffe49a', '#ffc566', '#fff6e0']));
    }
    if (this.items.every(i => this.soldOut(i))) { Particles.confetti(160); Sound.play('confetti'); }
  },
};


/* ======================================================================
   12. CUSTOMERS
   States: enter -> wait -> happy | sad | angry -> leave
   ====================================================================== */

class Customer {
  constructor(day) {
    const choices = Shop.species();
    this.species = pick(choices.filter(s => s !== Customer.lastSpecies));
    Customer.lastSpecies = this.species;
    this.tone = Math.floor(Math.random() * SPECIES[this.species].tones.length);
    this.order = Orders.generate(day);
    this.maxPatience = Orders.patienceFor(this.order, day);
    this.patience = 1;                      // 1 = full hearts, 0 = out of patience

    this.state = 'enter';
    this.t = 0;                             // seconds in this state
    this.blink = rand(1, 3);
    this.glance = rand(2, 4);               // counts down to the next peek at the drink
    this.squash = new Spring(0, 320, 13);
    this.bubble = new Spring(0, 300, 18);   // speech bubble scale
    this.paws = 0;
    this.cup = null;                        // the drink we slid over: { drink, vis, t }
    this.verdict = null;
    this.emit = 0;
    this.gone = false;
  }

  get busy() { return this.state !== 'leave'; }
  get canBeServed() { return this.state === 'wait' && !this.cup; }
  get isSad() { return this.verdict !== null && !this.verdict.ok; }
  get isAngry() { return this.patience <= 0; }
  get leaveTime() { return this.isSad ? 2.6 : this.isAngry ? 1.2 : 1.7; }
  get headY() { return View.L.counterY - petHeight(this.species) * View.L.petScale; }

  get mood() {
    if (this.verdict) return this.verdict.ok ? 'happy' : 'sad';
    if (this.isAngry) return 'angry';
    if (this.blink < 0) return 'blink';
    return this.state === 'wait' && this.patience < 0.3 ? 'worried' : 'idle';
  }

  /* Which way the 3D model faces, in steps. 0 looks at you, 3 walks right. */
  get yaw() {
    if (this.state === 'enter') return clamp(Math.ceil((1.45 - this.t) * 8), 0, 3);
    if (this.state === 'leave') return clamp(Math.floor(this.t * 14), 0, 3);
    return this.state === 'wait' && this.glance < 0 ? 1 : 0;
  }

  setState(state) { this.state = state; this.t = 0; this.emit = 0; }

  receive(drink) { this.cup = { drink, t: 0, vis: finishedVis(drink) }; }

  react() {
    this.verdict = Orders.compare(this.order, this.cup.drink);
    if (this.verdict.ok) {
      this.setState('happy');
      this.bubble.t = 0;
      this.squash.kick(-6);
      Game.sale(this);
    } else {
      this.setState('sad');
      Game.lose();
      Sound.play('error');
      // Shrink and shift the complaint so it never covers the order bubble.
      const L = View.L, str = this.verdict.message, free = L.bubble.x - 12, size = fitSize(str, free, 8);
      Particles.text(str, Math.min(L.seatX, 6 + free - str.length * size / 2), Math.max(36, this.headY - 24 * L.petScale), '#ffc3b0', size);
    }
  }

  update(dt) {
    const L = View.L, scale = L.petScale;
    this.t += dt;
    this.squash.step(dt);
    this.bubble.step(dt);
    if ((this.blink -= dt) < -0.13) this.blink = rand(1.5, 4);
    if ((this.glance -= dt) < -1.1) this.glance = rand(2.5, 5);
    this.paws = damp(this.paws, this.state === 'enter' || this.state === 'leave' ? 0 : 1, 12, dt);

    if (this.cup && this.cup.t < 1) {
      this.cup.t = Math.min(1, this.cup.t + dt / 0.38);
      if (this.cup.t === 1) this.react();
    }

    if (this.state === 'enter' && this.t >= 1.5) {
      this.setState('wait');
      this.squash.kick(5);
      this.bubble.t = 1;
      Sound.play('drop');
    } else if (this.state === 'wait' && !this.cup) {
      this.patience -= dt / this.maxPatience;
      if (this.patience <= 0) {
        this.patience = 0;
        this.setState('angry');
        this.bubble.t = 0;
        Game.lose();
        Sound.play('angry');
        Particles.text('TOO SLOW!', L.seatX, this.headY - 14, '#ffc3b0', 8);
      }
    } else if (this.state === 'happy') {
      if ((this.emit -= dt) <= 0 && this.t < 1.3) {
        this.emit = 0.1;
        Particles.heart(L.seatX + rand(-22, 22) * scale, L.counterY - rand(26, 50) * scale);
        Particles.sparkle(L.seatX + rand(-28, 28), L.counterY - rand(10, 60));
      }
      if (this.t > 1.8) this.setState('leave');
    } else if (this.state === 'sad') {
      if (this.t > 1.5) this.bubble.t = 0;
      if (this.t > 2.4) this.setState('leave');
    } else if (this.state === 'angry') {
      if ((this.emit -= dt) <= 0) {
        this.emit = 0.12;
        for (const dir of [-1, 1]) Particles.puff(L.seatX + dir * 19 * scale, L.counterY - 34 * scale, dir);
      }
      if (this.t > 1.3) this.setState('leave');
    } else if (this.state === 'leave' && this.t >= this.leaveTime) {
      this.gone = true;
    }

    // The rain cloud follows a sad animal out of the cafe.
    if (this.isSad && Math.random() < dt * 34) Particles.rain(this.pose().x + rand(-13, 13) * scale, this.headY - 5);
  }

  /* Where the animal is and how it is stretched this frame. */
  pose() {
    const L = View.L, edge = 40 * L.petScale;
    let x = L.seatX, y = 0, rot = 0, stretch = this.squash.v * 0.6;

    const hop = (distance, height, stride) => {
      const step = Math.sin(distance / stride), blend = Math.min(1, distance / 18);  // ease in and out of the walk
      y = -Math.abs(step) * height;
      rot = Math.cos(distance / stride) * 0.06 * blend;
      stretch += (Math.abs(step) - 0.5) * 0.08 * blend;
    };

    if (this.state === 'enter') {
      x = lerp(-edge, L.seatX, Ease.outQuad(Math.min(1, this.t / 1.5)));
      hop(L.seatX - x, 7, 12);
    } else if (this.state === 'leave') {
      const t = Math.min(1, this.t / this.leaveTime);
      x = lerp(L.seatX, View.W + edge, t * t * 0.4 + t * 0.6);
      hop(x - L.seatX, this.isSad ? 2.5 : 8, this.isSad ? 10 : 13);
    } else if (this.state === 'happy') {
      const bounce = Math.abs(Math.sin(this.t * 7.5)) * Math.max(0, 1 - this.t / 2.2);
      y = -bounce * 12;
      stretch += (bounce - 0.3) * 0.14;
      rot = Math.sin(this.t * 7.5) * 0.05;
    } else if (this.state === 'sad') {
      stretch += -0.05 + Math.sin(this.t * 2.4) * 0.012;
    } else if (this.state === 'angry') {
      x += Math.sin(this.t * 60) * 1.6;
      stretch += Math.sin(this.t * 20) * 0.03;
    } else {
      stretch += Math.sin(this.t * 3.4) * 0.02;
      if (this.patience < 0.3) x += Math.sin(this.t * 34) * 0.5;
    }
    return { x, y: y * L.petScale, rot, sx: (1 - stretch * 0.7) * L.petScale, sy: (1 + stretch) * L.petScale };
  }

  /* Part behind the counter. */
  drawBody(g) {
    const L = View.L, p = this.pose(), baseY = L.counterY + PET.sink * L.petScale;
    drawSprite(g, petSprite(this.species, this.tone, this.mood, this.yaw), p.x, baseY + p.y, { ay: 1, sx: p.sx, sy: p.sy, rot: p.rot });
    if (this.state === 'leave' && this.verdict && this.verdict.ok) {
      drawDrink(g, this.cup.vis, p.x + 14 * L.petScale, L.counterY + p.y - 1, 0.55 * L.petScale);
    }
  }

  /* Paws and the served drink sit on top of the counter. */
  drawFront(g) {
    const L = View.L, p = this.pose();
    if (this.paws > 0.03) {
      for (const dir of [-1, 1]) {
        drawSprite(g, pawSprite(this.species, this.tone), p.x + dir * 11 * L.petScale, L.counterY + 2 + (1 - this.paws) * 9 + p.y * 0.5, { sx: L.petScale * this.paws });
      }
    }
    const left = this.state === 'leave';
    if (!this.cup || (left && this.verdict.ok)) return;       // a happy animal takes the cup along
    const slide = Ease.outCubic(this.cup.t);
    const x = lerp(L.stationX, L.seatX + 23 * L.petScale, slide);
    const y = lerp(L.cupY, L.counterY + 13 * L.petScale, slide) - Math.sin(slide * Math.PI) * 10;
    drawDrink(g, this.cup.vis, x, y, lerp(1, 0.72, slide) * L.cupScale, left ? clamp(1 - this.t * 2, 0, 1) : 1);
  }

  /* Rain cloud, anger mark and patience hearts float above the head. */
  drawMood(g) {
    const L = View.L, p = this.pose(), headY = this.headY + p.y;
    if (this.isSad) {
      const s = this.state === 'sad' ? Ease.outBack(Math.min(1, this.t * 3)) : 1;
      drawSprite(g, rainCloudSprite(), p.x + Math.sin(this.t * 2) * 2, headY - 11, { sx: s * L.petScale });
    } else if (this.isAngry) {
      drawSprite(g, angerSprite(), p.x + 17 * L.petScale, headY + 5, { sx: 1.1 + Math.sin(this.t * 16) * 0.15 });
    } else if (this.state === 'wait') {
      this.drawHearts(g, p.x, headY - 10, clamp(this.bubble.v, 0, 1.2));
    }
  }

  drawHearts(g, x, y, scale) {
    if (scale < 0.05) return;
    const low = this.patience < 0.3, count = 5, gap = 10;
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    panel(g, -count * gap / 2 - 4, -7, count * gap + 8, 14, { fill: COLOR.woodDark, line: COLOR.woodLine, shine: 'rgba(255,200,140,.25)', r: 3 });
    for (let i = 0; i < count; i++) {
      const fill = clamp(this.patience * count - i, 0, 1), hx = (i - (count - 1) / 2) * gap;
      const beat = fill > 0 && fill < 1 ? 1 + Math.sin(this.t * (low ? 16 : 8)) * 0.1 : 1;
      drawSprite(g, heartSprite('#6d4536', '#83573f'), hx, 0);
      if (fill > 0) {
        const color = low ? heartSprite('#ff5040', '#ffc0a0') : this.patience < 0.6 ? heartSprite('#ef9440', '#ffdca0') : heartSprite('#ee6352', '#ffc9ae');
        g.save();
        g.beginPath(); g.rect(hx - 5.5, -6, 11 * fill, 12); g.clip();
        drawSprite(g, color, hx, 0, { sx: beat });
        g.restore();
      }
    }
    g.restore();
  }
}

const heartSprite = (color, shine) => Art.sprite('heart' + color, 9, 8, p =>
  p.rows(0, 0, ['.##...##.', '#HH#.####', '#H#######', '#########', '.#######.', '..#####..', '...###...', '....#....'], { '#': color, H: shine }));


/* ======================================================================
   13. DRINK ARTWORK
   A "vis" holds animated amounts from 0 to 1 for every layer, so the same
   painter can show a half-poured cup or a finished one.
   ====================================================================== */

const DRINK = { w: 60, h: 90, cx: 28, base: 86 };   // painting area; base = y of the table
const TOPPINGS = STEPS[3].items;

const emptyVis = () => ({ cup: null, colors: null, level: 0, milk: 0, slosh: 0, pour: null, ...Object.fromEntries(TOPPINGS.map(id => [id, 0])) });

const drinkLevel = d => (!d.base ? 0 : d.milk ? 0.92 : 0.7);
const baseColors = id => [rgb(BASES[id].deep), rgb(BASES[id].mid), rgb(BASES[id].milky)];

function finishedVis(d) {
  const vis = emptyVis();
  Object.assign(vis, { cup: d.cup, colors: baseColors(d.base), level: drinkLevel(d), milk: d.milk ? 1 : 0 });
  d.toppings.forEach(id => { vis[id] = 1; });
  return vis;
}

/* How many rows the toppings add above the rim. */
const toppingHeight = d => Math.max(d.toppings.includes('boba') ? 20 : 0, (d.toppings.includes('whip') ? 17 : 0) + (d.toppings.includes('cherry') ? (d.toppings.includes('whip') ? 8 : 6) : 0), d.toppings.includes('mallow') ? 8 : 0);

/* Half the cup's width on row i, counted up from the bottom. */
function cupHalf(cup, i) {
  const half = Math.round(lerp(cup.bot, cup.top, clamp(i / (cup.h - 1), 0, 1)) / 2);
  return half - (cup.round ? Math.max(0, 3 - i) : i === 0 ? 1 : 0);
}

const whipSprite = half => Art.sprite('whip' + half, 44, 26, p => p.part('#8c6148', q => {
  const tier = (y, rx, ry) => {
    q.oval(22, y, rx, ry, '#fff6e6').oval(22.8, y + ry * 0.55, rx * 0.86, ry * 0.5, '#e8cfb2').oval(22 + rx * 0.5, y + 0.5, rx * 0.4, ry * 0.6, '#f3dfc6').oval(22 - rx * 0.35, y - ry * 0.3, rx * 0.4, ry * 0.3, '#ffffff');
  };
  tier(20, half + 1, 4.6); tier(14.6, half * 0.74, 3.9); tier(9.8, half * 0.48, 3.1); tier(6, half * 0.24, 2.6);
  q.set(22, 2, '#fff6e6').set(23, 2, '#fff6e6');
}));

const handleSprite = () => Art.sprite('mug-handle', 18, 22, p => p.part(CUPS.mug.line, q => {
  q.oval(8, 11, 8, 9, '#d8b384').oval(7.4, 10, 7, 8, '#f0d9b5').oval(8, 11, 4.4, 5.2, null);
}));

const cherrySprite = () => Art.sprite('cherry-top', 13, 17, p => {
  p.rows(6, 0, ['...#', '..#.', '..#.', '.#..', '.#..', '#...'], { '#': '#5c7a34' });
  sculpt(p, [blob(0, 10.5, 0, 4.6, 4.4, 4.5, '#d4313f')], 0, { ox: 6.5, gloss: 0.5 });
});

const mallowSprite = pink => Art.sprite('mallow-top' + pink, 10, 9, p => p.part('#8c6148', q => {
  const c = pink ? '#ffcfc0' : '#fff8ec', shade = mix(c, '#b98d6e', 0.4);
  q.rect(1, 1, 7, 6, c).rect(1, 1, 7, 1, '#ffffff').rect(6, 2, 2, 5, shade).rect(1, 6, 7, 1, shade);
}));

const WHIP_SPOTS = [[-0.75, 2], [-0.4, 4], [0, 2], [0.38, 4], [0.74, 2], [-0.5, 9], [-0.12, 8], [0.25, 9], [0.5, 8], [-0.18, 13], [0.16, 14], [0, 18]];
const FLAT_SPOTS = [[-0.85, 0], [-0.65, 1], [-0.45, 0], [-0.25, 1], [-0.05, 0], [0.12, 1], [0.3, 0], [0.48, 1], [0.66, 0], [0.85, 1], [-0.35, 2], [0.2, 2]];
const DRIPS = [[-0.9, 5], [-0.62, 11], [-0.34, 7], [-0.05, 13], [0.26, 6], [0.52, 10], [0.8, 7]];

function paintDrink(g, v, time) {
  const cup = CUPS[v.cup], cx = DRINK.cx, row = i => DRINK.base - 1 - i;
  const floor = 3, rows = cup.h - floor - 2, surface = Math.round(floor + rows * v.level);

  if (cup.handle) drawSprite(g, handleSprite(), cx + cupHalf(cup, 15) + 4, row(15));

  // Glass body, outline first
  for (let i = 0; i < cup.h; i++) {
    const half = cupHalf(cup, i);
    box(g, cx - half, row(i), half * 2, 1, cup.line);
    if (i > 0) box(g, cx - half + 1, row(i), half * 2 - 2, 1, i < floor ? cup.rim : cup.glass);
    if (i >= floor) box(g, cx - half + 2, row(i), half * 2 - 4, 1, '#f6ead6');
  }

  // Boba drinks come with a straw that pokes out of the top
  if (v.boba > 0.02) {
    const drop = (1 - Ease.outBack(Math.min(1, v.boba * 1.4))) * -26, top = row(cup.h + 20) + drop;
    for (let y = top; y < row(floor + 2); y += 3) {
      const end = Math.min(3, row(floor + 2) - y), stripe = Math.round((y - top) / 3) % 2;
      box(g, cx + 5, y, 5, end, '#6b1f1c');
      box(g, cx + 6, y, 3, end, stripe ? '#fff3dc' : '#e0604c');
      box(g, cx + 8, y, 1, end, stripe ? '#e3cfae' : '#b5443a');
    }
  }

  // Liquid: darker layers sink, milk rises to the top
  if (v.level > 0.01) {
    const [deep, mid, milky] = v.colors;
    for (let i = floor; i < surface; i++) {
      const half = cupHalf(cup, i) - 2, band = Math.floor((i - floor) / rows * 6) / 5;
      const plain = mixRgb(deep, mid, Math.min(1, band * 1.2));
      const creamy = mixRgb(mid, milky, Math.min(1, band * 1.35));
      box(g, cx - half, row(i), half * 2, 1, mix(plain, creamy, v.milk));
    }
    const half = cupHalf(cup, surface) - 2;
    const shine = mix(mixRgb(mid, '#ffe9c0', 0.34), '#fff3dc', v.milk);
    for (let x = -half; x < half; x++) {
      const wave = Math.round(Math.sin(x * 0.45 + time * 11) * v.slosh * 2.4);
      box(g, cx + x, row(surface - 1) - Math.max(0, wave), 1, 2 + Math.max(0, wave), shine);
    }
    if (v.milk > 0.6) box(g, cx - half, row(surface - 3), half * 2, 1, '#fff3dc');
  }

  // Boba pearls tumble in and stack on the bottom
  if (v.boba > 0) {
    const perRow = Math.floor((cupHalf(cup, floor + 2) * 2 - 4) / 4);
    for (let n = 0; n < perRow * 2 - 1; n++) {
      const upper = n >= perRow, col = upper ? n - perRow : n, inRow = upper ? perRow - 1 : perRow;
      const t = clamp(v.boba * 1.9 - hash(n) * 0.9, 0, 1);
      if (t <= 0) continue;
      const x = cx - inRow * 2 + col * 4, y = lerp(row(cup.h + 12), row(floor + (upper ? 7 : 3)), Ease.outBounce(t));
      box(g, x + 1, y, 2, 4, '#24100f'); box(g, x, y + 1, 4, 2, '#24100f');
      box(g, x + 1, y, 2, 1, '#9a6a58'); box(g, x, y + 1, 1, 1, '#9a6a58'); box(g, x + 1, y + 1, 1, 1, '#ecc9b0');
    }
  }

  // Pouring stream
  if (v.pour) {
    const wide = v.pour.t < 0.12 || v.pour.t > 0.38 ? 2 : 4, bottom = row(Math.max(floor, surface - 1));
    for (let y = row(cup.h + 17); y < bottom; y += 2) {
      const x = cx - wide / 2 + Math.round(Math.sin(y * 0.35 + time * 24) * 0.6);
      box(g, x, y, wide, 2, v.pour.color);
      box(g, x, y, 1, 2, mix(v.pour.color, '#ffffff', 0.35));
    }
  }

  // Rounded shading: darker towards both sides of the cup
  for (let i = floor; i < cup.h; i++) {
    const half = cupHalf(cup, i) - 1;
    for (const [inset, wide, a] of [[0, 3, 0.2], [0, 1, 0.16]]) {
      g.fillStyle = `rgba(52,18,10,${a})`;
      g.fillRect(cx - half + inset, row(i), wide, 1);
      g.fillRect(cx + half - wide * 1.7 - inset, row(i), wide * 1.7, 1);
    }
  }

  if (cup.sleeve) {
    for (let i = 14; i < 24; i++) {
      const half = cupHalf(cup, i) - 1, edge = i === 14 || i === 23;
      box(g, cx - half, row(i), half * 2, 1, edge ? '#6b3c26' : cup.sleeve);
      box(g, cx - half + 2, row(i), 4, 1, edge ? '#7f4a30' : '#a86a46');
      box(g, cx + half - 4, row(i), 4, 1, '#6b3c26');
    }
    ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'].forEach((line, j) =>
      [...line].forEach((ch, i) => { if (ch === '#') box(g, cx - 3.5 + i, row(21) + j, 1, 1, '#ffeccb'); }));
  }

  const rimHalf = cupHalf(cup, cup.h - 1), onWhip = v.whip > 0.5;
  if (v.whip > 0) {
    const fall = Ease.outBounce(Math.min(1, v.whip * 1.15)), wobble = Math.sin(v.whip * Math.PI) * 0.18;
    drawSprite(g, whipSprite(rimHalf), cx, row(cup.h - 4) - (1 - fall) * 22, { ay: 1, sx: 1 + wobble, sy: 1 - wobble, alpha: Math.min(1, v.whip * 5) });
  }

  // Marshmallows float on the drink, or nestle into the cream
  if (v.mallow > 0) {
    [[-0.62, 0, 0], [0.05, 1, 1], [0.62, 0, 0]].forEach(([u, pink, up], n) => {
      const t = clamp(v.mallow * 1.7 - n * 0.3, 0, 1);
      if (t <= 0) return;
      // On a full cup they pile up over the rim, otherwise they bob on the surface.
      const rest = (onWhip ? row(cup.h + 1) : row(v.level > 0.8 ? cup.h + 3 : surface + 2)) - up, half = onWhip ? rimHalf : cupHalf(cup, surface) - 3;
      drawSprite(g, mallowSprite(pink), Math.round(cx + u * half), lerp(rest - 28, rest, Ease.outBounce(t)), { sx: 0.92 });
    });
  }

  // Caramel: squiggles over the cream, drips down the inside of the glass
  if (v.caramel > 0) {
    const run = Ease.outCubic(v.caramel);
    DRIPS.forEach(([u, length], n) => {
      const x = Math.round(cx + u * (rimHalf - 3)), drip = Math.round(length * run);
      box(g, x, row(cup.h - 2), 2, drip, '#c4661c'); box(g, x, row(cup.h - 2), 1, drip, '#f2a545');
      if (onWhip && n < 6 * run) {
        const tier = [[0.9, 3], [0.55, 8], [0.3, 13]][n % 3], side = n < 3 ? -1 : 1;
        for (let k = 0; k < 5; k++) box(g, Math.round(cx + side * tier[0] * rimHalf * (0.95 - k * 0.2)), row(cup.h + tier[1] - (k % 2)), 2, 2, k % 2 ? '#f2a545' : '#c4661c');
      }
    });
    if (!onWhip && v.level > 0.1) {
      const half = cupHalf(cup, surface) - 3;
      for (let x = -half; x < half * (run * 2 - 1); x += 2) box(g, cx + x, row(surface - 1) + (x % 4 === 0 ? 0 : 1), 2, 1, '#d87a26');
    }
  }

  // Rim and glossy highlights
  box(g, cx - rimHalf - 1, row(cup.h), rimHalf * 2 + 2, 4, cup.line);
  box(g, cx - rimHalf, row(cup.h) + 1, rimHalf * 2, 2, cup.rim);
  box(g, cx - rimHalf + 1, row(cup.h) + 1, rimHalf - 2, 1, '#ffffff');
  box(g, cx + rimHalf - 6, row(cup.h) + 1, 6, 2, mix(cup.rim, '#6b3c26', 0.3));
  box(g, cx - rimHalf + 4, row(cup.h - 6), 2, cup.h - 16, 'rgba(255,255,255,.5)');
  box(g, cx - rimHalf + 7, row(cup.h - 6), 1, 5, 'rgba(255,255,255,.5)');

  if (v.sprinkles > 0) {
    (onWhip ? WHIP_SPOTS : FLAT_SPOTS).forEach(([u, up], n) => {
      const t = clamp(v.sprinkles * 2 - hash(n + 40), 0, 1);
      if (t <= 0) return;
      const half = onWhip ? rimHalf * (1 - up / 26) : cupHalf(cup, surface) - 3;
      const rest = onWhip ? row(cup.h + up) : row(surface - 2 + up);
      box(g, Math.round(cx + u * half), Math.round(lerp(rest - 28, rest, Ease.outBounce(t))), n % 2 ? 2 : 1, n % 2 ? 1 : 2, CANDY[n % CANDY.length]);
    });
  }

  if (v.cherry > 0) {
    const rest = onWhip ? row(cup.h + 14) : row(surface - 2);
    drawSprite(g, cherrySprite(), cx - 1, lerp(rest - 30, rest, Ease.outBounce(v.cherry)), { ay: 0.88 });
  }
}

/* Paints onto a shared scratch canvas first, which keeps the pixels crisp. */
function drawDrink(g, vis, x, y, scale = 1, alpha = 1, squash = 0) {
  const s = Art.get('drink-scratch', () => makeSurface(DRINK.w, DRINK.h, View.KS));
  s.g.clearRect(0, 0, DRINK.w, DRINK.h);
  paintDrink(s.g, vis, Game.time);
  const o = { ax: DRINK.cx / DRINK.w, ay: DRINK.base / DRINK.h, sx: scale * (1 + squash * 0.7), sy: scale * (1 - squash), alpha };
  drawSprite(g, s, x, y, o);
  return () => drawSprite(g, s, x, y, { ...o, sy: -o.sy * 0.5, alpha: alpha * 0.16 });   // call for a reflection
}


/* ======================================================================
   14. DRINK BUILDER
   ====================================================================== */

const Builder = {
  drink: emptyDrink(),
  vis: emptyVis(),
  bounce: new Spring(0, 300, 12),
  steam: 0,
  pouring: null,          // ingredient icon tipping over the cup

  has(id) {
    const d = this.drink;
    return d.cup === id || d.base === id || (id === 'milk' && d.milk) || d.toppings.includes(id);
  },

  get ready() { return Boolean(this.drink.cup && this.drink.base); },

  /* The next step every drink needs. Milk and toppings depend on the order. */
  get nextStep() { return !this.drink.cup ? 'cup' : !this.drink.base ? 'base' : null; },

  isOpen(id) {
    const step = stepOf(id);
    return step === 'cup' || (step === 'base' ? Boolean(this.drink.cup) : this.ready);
  },

  /* Clicking an ingredient adds it; milk and toppings can be clicked off again. */
  click(id) {
    const d = this.drink, v = this.vis, step = stepOf(id);
    if (!this.isOpen(id)) {
      UI.button(id).shake = 1;
      UI.hint(d.cup ? 'base' : 'cup');
      Sound.play('nope');
      return;
    }
    if (step === 'cup') {
      Sound.play('click');
      if (d.cup === id) return;
      d.cup = v.cup = id;
      this.bounce.kick(6);
    } else if (step === 'base') {
      if (d.base === id) return;
      d.base = id;
      if (!v.colors) v.colors = baseColors(id);
      this.pour(id, BASES[id].mid);
    } else if (step === 'milk') {
      d.milk = !d.milk;
      if (d.milk) this.pour(id, '#fff7e8'); else Sound.play('drop');
    } else {
      d.toppings = this.has(id) ? d.toppings.filter(t => t !== id) : TOPPINGS.filter(t => t === id || d.toppings.includes(t));
      if (this.has(id)) this.bounce.kick(3);
      Sound.play(this.has(id) ? 'click' : 'drop');
    }
  },

  pour(id, color) {
    this.vis.pour = { t: 0, color, splashed: 0 };
    this.pouring = { id, t: 0 };
    Sound.play('pour');
  },

  trash() {
    if (!this.drink.cup) return;
    const L = View.L;
    for (let i = 0; i < 3; i++) Particles.puff(L.stationX, L.cupY - 14, i - 1);
    Sound.play('drop');
    this.reset();
  },

  serve() {
    const customer = Game.customers.find(c => c.canBeServed), b = UI.button('serve');
    if (!this.ready) {
      b.shake = 1;
      UI.hint(this.drink.cup ? 'base' : 'cup');
      Sound.play('nope');
    } else if (!customer) {
      b.shake = 1;
      Sound.play('nope');
      Particles.text('NO ORDER YET', clamp(b.x + b.w / 2, 40, View.W - 40), b.y - 6, COLOR.cream, 6);
    } else {
      Sound.play('serve');
      customer.receive(this.drink);
      this.reset();
    }
  },

  reset() {
    this.drink = emptyDrink();
    this.vis = emptyVis();
    this.pouring = null;
  },

  update(dt) {
    const d = this.drink, v = this.vis, L = View.L;
    this.bounce.step(dt);
    if (this.pouring && (this.pouring.t += dt) > 0.62) this.pouring = null;

    if (v.pour) {
      v.pour.t += dt;
      v.slosh = 1;
      if (v.pour.t > 0.15 && v.pour.t - v.pour.splashed > 0.07) {
        v.pour.splashed = v.pour.t;
        Particles.splash(L.stationX, L.cupY - CUPS[v.cup].h * v.level * L.cupScale - 2, v.pour.color, 2);
      }
      if (v.pour.t > 0.5) { v.pour = null; this.bounce.kick(2.5); }
    }
    v.slosh = damp(v.slosh, 0, 2.6, dt);
    v.level = damp(v.level, drinkLevel(d), 6, dt);
    v.milk = damp(v.milk, d.milk ? 1 : 0, 5, dt);
    if (d.base) v.colors = baseColors(d.base).map((c, i) => v.colors[i].map((n, j) => damp(n, c[j], 8, dt)));
    for (const id of TOPPINGS) v[id] = clamp(v[id] + (d.toppings.includes(id) ? dt / 0.7 : -dt / 0.15), 0, 1);

    if (d.base && v.level > 0.4 && (this.steam -= dt) <= 0) {
      this.steam = 0.16;
      Particles.steam(L.stationX, L.cupY - (CUPS[v.cup].h + (v.whip > 0.5 ? 14 : 0)) * L.cupScale - 2);
    }
  },

  draw(g) {
    const L = View.L, v = this.vis, x = L.stationX, y = L.cupY, s = L.cupScale;
    drawSprite(g, coasterSprite(), x, y + 1, { sx: s });
    if (!v.cup) {
      // A bobbing arrow shows where the cup will go
      drawSprite(g, arrowSprite(), x, y - 16 * s + Math.sin(Game.time * 4) * 2, { sx: s });
      return;
    }
    const reflect = drawDrink(g, v, x, y, s, 1, this.bounce.v * 0.4);
    g.save();
    g.beginPath(); g.rect(0, L.counterY, View.W, L.counterH - 5); g.clip();
    reflect();
    g.restore();
  },

  /* The ingredient swoops in and tips over the cup. Drawn above the speech bubble. */
  drawPour(g) {
    if (!this.pouring) return;
    const L = View.L, s = L.cupScale, show = Math.sin(Math.min(1, this.pouring.t / 0.62) * Math.PI);
    const tilt = -1.9 * Ease.inOut(clamp(show * 1.8, 0, 1));
    drawSprite(g, icon(this.pouring.id), L.stationX + (16 + (1 - show) * 12) * s, L.cupY - (CUPS[this.vis.cup].h + 19) * s, { sx: 1.3 * s, rot: tilt, alpha: clamp(show * 3, 0, 1) });
  },
};

const coasterSprite = () => Art.sprite('coaster', 52, 14, p => p.part('#3b1f14', q => {
  q.oval(26, 7.8, 24, 5, '#7d4a2e').oval(26, 6.5, 24, 4.6, '#f3dcb4').oval(26, 6.5, 19, 3.2, '#dfbb88').oval(25, 6, 17, 2.4, '#ebcd9e');
}));

const arrowSprite = () => Art.sprite('arrow', 16, 16, p => p.part(COLOR.woodLine, q => {
  q.rect(6, 2, 4, 6, '#ffc566').tri(2, 8, 14, 8, 8, 14.5, '#ffc566').rect(6, 2, 1, 6, '#fff0c0').rect(9, 2, 1, 6, '#e09a3c');
}));


/* ======================================================================
   15. STREET OUTSIDE, WEATHER AND DAY/NIGHT CYCLE
   Game.dayTime runs 0 to 1. It starts before dawn and ends at night. Most
   days are rainy and cozy; every third day is clear.
   ====================================================================== */

const SKY_KEYS = [
  // time, rainy sky (top, middle, horizon),  clear sky (top, middle, horizon),  night
  [0.00, ['#18223c', '#26384f', '#42586a'], ['#141c44', '#2b3566', '#5c4f80'], 1],
  [0.06, ['#5a6a86', '#b59a98', '#e8bd98'], ['#6d86c0', '#f0b09c', '#ffd9a0'], 0.4],
  [0.15, ['#8499a2', '#a9b8b2', '#cfd3bf'], ['#6aa6cf', '#a3d0dc', '#f2e8c6'], 0],
  [0.55, ['#8499a2', '#a9b8b2', '#cfd3bf'], ['#6aa6cf', '#a3d0dc', '#f2e8c6'], 0],
  [0.68, ['#7f8598', '#cfa07c', '#f2b36c'], ['#7c94c0', '#f5b987', '#ffc26a'], 0.15],
  [0.78, ['#3b3a62', '#8f5a6c', '#e08a58'], ['#443f80', '#b8607e', '#ff9a5c'], 0.65],
  [0.88, ['#18223c', '#26384f', '#42586a'], ['#141c44', '#2b3566', '#5c4f80'], 1],
  [1.00, ['#18223c', '#26384f', '#42586a'], ['#141c44', '#2b3566', '#5c4f80'], 1],
];

const Street = {
  sky: null,          // { colors: [top, middle, horizon], night }
  rain: 1,            // 0 = clear, 1 = pouring
  drawnAt: -1,

  update(dt) {
    this.rain = damp(this.rain, Game.screen === 'title' || Game.day % 3 !== 0 ? 1 : 0, 0.8, dt);
    const t = Game.dayTime;
    let i = 0;
    while (i < SKY_KEYS.length - 2 && t >= SKY_KEYS[i + 1][0]) i++;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], f = Ease.inOut((t - a[0]) / (b[0] - a[0]));
    this.sky = {
      colors: [0, 1, 2].map(n => mixRgb(mixRgb(a[2][n], b[2][n], f), mixRgb(a[1][n], b[1][n], f), this.rain)),
      night: lerp(a[3], b[3], f),
    };
  },

  /* Position along the sun and moon's path (0 = rising, 1 = set), or null. */
  arc(f) {
    const { w, h } = View.L.window;
    return f > 0 && f < 1 ? { x: lerp(-6, w + 6, f), y: h * 0.66 - Math.sin(f * Math.PI) * h * 0.48 } : null;
  },
  moon() {
    const t = Game.dayTime;
    return this.arc((t < 0.5 ? t + 0.2 : t - 0.8) / 0.25);     // carries on past midnight
  },

  /* Repainted about 18 times a second, which suits the pixel rain. */
  surface() {
    const { w, h } = View.L.window;
    const s = Art.get('street', () => { this.drawnAt = -1; return makeSurface(w, h, View.K); });
    if (Math.abs(Game.time - this.drawnAt) > 0.055) {
      this.drawnAt = Game.time;
      this.paint(s.g, w, h);
    }
    return s;
  },

  paint(g, w, h) {
    const { colors: [top, mid, low], night } = this.sky, time = Game.time, rain = this.rain;
    const ground = Math.round(h * 0.7);
    const shade = (day, dark) => mix(day, dark, night);

    // Banded sky with a dithered seam between bands
    const bands = 10, bandH = ground / bands;
    for (let i = 0; i < bands; i++) {
      const f = i / (bands - 1), y = Math.round(i * bandH), color = f < 0.5 ? mix(top, mid, f * 2) : mix(mid, low, f * 2 - 1);
      box(g, 0, y, w, Math.ceil(bandH) + 1, color);
      if (i) for (let x = i % 2; x < w; x += 2) box(g, x, y - 1, 1, 1, color);
    }

    // Stars, dimmer behind rain clouds
    if (night > 0.4) {
      for (let i = 0; i < 40; i++) {
        const a = (night - 0.4) * 1.6 * (1 - rain * 0.45) * (0.5 + 0.5 * Math.sin(time * (1.2 + hash(i + 9) * 2.4) + i));
        if (a < 0.06) continue;
        g.globalAlpha = Math.min(1, a);
        const x = Math.floor(hash(i) * w), y = Math.floor(hash(i + 70) * h * 0.42);
        box(g, x, y, 1, 1, '#fff2cf');
        if (i % 7 === 0) { box(g, x - 1, y, 3, 1, '#fff2cf'); box(g, x, y - 1, 1, 3, '#fff2cf'); }
      }
      g.globalAlpha = 1;
    }
    for (const [sprite, spot] of [[sunSprite(), this.arc((Game.dayTime - 0.03) / 0.74)], [moonSprite(), this.moon()]]) {
      if (spot) drawSprite(g, sprite, Math.round(spot.x), Math.round(spot.y), { alpha: 1 - rain * 0.55 });
    }
    for (let i = 0; i < 5; i++) {
      const span = w + 80, x = ((hash(i + 3) * span + time * (2 + i)) % span) - 40;
      drawSprite(g, cloudSprite(i % 2), Math.round(x), Math.round(h * (0.08 + (i % 3) * 0.12)), { sx: 1.3, alpha: lerp(0.8, 0.2, night) });
    }

    // Two rows of houses, with windows that light up in the evening
    const lit = [];
    const houses = (count, seed, base, minH, maxH, day, dark) => {
      for (let i = 0; i < count; i++) {
        const x = Math.round((i - 0.2 + hash(seed + i) * 0.3) * w / count), wide = Math.round(w / count * (0.86 + hash(seed + i + 5) * 0.3));
        const tall = Math.round(h * lerp(minH, maxH, hash(seed + i + 11))), y = base - tall;
        const wall = shade(mix(day, hash(seed + i + 2) > 0.5 ? '#b07a5c' : '#7d8a8c', 0.3), dark);
        box(g, x, y, wide, tall, wall);
        box(g, x - 1, y - 2, wide + 2, 2, shade('#5c4a48', '#141a2c'));
        box(g, x + wide - 2, y, 2, tall, shade('#6a6766', '#151c2e'));
        for (let wy = y + 4; wy < base - 12; wy += 8) for (let wx = x + 3; wx < x + wide - 5; wx += 7) {
          const on = night > 0.25 && hash(wx * 3.1 + wy * 7.7 + seed) > 0.5;
          box(g, wx, wy, 3, 4, on ? mix('#ffb04a', '#ffd98a', hash(wx + wy)) : shade('#8fa2a6', '#24314a'));
        }
      }
    };
    houses(8, 20, ground, 0.3, 0.52, '#98a09c', '#1c2740');
    houses(5, 60, ground + 2, 0.2, 0.32, '#8a7468', '#232a3e');

    // Little shop fronts at street level
    for (let i = 0; i < 3; i++) {
      const x = Math.round(w * (0.1 + i * 0.3)), y = ground - 11;
      box(g, x, y, 24, 13, shade('#6d4a3c', '#33232a'));
      box(g, x + 2, y + 4, 20, 8, mix('#d9c08c', '#ffc362', clamp(night * 1.6, 0, 1)));
      box(g, x + 11, y + 4, 2, 8, shade('#6d4a3c', '#33232a'));
      for (let k = 0; k < 24; k += 4) box(g, x + k, y, 4, 4, k % 8 ? shade('#f0dcc0', '#a08a88') : shade(['#b5503c', '#5f8a6a', '#c98a3a'][i], ['#7a2f30', '#33574f', '#80552c'][i]));
      lit.push([x + 12, 9, '#ffb04a', 0.7]);
    }

    // Wet pavement and road
    for (let y = ground + 2; y < h; y++) {
      const f = (y - ground) / (h - ground);
      box(g, 0, y, w, 1, f < 0.16 ? shade('#8d8f8a', '#2c3a52') : mix(shade('#5f686c', '#1d2a40'), shade('#7c8684', '#2a3a52'), Math.floor(f * 5) / 5));
    }
    box(g, 0, ground + Math.round((h - ground) * 0.16), w, 1, shade('#b5b5a8', '#42536a'));

    // Street lamps
    const lampOn = clamp((night - 0.15) * 2.5, 0, 1);
    for (const fx of [0.06, 0.45, 0.8]) {
      const x = Math.round(w * fx), y = Math.round(h * 0.34), post = shade('#3f4448', '#0f1626');
      box(g, x, y, 2, ground - y + 5, post); box(g, x - 1, ground + 3, 4, 2, post); box(g, x - 3, y, 8, 1, post);
      box(g, x - 2, y - 5, 6, 5, mix('#c9c4b0', '#ffd27a', lampOn)); box(g, x - 3, y - 6, 8, 1, post); box(g, x - 1, y - 7, 4, 1, post);
      lit.push([x + 1, 3, '#ffc566', 1]);
      if (lampOn > 0.02) {
        g.globalAlpha = lampOn * 0.75;
        g.drawImage(Art.glow('#ffb04a').c, x - 19, y - 23, 40, 40);
        g.globalAlpha = 1;
      }
    }

    // Their light wobbles on the wet road
    for (const [x, wide, color, power] of lit) {
      for (let k = 0; k < 9; k++) {
        const y = ground + 4 + k * 3, half = Math.round(wide * (0.5 + hash(x + k) * 0.7));
        if (y >= h) break;
        g.globalAlpha = clamp(night * 1.3, 0, 1) * power * (0.5 - k * 0.045) * (0.45 + rain * 0.55);
        box(g, x - half + Math.round(Math.sin(time * 2 + k * 1.7 + x)), y, half * 2, 1, color);
      }
    }
    g.globalAlpha = 1;

    // Somebody hurries past now and then
    const trip = (time * 13) % 420 - 30;
    if (trip < w + 20) {
      g.globalAlpha = 0.3; box(g, Math.round(trip) - 6, ground + 8, 12, 1, '#0c1018'); box(g, Math.round(trip) - 4, ground + 9, 8, 1, '#0c1018'); g.globalAlpha = 1;
      drawSprite(g, walkerSprite(Math.floor(time / 32.3) % 3), Math.round(trip), ground + 10 - Math.abs(Math.round(Math.sin(time * 6))), { ay: 1 });
    }

    // Trees frame the view
    const tree = (x, y, s) => {
      drawSprite(g, treeSprite(false), x, y, { ay: 1, sx: s });
      drawSprite(g, treeSprite(true), x, y, { ay: 1, sx: s, alpha: night });
    };
    tree(Math.round(w * 0.9), ground + 10, h / 100); tree(Math.round(w * 0.64), ground + 5, h / 135);

    // Rain: streaks, splashes on the road, and drops sliding down the glass
    if (rain > 0.05) {
      for (let i = 0; i < w * 0.36 * rain; i++) {
        const near = i % 3 === 0, speed = near ? 190 : 130, span = h + 14;
        const y = (hash(i + 200) * span + time * speed) % span - 12, x = (hash(i + 300) * (w + 20) - y * 0.1 + w) % w;
        g.globalAlpha = near ? 0.42 : 0.22;
        box(g, Math.round(x), Math.round(y), 1, near ? 9 : 6, '#d3e2e6');
      }
      for (let i = 0; i < 14; i++) {
        const beat = time * 2.4 + hash(i + 500) * 9, f = beat % 1, seed = Math.floor(beat) * 17 + i;
        g.globalAlpha = (1 - f) * 0.5 * rain;
        box(g, Math.round(hash(seed) * w), Math.round(lerp(ground + 5, h - 2, hash(seed + 3))), 1 + Math.round(f * 3), 1, '#dbe8ea');
      }
      for (let i = 0; i < 16; i++) {
        const f = (time * (0.03 + hash(i + 600) * 0.05) + hash(i + 610)) % 1, x = Math.round(hash(i + 620) * w);
        const y = Math.round((f + Math.sin(f * 30 + i) * 0.015) * (h + 10)) - 5;
        g.globalAlpha = 0.16 * rain; box(g, x, y - 9, 1, 9, '#eaf4f5');
        g.globalAlpha = 0.6 * rain; box(g, x, y, 1, 2, '#f3fafa');
      }
      g.globalAlpha = 1;
    }

    // Glare on the glass
    g.globalAlpha = 0.07;
    for (let i = 0; i < h; i++) { const x = Math.round(w * 0.46 - i * 0.6); box(g, x, i, 16, 1, '#ffffff'); box(g, x + 22, i, 5, 1, '#ffffff'); }
    g.globalAlpha = 1;
  },
};

const sunSprite = () => Art.sprite('sun', 30, 30, p => {
  for (let i = 0; i < 8; i++) p.oval(15 + Math.cos(i / 8 * TAU) * 12, 15 + Math.sin(i / 8 * TAU) * 12, 1.5, 1.5, '#ffe2a0');
  p.oval(15, 15, 9, 9, '#ffc95a').oval(14.5, 14.5, 7.6, 7.6, '#ffe08a');
  p.rect(12, 13, 1, 2, '#b8742c').rect(17, 13, 1, 2, '#b8742c').rows(13, 16, ['#..#', '.##.'], { '#': '#b8742c' });
});

const moonSprite = () => Art.sprite('moon', 24, 24, p => {
  p.oval(12, 12, 9, 9, '#fff0c4').oval(16.5, 9.5, 7.6, 7.6, null);
  p.rect(6, 13, 2, 1, '#e3c98e').rect(8, 17, 2, 1, '#e3c98e');
});

const cloudSprite = kind => Art.sprite('cloud' + kind, 34, 16, p => {
  if (kind) p.oval(9, 11, 7, 4, '#c3cbc8').oval(17, 9, 8, 6, '#c3cbc8').oval(25, 11, 6, 4, '#c3cbc8').oval(17, 7, 7, 4, '#dde2da').oval(9, 10, 5.5, 2.6, '#dde2da');
  else p.oval(12, 11, 8, 3.6, '#c3cbc8').oval(19, 10, 6, 5, '#c3cbc8').oval(18, 8.6, 5, 3, '#dde2da');
});

const treeSprite = dark => Art.sprite('tree' + dark, 70, 92, p => {
  const leaf = dark ? ['#1f3f3c', '#17302f', '#2b5046'] : ['#5f8a4c', '#4a7340', '#7aa35a'], bark = dark ? '#1a1a26' : '#5c4334';
  sculpt(p, [
    ...tube([[0, 91, 0], [1, 66, 0], [-1, 46, 0]], 3.2, 2.4, bark), ...tube([[0, 58, 0], [12, 44, 2]], 1.8, 1.2, bark),
    ...Array.from({ length: 20 }, (_, i) => {
      const a = hash(i + 3) * TAU, d = Math.sqrt(hash(i + 31)), r = 8 + hash(i + 51) * 6;
      return blob(Math.cos(a) * d * 21, 29 + Math.sin(a) * d * 17, (hash(i + 71) - 0.4) * 16, r, r * 0.85, r, leaf[i % 3]);
    }),
  ], 0, { ox: 35, gloss: 0 });
});

const walkerSprite = kind => Art.sprite('walker' + kind, 27, 34, p => {
  const coat = ['#4a5a78', '#7a4a3a', '#4f6a52'][kind], dome = ['#d9574a', '#e0a33a', '#7fa7b8'][kind];
  sculpt(p, [
    blob(0, 22, 0, 4.4, 6.5, 4, coat), blob(0, 15, 0, 3.2, 3, 3, '#d9a67c'),
    ...tube([[-2, 27, 0], [-2.4, 32, 1]], 1.4, 1.3, '#26202a'), ...tube([[2, 27, 0], [2.6, 32, -1]], 1.4, 1.3, '#26202a'),
    ...tube([[3, 18, 4], [3, 8, 4]], 0.7, 0.7, '#3a2a2a'),
    blob(2, 10, 0, 11, 6, 10, q => (q.v > 0.12 ? '#3a2a2a' : Math.abs(q.u) < 0.28 ? mix(dome, '#ffffff', 0.22) : dome)),
  ], 0, { ox: 13.5 });
});


/* ======================================================================
   16. CAFE ARTWORK AND LIGHTING
   The wall and counter are painted at one pixel per art pixel, then every
   pixel is lit by the pendant lamps and dithered. There is a day version
   and a night version, and the scene fades between them.
   ====================================================================== */

function bakeLight(source, top, night) {
  const { w, h } = source, { lights, window: win } = View.L, image = source.g.getImageData(0, 0, w, h), px = image.data;
  const ambient = lerp(0.7, 0.4, night), power = lerp(0.3, 0.76, night), cool = night ? [0.82, 0.78, 1.02] : [1, 0.96, 0.92];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, sy = y + top;
    if (!px[i + 3]) continue;
    let warm = 0;
    for (const l of lights) {
      const dx = (x - l.x) / 84, dy = (sy - l.y - 10) / (sy > l.y + 8 ? 165 : 30);
      warm += power / (1 + (dx * dx + dy * dy) * 3.4);
    }
    const wx = Math.max(win.x - x, 0, x - win.x - win.w), wy = Math.max(win.y - sy, 0, sy - win.y - win.h);
    const day = (1 - night) * 0.26 * Math.exp(-Math.hypot(wx, wy) / 46);
    const total = Math.floor((Math.min(1.32, ambient + warm + day) + (bayer(x, y) - 0.5) * 0.1) * 11) / 11, share = clamp(warm / total, 0, 1);
    px[i] = Math.min(255, px[i] * total * lerp(cool[0], 1.22, share));
    px[i + 1] = Math.min(255, px[i + 1] * total * lerp(cool[1], 0.98, share));
    px[i + 2] = Math.min(255, px[i + 2] * total * lerp(cool[2], 0.68, share));
  }
  source.g.putImageData(image, 0, 0);
  const big = makeSurface(w, h, View.K);
  big.g.imageSmoothingEnabled = false;
  big.g.drawImage(source.c, 0, 0, w, h);
  return big;
}

/* Height of the light string at any x. It sags between hooks. */
function wireY(x) {
  const span = View.W / View.L.hooks, u = (x % span) / span;
  return 11 + 40 * u * (1 - u);
}

function paintRoom(night) {
  const { W, L } = View, H = L.counterY, s = makeSurface(W, H, 1), g = s.g;

  // Brick wall
  const bricks = ['#9c5638', '#8c4b32', '#a8613f', '#93502f', '#7d412d', '#9a5a3c'];
  box(g, 0, 0, W, H, '#54301f');
  for (let r = 0, y = 8; y < H; y += 7, r++) {
    for (let x = r % 2 ? -9 : 0, n = 0; x < W; x += 18, n++) {
      const c = bricks[Math.floor(hash(r * 31 + n * 7) * bricks.length)];
      box(g, x, y, 17, 6, c);
      box(g, x, y, 17, 1, mix(c, '#e0a070', 0.28));
      box(g, x, y + 5, 17, 1, mix(c, '#2a120c', 0.3));
      if (hash(r * 13 + n * 3) > 0.8) box(g, x + 3 + Math.floor(hash(n + r) * 9), y + 2, 3, 1, mix(c, '#2a120c', 0.25));
    }
  }

  // Ceiling beam
  box(g, 0, 0, W, 8, '#5a3623'); box(g, 0, 0, W, 2, '#472818'); box(g, 0, 7, W, 1, '#2a150d'); box(g, 0, 8, W, 2, '#3a1f14'); box(g, 0, 5, W, 1, '#75492f');
  for (let x = 20; x < W; x += 64) { box(g, x, 2, 18, 1, '#6b4029'); box(g, x + 30, 3, 10, 1, '#472818'); }

  // Dark timber panelling behind the counter
  const rail = H - 22;
  box(g, 0, rail, W, 22, '#5c3724');
  for (let x = 0; x < W; x += 12) { box(g, x, rail, 1, 22, '#341c12'); box(g, x + 1, rail, 1, 22, '#714630'); }
  box(g, 0, rail - 3, W, 4, '#8a5738'); box(g, 0, rail - 3, W, 1, '#b57b50'); box(g, 0, rail + 1, W, 1, '#341c12');

  paintBoard(g, L.board);
  paintShelf(g, L.shelf);
  paintWindow(g, L.window);

  // Wire for the fairy lights, and cords for the lamps
  for (let x = 0; x < W; x++) box(g, x, Math.round(wireY(x)), 1, 1, '#24120c');
  for (const l of L.lamps) box(g, l.x, 8, 1, l.y - 8, '#1c0e0a');
  return bakeLight(s, 0, night);
}

function paintWindow(g, { x, y, w, h }) {
  const line = '#24120c', wood = '#754730', light = '#a06a45', dark = '#4f2e1f';
  box(g, x - 8, y - 8, w + 16, h + 16, line);
  box(g, x - 7, y - 7, w + 14, h + 14, wood); box(g, x - 7, y - 7, w + 14, 1, light); box(g, x - 7, y - 7, 1, h + 14, light);
  box(g, x + w + 5, y - 6, 2, h + 13, dark); box(g, x - 2, y - 2, w + 4, h + 4, dark); box(g, x - 1, y - 1, w + 2, h + 2, line);
  g.clearRect(x, y, w, h);                                    // the street shows through here

  const panes = w > 170 ? 3 : 2, bar = Math.round(y + h * 0.2);
  for (let i = 1; i < panes; i++) {
    const px = Math.round(x + w * i / panes);
    box(g, px - 2, y, 5, h, line); box(g, px - 1, y, 3, h, wood); box(g, px - 1, y, 1, h, light);
  }
  box(g, x, bar - 2, w, 4, line); box(g, x, bar - 1, w, 2, wood); box(g, x, bar - 1, w, 1, light);

  // Deep sill
  box(g, x - 11, y + h + 4, w + 22, 8, line); box(g, x - 10, y + h + 5, w + 20, 6, '#8f5b3b'); box(g, x - 10, y + h + 5, w + 20, 2, '#c08a5c'); box(g, x - 10, y + h + 10, w + 20, 1, '#5f3926');
}

function paintBoard(g, { x, y, w, h }) {
  box(g, x - 1, y - 1, w + 2, h + 2, '#24120c');
  box(g, x, y, w, h, '#c08a56'); box(g, x, y, w, 1, '#eabd84'); box(g, x, y + h - 2, w, 2, '#8a5a36'); box(g, x + w - 1, y, 1, h, '#8a5a36');
  box(g, x + 4, y + 4, w - 8, h - 8, '#24120c'); box(g, x + 5, y + 5, w - 10, h - 10, '#33403a');
  for (let i = 0; i < w; i++) box(g, x + 6 + Math.floor(hash(i) * (w - 16)), y + 6 + Math.floor(hash(i + 99) * (h - 13)), 2 + i % 5, 1, i % 2 ? '#3d4b44' : '#2c3833');
  box(g, x + w - 24, y + h - 3, 9, 2, '#fff3dc'); box(g, x + w - 13, y + h - 3, 6, 2, '#e58a6a');   // chalk
}

function paintShelf(g, { x, y, w }) {
  for (const bx of [x + 6, x + w - 9]) { box(g, bx, y + 5, 3, 7, '#24120c'); box(g, bx + 1, y + 5, 1, 6, '#6e4a34'); }
  box(g, x - 1, y - 1, w + 2, 7, '#24120c'); box(g, x, y, w, 5, '#a56c45'); box(g, x, y, w, 2, '#d69b66'); box(g, x, y + 4, w, 1, '#6b402a');

  const jar = (jx, fill, lid) => {
    box(g, jx - 1, y - 17, 13, 16, '#24120c'); box(g, jx, y - 16, 11, 15, '#c8cdb9'); box(g, jx, y - 11, 11, 10, fill);
    box(g, jx + 8, y - 15, 3, 14, mix(fill, '#24120c', 0.35)); box(g, jx + 2, y - 14, 1, 11, '#fff3dc');
    box(g, jx + 1, y - 21, 9, 5, '#24120c'); box(g, jx + 2, y - 20, 7, 3, lid); box(g, jx + 2, y - 20, 7, 1, mix(lid, '#ffffff', 0.4));
  };
  const cups = (cx, count) => {
    for (let i = 0; i < count; i++) {
      const top = y - 7 - i * 6;
      box(g, cx - 1, top - 1, 13, 8, '#24120c'); box(g, cx, top, 11, 5, '#f3e2c4'); box(g, cx + 1, top + 5, 9, 1, '#c9a67c'); box(g, cx + 8, top, 3, 5, '#cfae85'); box(g, cx, top, 11, 1, '#fff6e2');
      box(g, cx + 11, top + 1, 3, 4, '#24120c'); box(g, cx + 11, top + 2, 2, 2, '#dcc094');
    }
  };
  const goods = [
    at => jar(at, '#6b3d26', '#b5503c'), at => jar(at, '#b54a34', '#d6a04a'), at => cups(at, 3),
    at => jar(at, '#7f9a4c', '#8a5738'), at => jar(at, '#d98c34', '#5f8a7a'), at => cups(at, 2), at => jar(at, '#e0c48c', '#b5503c'),
  ];
  const from = x + w * View.L.jarsFrom + 4, room = x + w - 14 - from, count = Math.min(goods.length, Math.floor(room / 17) + 1);
  for (let i = 0; i < count; i++) goods[i](Math.round(from + (count > 1 ? i * room / (count - 1) : 0)));
}

/* Counter top plus the plank front that the ingredient tray sits on. */
function paintFront(night) {
  const { W, H, L } = View, h = H - L.counterY, top = L.counterH, s = makeSurface(W, h, 1), g = s.g;
  box(g, 0, 0, W, top, '#b9763f');
  box(g, 0, 0, W, 1, '#2e170e'); box(g, 0, 1, W, 1, '#f0bd80'); box(g, 0, 2, W, 2, '#cf8c50');
  for (let i = 0; i < W / 9; i++) {
    const x = Math.floor(hash(i + 400) * W), y = 5 + Math.floor(hash(i + 440) * (top - 13)), long = 14 + Math.floor(hash(i + 480) * 40);
    box(g, x, y, long, 1, i % 3 ? '#a5652f' : '#cf8f55');
  }
  box(g, 0, top - 6, W, 1, '#ffd79c'); box(g, 0, top - 5, W, 3, '#9a5c30'); box(g, 0, top - 2, W, 1, '#6b3b20'); box(g, 0, top - 1, W, 1, '#24120c');

  const planks = ['#603925', '#583322', '#683f29', '#523020'];
  for (let x = 0, n = 0; x < W; x += 15, n++) {
    const c = planks[Math.floor(hash(n + 800) * 4)];
    box(g, x, top, 15, h - top, c);
    box(g, x, top, 1, h - top, '#29150d'); box(g, x + 1, top, 1, h - top, mix(c, '#c08a5c', 0.3));
    for (let k = 0; k < 3; k++) box(g, x + 4 + Math.floor(hash(n * 5 + k) * 8), top + Math.floor(hash(n * 9 + k) * (h - top - 24)), 1, 12 + Math.floor(hash(n + k) * 18), mix(c, '#29150d', 0.35));
    box(g, x + 7, top + 5, 2, 2, '#29150d'); box(g, x + 7, top + 5, 1, 1, '#b98a5c');
  }
  for (const [y, a] of [[0, 0.5], [2, 0.34], [4, 0.18]]) { g.globalAlpha = a; box(g, 0, top + y, W, 2, '#1c0d08'); }   // shadow under the lip
  g.globalAlpha = 1;
  return bakeLight(s, L.counterY, night);
}

const lampSprite = () => Art.sprite('pendant', 37, 22, p => {
  p.part('#1a0d0a', q => {
    q.rect(16, 1, 5, 3, '#6b4a3c');
    for (let i = 0; i < 12; i++) {
      const half = Math.round(3 + Math.pow(i / 11, 1.5) * 13);
      q.rect(18 - half, 4 + i, half * 2 + 1, 1, i < 11 ? '#43302c' : '#2a1b1a');
      q.rect(18 - Math.round(half * 0.75), 4 + i, Math.max(1, Math.round(half * 0.4)), 1, '#7a5a4c').rect(18 + Math.round(half * 0.5), 4 + i, Math.ceil(half * 0.5), 1, '#33221f');
    }
    q.rect(5, 15, 27, 1, '#e09a3c');
    q.oval(18.5, 16.5, 4, 3.6, '#ffd98a');
  });
  p.oval(18.5, 17, 2.8, 2.6, '#fff8dc');
});

const fairySprite = lit => Art.sprite('fairy' + lit, 7, 9, p => {
  p.rect(3, 0, 1, 2, '#24120c');
  p.part(lit ? '#e0882c' : '#3b2018', q => q.oval(3.5, 5, 2, 2.4, lit ? '#ffd27a' : '#9a7a5c'));
  p.rect(3, 4, 1, 2, lit ? '#fffbe6' : '#c9a67c');
});

const machineSprite = () => Art.sprite('espresso-machine', 66, 58, p => {
  const line = '#1c0f0d', metal = '#5b4f52', light = '#8f8080', dark = '#3a3033', copper = '#c8743a', glow = '#f2aa68', deep = '#8a4824';
  for (const [x, c] of [[12, '#f3e2c4'], [23, '#e8d0a8'], [34, '#f3e2c4'], [45, '#d98a5c']]) {                   // cups keeping warm
    p.part(line, q => q.rect(x, 5, 9, 7, c).rect(x + 6, 5, 3, 7, mix(c, '#3b2018', 0.3)).rect(x, 5, 9, 1, '#fffaf0'));
  }
  p.part(line, q => q.rect(6, 13, 54, 17, copper).rect(6, 13, 54, 2, glow).rect(6, 26, 54, 4, deep).rect(50, 15, 10, 11, '#a85c2c').rect(8, 16, 2, 9, '#ffd09a'));
  p.part(line, q => q.rect(10, 30, 46, 18, metal).rect(10, 30, 46, 3, dark).rect(44, 33, 12, 15, dark).rect(12, 34, 2, 12, light));
  p.part(line, q => q.rect(4, 48, 58, 6, copper).rect(4, 48, 58, 1, glow).rect(8, 50, 50, 2, '#2a1b1a').rect(50, 49, 12, 5, deep).rect(6, 54, 6, 2, dark).rect(54, 54, 6, 2, dark));
  p.part(line, q => q.oval(17, 21.5, 4.4, 4.4, '#fff3dc'));
  p.rect(17, 19, 1, 3, '#c94f42').rect(17, 21, 2, 1, '#c94f42');
  p.oval(28, 21.5, 1.8, 1.8, '#a8d86a').oval(34, 21.5, 1.8, 1.8, '#ff6a4a');
  p.rows(41, 19, ['##.##', '#####', '.###.', '..#..'], { '#': '#ffe0b0' });
  p.part(line, q => q.rect(20, 33, 10, 4, '#a89a98').rect(20, 33, 10, 1, '#dccfc8').rect(12, 34, 8, 2, '#4a2a1a').rect(23, 37, 1, 2, '#a89a98').rect(27, 37, 1, 2, '#a89a98'));
  p.part(line, q => q.rect(49, 32, 2, 11, '#c9bab4').rect(49, 32, 1, 11, '#f0e4dc'));
  p.part(line, q => q.rect(20, 41, 10, 7, '#f3e2c4').rect(30, 43, 2, 3, '#f3e2c4').rect(27, 41, 3, 7, '#c9a67c').rect(20, 41, 10, 1, '#fffaf0'));
});

/* ---------- Decor sold in the shop ---------- */

const DECOR = {
  flowers: { w: 30, h: 44, draw(p) {
    const stems = [[-7, 14], [0, 8], [7, 13], [-3, 18], [5, 20]];
    sculpt(p, [
      blob(0, 35, 0, 7.5, 7, 7, '#5f8a96'), ...tube([[0, 29, 0], [0, 26, 0]], 4, 4.6, '#7aa7b0'),
      ...stems.flatMap(([x, y]) => tube([[x * 0.3, 27, 0], [x, y, 0]], 0.8, 0.7, '#5c7a34')),
      ...[[-9, 21, -0.8], [9, 22, 0.8], [2, 24, 0.2]].map(([x, y, r]) => blob(x, y, 2, 2, 4.6, 1.2, '#7f9a4c', r)),
      ...stems.flatMap(([x, y], i) => [...[0, 1, 2, 3, 4].map(k => blob(x + Math.cos(k * 1.257) * 2.6, y + Math.sin(k * 1.257) * 2.6, 2, 2, 2, 1.4, ['#ffc24f', '#f08a4a', '#fff0d0', '#f08a4a', '#ffc24f'][i])), blob(x, y, 3.6, 1.6, 1.6, 1.3, '#8a4a1f')]),
    ], 0, { ox: 15 });
  } },
  candles: { w: 34, h: 30, draw(p) {
    sculpt(p, [
      blob(0, 26, 0, 14, 2.6, 9, '#8f5b3b'),
      ...[[-8, 15, 3.2], [0, 9, 3.6], [8, 18, 3]].flatMap(([x, y, r]) => tube([[x, 24, 2], [x, y, 2]], r, r, '#f6e2bc')),
    ], 0, { ox: 17 });
    for (const [x, y] of [[8, 10], [16, 3], [24, 13]]) p.rect(x, y, 1, 2, '#3b2018');
  } },
  record: { w: 56, h: 54, draw(p) {
    p.part('#24120c', q => q.rect(4, 38, 40, 12, '#8f5030').rect(4, 38, 40, 2, '#d08a56').rect(4, 47, 40, 3, '#5f3220').rect(36, 40, 8, 10, '#6e3b24').rect(7, 50, 5, 2, '#3b2018').rect(36, 50, 5, 2, '#3b2018').rect(20, 42, 8, 4, '#ffc566'));
    p.part('#120a0c', q => q.oval(22, 35.5, 17, 3.6, '#2c2226').oval(22, 35, 11, 2, '#41343a').oval(22, 35, 4.4, 1.1, '#d9574a'));
    sculpt(p, [
      ...tube([[12, 36, -2], [17, 27, -2], [13, 18, -1]], 1.5, 2.2, '#d9972f'),
      ...[0, 1, 2, 3, 4, 5].map(i => blob(13 - i * 1.5, 18 - i * 1.4, i * 1.4, 3 + i * 1.9, 3 + i * 1.9, 2.4, i === 5 ? (q => (q.u * q.u + q.v * q.v < 0.62 && q.w > 0 ? '#7a4a1a' : '#f0b648')) : '#e0a03a')),
    ], 0, { ox: 28, gloss: 0.4 });
  } },
  cake: { w: 44, h: 44, draw(p) {
    sculpt(p, [
      blob(0, 40, 0, 10, 2, 8, '#e9d3ae'), ...tube([[0, 39, 0], [0, 33, 0]], 2, 2, '#d3b083'), blob(0, 32, 0, 18, 2.4, 14, '#f6e6c8'),
      ...tube([[0, 28, 0], [0, 25, 0]], 12, 12, '#8a4a34', 0.8), blob(0, 22.5, 1, 12.4, 3.4, 10.5, '#fff0dc'),
      ...[-8, -3, 3, 8].map((x, i) => blob(x, 25 + (i % 2), 9, 2, 3.4, 1.8, '#fff0dc')),
      ...[[-6, 19, 3], [0, 18, 5], [6, 19, 3]].map(([x, y, z]) => blob(x, y, z, 2.6, 2.6, 2.6, '#d4313f')),
    ], 0, { ox: 22 });
    for (let a = 0; a < 60; a++) {                                                                             // glass dome
      const t = Math.PI * (1 + a / 59), x = Math.round(21.5 + Math.cos(t) * 17), y = Math.round(29 + Math.sin(t) * 22);
      p.set(x, y, '#dfe9e4');
    }
    p.rect(4, 29, 1, 2, '#dfe9e4').rect(39, 29, 1, 2, '#dfe9e4').rect(9, 14, 1, 8, '#ffffff').rect(11, 11, 1, 3, '#ffffff').oval(22, 5, 2.4, 2, '#f0d08a');
  } },
  neon: { w: 38, h: 36, draw(p) {
    for (const [x, y, rx, ry] of [[19, 24, 9.5, 8], [7, 15, 4, 5], [31, 15, 4, 5], [14.5, 8, 4, 5.4], [23.5, 8, 4, 5.4]]) {
      p.oval(x, y, rx, ry, '#ff6f4f').oval(x, y - 0.6, rx - 0.7, ry - 0.7, '#ffc2a0').oval(x, y, rx - 1.7, ry - 1.7, null);
    }
  } },
};
const decorSprite = id => Art.sprite('decor-' + id, DECOR[id].w, DECOR[id].h, DECOR[id].draw);


/* ======================================================================
   17. RENDERING: SCENE
   ====================================================================== */

const Scene = {
  /* Calls fn(x, y, index, brightness) for every bulb on the string. */
  eachBulb(fn) {
    const { W, L } = View, night = Street.sky.night, total = L.hooks * 6;
    for (let i = 0; i < total; i++) {
      const x = (i + 0.5) / total * W;
      // They switch on one after another at dusk, then twinkle softly.
      const on = clamp((night - 0.12 - hash(i) * 0.3) * 5, 0, 1);
      fn(x, wireY(x), i, on * (0.78 + 0.22 * Math.sin(Game.time * 2.2 + i * 1.7)));
    }
  },

  draw(g) {
    const { W, L } = View, { night } = Street.sky, playing = Game.screen !== 'title';
    const layer = (key, paint, y) => {
      const day = Art.get(key + '-day', () => paint(0)), dark = Art.get(key + '-night', () => paint(1));
      g.drawImage(day.c, 0, y, day.w, day.h);
      g.globalAlpha = night;
      g.drawImage(dark.c, 0, y, dark.w, dark.h);
      g.globalAlpha = 1;
    };

    // Street, then the wall with a hole where the window is
    g.drawImage(Street.surface().c, L.window.x, L.window.y, L.window.w, L.window.h);
    layer('room', paintRoom, 0);
    this.drawBoard(g);
    if (View.portrait) this.drawDecor(g);

    // Animals stand between the wall and the counter
    for (const c of Game.customers) c.drawBody(g);
    if (!playing) Title.drawPets(g, false);
    layer('front', paintFront, L.counterY);
    if (L.machineX) drawSprite(g, machineSprite(), L.machineX, L.counterY + 18, { ay: 1 });
    if (!View.portrait) this.drawDecor(g);
    for (const c of Game.customers) c.drawFront(g);
    if (!playing) Title.drawPets(g, true);
    if (Game.screen === 'play') Builder.draw(g);

    // Evening shade settles on everything the baked light did not reach
    const cx = (L.seatX + L.stationX) / 2, cy = L.counterY - 24;
    const pool = g.createRadialGradient(cx, cy, 10, cx, cy, Math.max(W * 0.52, 190));
    pool.addColorStop(0, mix('#ffffff', '#ffe9cf', night));
    pool.addColorStop(0.45, mix('#fff8ee', '#f0cdb4', night));
    pool.addColorStop(1, mix('#f5e6da', '#a58d9c', night));
    g.globalCompositeOperation = 'multiply';
    box(g, 0, 0, W, L.trayY, pool);
    g.globalCompositeOperation = 'screen';
    this.drawLight(g, night);
    g.globalCompositeOperation = 'source-over';

    this.eachBulb((x, y, i, power) => {
      const rot = Math.sin(Game.time * 1.3 + i) * 0.1;
      drawSprite(g, fairySprite(false), x, y, { ay: 0, rot });
      drawSprite(g, fairySprite(true), x, y, { ay: 0, rot, alpha: Math.min(1, power * 1.2) });
    });
    L.lamps.forEach((l, i) => drawSprite(g, lampSprite(), l.x + 0.5, l.y - 3, { ay: 0, rot: Math.sin(Game.time * 0.8 + i * 2) * 0.02 }));
    if (Shop.level('candles')) this.drawFlames(g);
    if (Shop.level('neon')) drawSprite(g, decorSprite('neon'), L.decor.neon.x, L.decor.neon.y, { alpha: Math.sin(Game.time * 37) > 0.985 ? 0.5 : 1 });
  },

  drawDecor(g) {
    const { decor } = View.L, s = View.portrait ? 0.95 : 1;
    for (const id of ['flowers', 'candles', 'cake', 'record']) {
      if (Shop.level(id)) drawSprite(g, decorSprite(id), decor[id].x, decor[id].y, { ay: 1, sx: s });
    }
  },

  /* Flame tips, matching the wicks in the candle sprite. */
  eachFlame(fn) {
    const { x, y } = View.L.decor.candles, s = View.portrait ? 0.95 : 1;
    [[-8.5, -20], [-0.5, -27], [7.5, -17]].forEach(([dx, dy], i) => fn(x + dx * s, y + dy * s, 0.85 + Math.sin(Game.time * 11 + i * 2) * 0.1 + Math.sin(Game.time * 23 + i) * 0.06));
  },
  drawFlames(g) {
    this.eachFlame((x, y, f) => {
      g.fillStyle = '#f08a3c'; pixelPath(g, x - 1.7, y - 5 * f, 3.4, 5 * f, 1); g.fill();
      box(g, x - 0.7, y - 3.4 * f, 1.4, 3 * f, '#fff3b8');
    });
  },

  drawLight(g, night) {
    const { W, L } = View, win = L.window;
    const glow = (color, x, y, w, h, alpha) => {
      if (alpha <= 0.01) return;
      g.globalAlpha = Math.min(1, alpha);
      g.drawImage(Art.glow(color).c, x - w / 2, y - h / 2, w, h);
      g.globalAlpha = 1;
    };

    // Pendant lamps: a bright halo and a soft cone of light
    for (const l of L.lamps) {
      const power = lerp(0.5, 1, night);
      glow('#ffb35c', l.x, l.y + 14, 74, 62, 0.7 * power);
      const cone = g.createLinearGradient(0, l.y + 12, 0, L.counterY + 6);
      cone.addColorStop(0, `rgba(255,190,110,${0.06 * power})`);
      cone.addColorStop(1, 'rgba(255,170,90,0)');
      g.fillStyle = cone;
      for (let i = 0; i < 5; i++) {                             // nested cones give it a soft edge
        const near = 13 - i * 1.6, far = 74 - i * 11;
        g.beginPath();
        g.moveTo(l.x - near, l.y + 12); g.lineTo(l.x + near, l.y + 12); g.lineTo(l.x + far, L.counterY + 6); g.lineTo(l.x - far, L.counterY + 6);
        g.fill();
      }
    }

    // Grey daylight falling in, or moonlight
    const sun = clamp(1 - night * 1.6, 0, 1) * lerp(0.26, 0.1, Street.rain);
    if (sun > 0.01) {
      const beam = g.createLinearGradient(win.x, win.y, win.x + 120, L.trayY);
      beam.addColorStop(0, `rgba(255,236,200,${sun})`);
      beam.addColorStop(1, 'rgba(255,236,200,0)');
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(win.x + 8, win.y + win.h); g.lineTo(win.x + win.w - 8, win.y + 20);
      g.lineTo(win.x + win.w + 90, L.trayY); g.lineTo(win.x + 50, L.trayY);
      g.fill();
    }
    const moon = Street.moon();
    if (moon) glow('#ffe8b8', win.x + moon.x, win.y + moon.y, 44, 44, night * 0.4 * (1 - Street.rain * 0.5));

    this.eachBulb((x, y, i, power) => glow('#ffb04a', x, y + 5, 30, 30, power * 0.7));
    if (Shop.level('candles')) this.eachFlame((x, y, f) => glow('#ff9a3c', x, y - 2, 62 * f, 56 * f, lerp(0.22, 0.5, night)));
    if (Shop.level('neon')) {
      const { x, y } = L.decor.neon;
      glow('#ff4a2c', x, y, 96, 88, lerp(0.35, 0.8, night));
    }
    glow('#ffb870', (L.seatX + L.stationX) / 2, L.counterY - 20, W * 0.8, 190, night * 0.14);
  },

  drawBoard(g) {
    const b = View.L.board, cx = b.x + b.w / 2, list = available('base'), room = b.h - 25;
    const cols = room / list.length < 8 ? 2 : 1, rows = Math.ceil(list.length / cols), pitch = Math.min(13, room / rows);
    const colW = (b.w - 18 - (cols - 1) * 7) / cols, size = Math.min(6, pitch - 1.5, colW / 8.4);
    text(g, 'MENU', cx, b.y + 12, 8, '#ffe9c4');
    for (const side of [-1, 1]) { box(g, cx + side * 24 - 2, b.y + 11, 4, 1, '#e58a6a'); box(g, cx + side * 24 - 0.5, b.y + 9.5, 1, 4, '#e58a6a'); }
    list.forEach((id, i) => {
      const x = b.x + 9 + Math.floor(i / rows) * (colW + 7), y = b.y + 19 + (i % rows + 0.5) * pitch;
      text(g, LABELS[id], x, y, size, ['#f6e6c8', '#f0c8a0', '#cfdcb8'][i % 3], { align: 'left' });
      text(g, String(PRICE[id]), x + colW, y, size, '#ffc566', { align: 'right' });
      for (let dot = x + 3 + LABELS[id].length * size; dot < x + colW - size - 2; dot += 4) box(g, dot, y + size * 0.35, 1, 1, '#7d8a78');
    });
  },
};


/* ======================================================================
   18. RENDERING: BUTTONS, TRAY AND HUD
   ====================================================================== */

/* Buttons are placed while drawing. Only ones drawn this frame can be clicked. */
class Button {
  constructor(id) {
    this.id = id;
    this.x = this.y = this.w = this.h = 0;
    this.hover = 0; this.press = 0; this.shake = 0;
    this.lift = new Spring(0, 340, 14);
    this.show = 1;
    this.seen = -1;
  }
  contains(x, y, grow = 1) {
    return this.seen >= UI.frame - 1 && x >= this.x - grow && x <= this.x + this.w + grow && y >= this.y - grow && y <= this.y + this.h + grow;
  }
  update(dt) {
    this.hover = damp(this.hover, Input.hovered === this ? 1 : 0, 16, dt);
    this.press = damp(this.press, 0, 11, dt);
    this.shake = damp(this.shake, 0, 6, dt);
    this.lift.step(dt);
  }
  /* Runs draw(x, y, w, h) with the button's springy transform, centred on 0, 0. */
  draw(g, { x, y, w, h }, draw) {
    Object.assign(this, { x, y, w, h });
    const s = (1 + this.hover * 0.04 - this.press * 0.09 + this.lift.v * 0.3) * this.show;
    if (s < 0.02) return;
    if (this.show > 0.5) this.seen = UI.frame;
    g.save();
    g.translate(x + w / 2 + Math.sin(this.shake * 22) * this.shake * 3, y + h / 2 - this.hover * 1.5 + this.press * 2);
    g.scale(s, s);
    draw(-w / 2, -h / 2, w, h);
    g.restore();
  }
}

const bubbleTailSprite = () => Art.sprite('bubble-tail', 13, 11, p => p.rows(0, 0, [
  '...........LL', '........LLLww', '.....LLLwwwww', '..LLLwwwwwwww', 'LLwwwwwwwwwww', '.LLwwwwwwwwww',
  '...LLwwwwwwww', '.....LLwwwwww', '.......LLwwww', '.........LLww', '...........LL'], { L: COLOR.paperLine, w: COLOR.paper }));

/* The two surfaces every panel is made of. */
const woodPanel = (g, x, y, w, h, o = {}) => panel(g, x, y, w, h, { fill: COLOR.wood, line: COLOR.woodLine, lip: COLOR.woodDark, shine: '#b57b50', r: 4, depth: 3, ...o });
const paperPanel = (g, x, y, w, h, o = {}) => panel(g, x, y, w, h, { fill: COLOR.paper, line: COLOR.paperLine, lip: COLOR.paperDark, shine: '#fffaf0', r: 4, depth: 3, ...o });

const UI = {
  frame: 0,
  buttons: new Map(),
  hints: {},                 // step id -> how strongly its label is flashing
  banner: { text: '', t: 9 },
  coinBump: new Spring(0, 320, 12),
  comboPop: new Spring(0, 300, 12),

  button(id) {
    if (!this.buttons.has(id)) this.buttons.set(id, new Button(id));
    return this.buttons.get(id);
  },
  hint(step) { this.hints[step] = 1; },
  announce(str) { this.banner = { text: str, t: 0 }; },

  press(b) {
    b.press = 1;
    b.lift.kick(3);
    const actions = {
      serve: () => Builder.serve(),
      trash: () => Builder.trash(),
      mute: () => Game.toggleMute(),
      start: () => Title.start(),
      restart: () => Title.restart(),
      shop: () => Transition.run(() => Game.openShop()),
      nextDay: () => Transition.run(() => Game.startDay()),
    };
    if (b.id.startsWith('buy-')) Shop.buy(b.id.slice(4));
    else if (actions[b.id]) actions[b.id]();
    else Builder.click(b.id);
  },

  update(dt) {
    for (const b of this.buttons.values()) b.update(dt);
    const trash = this.button('trash');
    trash.show = damp(trash.show, Builder.drink.cup ? 1 : 0, 14, dt);
    for (const id in this.hints) this.hints[id] = damp(this.hints[id], 0, 2.5, dt);
    this.banner.t += dt;
    this.coinBump.step(dt);
    this.comboPop.step(dt);
  },

  draw(g) {
    this.frame++;
    if (Game.screen === 'play') {
      this.drawTray(g);
      this.drawTrash(g);
      for (const c of Game.customers) c.drawMood(g);
      for (const c of Game.customers) this.drawBubble(g, c);
      Builder.drawPour(g);
      this.drawHud(g);
    } else if (Game.screen === 'title') Title.draw(g);
    else if (Game.screen === 'summary') Summary.draw(g);
    else if (Game.screen === 'shop') ShopScreen.draw(g);
    this.drawMute(g);
    Particles.draw(g);
    this.drawBanner(g);
  },

  drawTray(g) {
    const { L } = View;
    for (const label of L.labels) this.drawStepLabel(g, label);
    for (const tile of L.tiles) this.drawIngredient(g, tile);
    this.drawServe(g, L.serve);
  },

  /* Little brass name plates above each group. */
  drawStepLabel(g, { step, x, y, w }) {
    const active = Builder.nextStep === step.id, flash = this.hints[step.id] || 0;
    const pulse = active ? 0.5 + Math.sin(Game.time * 6) * 0.5 : 0;
    const str = `${STEPS.indexOf(step) + 1} ${step.title}`, size = fitSize(str, w - 2, 6), wide = str.length * size + 8;
    g.save();
    g.translate(x + w / 2 + Math.sin(flash * 24) * flash * 4, y + 5 - pulse * 0.8);
    g.scale(1 + flash * 0.15, 1 + flash * 0.15);
    panel(g, -wide / 2, -5.5, wide, 11, {
      fill: flash > 0.2 ? '#f08a6a' : active ? '#ffd071' : '#cf9a5e', line: COLOR.woodLine, lip: flash > 0.2 ? '#b5503c' : active ? '#e09a3c' : '#9a6a3c', shine: active ? '#fff0c0' : '#ebc08a', r: 2, depth: 1,
    });
    text(g, str, 0, -0.2, size, COLOR.ink);
    g.restore();
  },

  /* Wooden tile with a paper label that holds the ingredient. */
  drawIngredient(g, tile) {
    const { id, step } = tile, on = Builder.has(id), open = Builder.isOpen(id), b = this.button(id);
    b.draw(g, tile, (x, y, w, h) => {
      const tight = h < 40, foot = tight ? 9.5 : 13;
      if (on) panel(g, x - 2, y - 2, w + 4, h + 4, { fill: '#ffd071', line: COLOR.woodLine, shine: '#fff0c0', r: 4 });
      panel(g, x, y, w, h, {
        fill: on ? '#a8703f' : mix(open ? COLOR.wood : '#5e3a28', COLOR.woodLight, b.hover * 0.6), line: COLOR.woodLine,
        lip: on ? '#7a4a28' : COLOR.woodDark, shine: on ? '#e0a968' : open ? '#a87048' : '#74492f', r: 3, depth: 2,
      });
      const paper = on ? '#fff0cf' : mix(step.color, '#f3dcb4', open ? 0.62 + b.hover * 0.2 : 0.35);
      pixelPath(g, x + 3, y + 3, w - 6, h - foot - 3, 2); g.fillStyle = COLOR.woodLine; g.fill();
      pixelPath(g, x + 4, y + 4, w - 8, h - foot - 5, 2); g.fillStyle = open ? paper : mix(paper, '#4a2b1d', 0.45); g.fill();
      box(g, x + 6, y + 4, w - 12, 1, open ? mix(paper, '#4a2b1d', 0.25) : '#3b2018');
      const bob = on ? Math.sin(Game.time * 5) * 0.7 : 0, size = Math.min(1.5, (w - 9) / 20, (h - foot - (tight ? 2 : 4)) / 19);
      drawSprite(g, icon(id), 0, y + (h - foot) / 2 + 1 + bob, { sx: size * (1 + b.hover * 0.07), alpha: open ? 1 : 0.5 });
      const name = LABELS[id], max = tight ? 5.4 : 6;
      text(g, name, 0, y + h - foot / 2 - 1.5, Math.min(fitSize(name, w - 4, max), fitSize('COFFEE', w - 6, max)), on ? '#fff3d6' : open ? COLOR.cream : '#a88468');
    });
  },

  drawServe(g, rect) {
    const b = this.button('serve'), ready = Builder.ready, waiting = Game.customers.some(c => c.canBeServed);
    const pulse = ready && waiting ? 0.5 + Math.sin(Game.time * 6) * 0.5 : 0;
    b.draw(g, rect, (x, y, w, h) => {
      const grow = pulse * 1.6;
      if (pulse) panel(g, x - 1 - grow, y - 1 - grow, w + 2 + grow * 2, h + 2 + grow * 2, { fill: '#fff0c0', line: '#b8642a', shine: null, r: 4 });
      panel(g, x, y, w, h, {
        fill: ready ? mix('#ee9440', '#ffb35c', b.hover) : '#6e4a38', line: COLOR.woodLine,
        lip: ready ? '#b8602a' : '#4a2b1d', shine: ready ? '#ffd79c' : '#8a6048', r: 4, depth: 4,
      });
      const ring = pulse ? Math.sin(Game.time * 18) * 0.12 * pulse : 0, tall = h > 46;
      drawSprite(g, icon('bell'), tall ? 0 : x + 16, tall ? y + h * 0.36 : -1, { sx: tall ? 1.5 : 1.15, rot: ring, alpha: ready ? 1 : 0.45 });
      text(g, 'SERVE', tall ? 0 : 11, tall ? y + h * 0.75 : -1, fitSize('SERVE', w - (tall ? 12 : 36), 9), ready ? '#fffaf0' : '#a88468', { outline: ready ? '#8a3f18' : null });
    });
  },

  drawTrash(g) {
    const b = this.button('trash');
    b.draw(g, View.L.trash, (x, y, w, h) => {
      panel(g, x, y, w, h, { fill: mix('#c9573f', '#e5735a', b.hover), line: COLOR.woodLine, lip: '#8f3526', shine: '#f0a08a', r: 4, depth: 2 });
      drawSprite(g, icon('trash'), 0, -1, { sx: w / 30 });
    });
  },

  /* Speech bubble: drink name, a picture of it, and what goes in. */
  drawBubble(g, c) {
    const scale = c.bubble.v;
    if (scale < 0.04) return;
    const L = View.L, b = L.bubble, d = c.order, items = Orders.list(d), name = Orders.name(d);
    const wrong = c.verdict && !c.verdict.ok ? c.verdict.missing : [];

    g.save();
    g.translate(b.x, b.y + b.h * b.s + Math.sin(Game.time * 2) * 0.8);          // grows out of its tail
    g.scale(scale * b.s, scale * b.s);
    g.translate(0, -b.h);
    paperPanel(g, 0, 0, b.w, b.h, { r: 5, depth: 2, shine: null });
    drawSprite(g, bubbleTailSprite(), 2, b.h - 15, { ax: 1 });
    pixelPath(g, 4, 4, b.w - 8, 12, 3); g.fillStyle = '#efd09a'; g.fill();
    text(g, name, b.w / 2, 10, fitSize(name, b.w - 16, 6.5), '#7a3420');

    const tall = CUPS[d.cup].h + toppingHeight(d), size = Math.min(0.8, 42 / tall);
    drawDrink(g, finishedVis(d), d.cup === 'mug' ? 21 : 24, 39 + tall * size / 2, size);

    const cols = 3, pitch = 23, rows = Math.ceil(items.length / cols);
    items.forEach((id, i) => {
      const x = 56 + (i % cols) * pitch, y = 39 + (Math.floor(i / cols) - (rows - 1) / 2) * 21.5, bad = wrong.includes(id);
      pixelPath(g, x - 10, y - 10, 20, 20, 3); g.fillStyle = bad ? '#f5b09c' : mix(STEPS.find(s => s.items.includes(id)).color, COLOR.paper, 0.55); g.fill();
      drawSprite(g, icon(id), x + (bad ? Math.sin(c.t * 40) * Math.max(0, 1 - c.t) * 2 : 0), y, { sx: 0.88 });
      if (bad) text(g, 'X', x + 6, y + 6, 7, '#d4362a', { outline: COLOR.paper });
    });
    g.restore();
  },

  drawHud(g) {
    const { night } = Street.sky, y = 4;
    const hour = lerp(CONFIG.openHour, CONFIG.closeHour, Game.dayTime), h24 = Math.floor(hour), minutes = Math.floor((hour - h24) * 6) * 10;
    const clock = Game.dayTime >= CONFIG.lastOrder ? 'CLOSING' : `${h24 % 12 || 12}:${String(minutes).padStart(2, '0')}${h24 % 24 < 12 ? 'AM' : 'PM'}`;

    // Day, clock and day progress
    woodPanel(g, 5, y, 106, 21, { depth: 2 });
    pixelPath(g, 9, y + 3, 16, 14, 2); g.fillStyle = css(Street.sky.colors[1]); g.fill();
    drawSprite(g, night > 0.5 ? moonSprite() : sunSprite(), 17, y + 10, { sx: night > 0.5 ? 0.6 : 0.5, rot: Math.sin(Game.time) * 0.12 });
    text(g, `DAY ${Game.day}`, 29, y + 7, 6, COLOR.cream, { align: 'left' });
    text(g, clock, 106, y + 7, 5, Game.dayTime >= CONFIG.lastOrder ? '#ff9a6a' : '#e0ac78', { align: 'right' });
    box(g, 29, y + 12, 77, 5, COLOR.woodLine);
    box(g, 30, y + 13, 75, 3, '#4a2b1d');
    box(g, 30, y + 13, 75 * Game.dayTime, 3, mix('#ffc566', '#a98cc8', night));
    box(g, 30, y + 13, 75 * Game.dayTime, 1, 'rgba(255,255,255,.4)');

    this.drawCoins(g, View.W - 98, y);

    // Combo badge
    if (Game.combo > 1) {
      const str = `COMBO ${Game.combo}`, mult = `X${Game.comboMult(Game.combo)}`, s = 1 + this.comboPop.v * 0.25;
      const wide = str.length * 5.5 + mult.length * 6 + 15, cx = View.W - 6 - wide / 2, cy = y + 31;
      g.save();
      g.translate(cx, cy + Math.sin(Game.time * 5));
      g.scale(s, s);
      panel(g, -wide / 2, -7, wide, 14, { fill: '#d9573c', line: COLOR.woodLine, lip: '#9a3322', shine: '#f7a080', r: 3, depth: 1 });
      text(g, str, 5 - wide / 2, -0.4, 5.5, '#fff0d0', { align: 'left' });
      text(g, mult, wide / 2 - 4, -0.4, 6, '#ffd257', { align: 'right' });
      g.restore();
    }
  },

  drawCoins(g, x, y) {
    const s = 1 + this.coinBump.v * 0.1;
    woodPanel(g, x, y, 70, 21, { depth: 2 });
    drawSprite(g, icon('coin'), x + 12, y + 10, { sx: 0.85 * s });
    const str = String(Math.round(Game.shownCoins));
    g.save();
    g.translate(x + 42, y + 10);
    g.scale(s, s);
    text(g, str, 0, 0, fitSize(str, 42, 8), COLOR.coin);
    g.restore();
  },

  drawMute(g) {
    this.button('mute').draw(g, { x: View.W - 25, y: 4, w: 20, h: 21 }, (x, y, w, h) => {
      woodPanel(g, x, y, w, h, { depth: 2 });
      drawSprite(g, icon(Sound.muted ? 'soundOff' : 'soundOn'), 0.5, -1, { sx: 0.85 });
    });
  },

  drawBanner(g) {
    const { text: str, t } = this.banner;
    if (t > 2.2) return;
    const { W, L } = View, inT = Ease.outBack(Math.min(1, t * 2.6)), out = Ease.inOut(clamp((t - 1.7) * 2.4, 0, 1)), wide = str.length * 13 + 44;
    g.save();
    g.translate(W / 2, L.counterY * 0.42 - out * 30);
    g.scale(inT * Math.min(1, (W - 16) / wide), inT * Math.min(1, (W - 16) / wide));
    g.globalAlpha = 1 - out;
    woodPanel(g, -wide / 2, -19, wide, 38, { r: 5, depth: 4 });
    text(g, str, 0, -1, 13, COLOR.amber, { outline: COLOR.woodLine });
    g.restore();
  },

  /* Big wooden call-to-action button shared by the menu screens. */
  drawBigButton(g, id, rect, label, { size = 10, quiet = false } = {}) {
    const b = this.button(id), pulse = quiet ? 0 : 0.5 + Math.sin(Game.time * 4) * 0.5;
    b.draw(g, rect, (x, y, w, h) => {
      if (pulse) panel(g, x - 1 - pulse, y - 1 - pulse, w + 2 + pulse * 2, h + 2 + pulse * 2, { fill: '#fff0c0', line: '#b8642a', shine: null, r: 4 });
      panel(g, x, y, w, h, quiet
        ? { fill: mix(COLOR.wood, COLOR.woodLight, b.hover), line: COLOR.woodLine, lip: COLOR.woodDark, shine: '#b57b50', r: 4, depth: 3 }
        : { fill: mix('#ee9440', '#ffb35c', b.hover), line: COLOR.woodLine, lip: '#b8602a', shine: '#ffd79c', r: 4, depth: 4 });
      text(g, label, 0, -1.5, fitSize(label, w - 14, size), quiet ? COLOR.cream : '#fffaf0', { outline: quiet ? null : '#8a3f18' });
    });
  },

  dim(g, alpha) { box(g, 0, 0, View.W, View.H, `rgba(22,10,8,${alpha})`); },
};


/* ======================================================================
   19. SCREENS
   ====================================================================== */

/* ---------- Title ---------- */

const Title = {
  age: 0,
  sure: 0,                  // seconds left to confirm "new game"

  get saved() { return Save.data !== null; },

  start() {
    Sound.play('start');
    Transition.run(() => {
      if (!this.saved) return Game.startDay();
      Game.load(Save.data);
      return Save.data.atShop ? Game.openShop() : Game.startDay();
    });
  },

  /* Starting over wipes the save, so it asks for a second tap. */
  restart() {
    if (this.sure > 0) {
      Save.clear();
      Game.reset();
      Sound.play('start');
      Transition.run(() => Game.startDay());
    } else {
      this.sure = 3;
      Sound.play('nope');
    }
  },

  /* Regulars waiting at the counter. */
  drawPets(g, front) {
    const { W, L, portrait } = View, s = L.petScale * (portrait ? 1 : 1.1);
    const cast = portrait ? ['bunny', 'cat', 'bear'] : ['frog', 'bunny', 'cat', 'bear'];
    cast.forEach((species, i) => {
      const x = W * (portrait ? 0.2 + i * 0.3 : 0.28 + i * 0.165), t = Game.time + i * 1.7, hop = Math.max(0, Math.sin(t * 1.4)) ** 12 * 5;
      const mood = (t % 3.6) < 0.14 ? 'blink' : (t % 9) > 7.2 ? 'happy' : 'idle', yaw = Math.round(Math.sin(t * 0.6) * 1.2);
      const breathe = Math.sin(t * 3) * 0.018;
      if (!front) drawSprite(g, petSprite(species, i % 3, mood, yaw), x, L.counterY + PET.sink * s - hop, { ay: 1, sx: s * (1 - breathe), sy: s * (1 + breathe) });
      else for (const dir of [-1, 1]) drawSprite(g, pawSprite(species, i % 3), x + dir * 11 * s, L.counterY + 2 - hop * 0.5, { sx: s });
    });
  },

  draw(g) {
    const { W, H, L } = View, s = Math.min(1.1, (W - 16) / 262), drop = Ease.outBounce(clamp(this.age / 0.9, 0, 1));
    const cy = (View.portrait ? L.counterY * 0.4 : 62) - (1 - drop) * 150;

    // Hanging shop sign
    g.save();
    g.translate(W / 2, cy);
    g.rotate(Math.sin(Game.time * 1.1) * 0.012);
    g.scale(s, s);
    for (const x of [-96, 95]) for (let y = -46; y > -300; y -= 5) { box(g, x, y, 2, 4, '#24120c'); box(g, x, y + 1, 1, 2, '#a87a4c'); }
    woodPanel(g, -126, -46, 252, 88, { r: 5, depth: 5 });
    panel(g, -119, -40, 238, 74, { fill: '#4a2b1d', line: COLOR.woodLine, shine: null, r: 4 });
    for (const [x, y] of [[-113, -34], [109, -34], [-113, 24], [109, 24]]) { box(g, x, y, 4, 4, COLOR.woodLine); box(g, x + 1, y + 1, 2, 2, '#ffc566'); }
    text(g, 'PET PIXEL', 0, -19, 20, '#ffe3b0', { outline: '#24100b' });
    [...'CAFE'].forEach((ch, i) => text(g, ch, -39 + i * 26, 9 + Math.sin(Game.time * 3 + i * 0.8) * 1.5, 25, i % 2 ? '#ffc566' : '#ff9d4a', { outline: '#24100b' }));
    drawDrink(g, finishedVis({ cup: 'mug', base: 'choco', milk: true, toppings: ['whip', 'sprinkles'] }), -84, 29, 0.85);
    drawSprite(g, icon('heart'), 86, 10 + Math.sin(Game.time * 3) * 2, { sx: 1.9 + Math.sin(Game.time * 6) * 0.08 });
    g.restore();

    // Buttons on the counter front
    const ready = Ease.outBack(clamp((this.age - 0.7) * 2, 0, 1)), w = Math.min(190, W - 60), top = L.trayY + (this.saved ? 12 : 20);
    if (ready <= 0) return;
    this.button(g, 'start', { x: W / 2 - w / 2, y: top, w, h: 32 }, this.saved ? `CONTINUE DAY ${Save.data.day}` : 'OPEN THE CAFE', ready);
    if (this.saved) this.button(g, 'restart', { x: W / 2 - 62, y: top + 39, w: 124, h: 20 }, this.sure > 0 ? 'ERASE SAVE?' : 'NEW GAME', ready, { size: 7, quiet: true });
    else if (H - top > 46) text(g, 'COZY DRINKS FOR TINY GUESTS', W / 2, top + 45, fitSize('COZY DRINKS FOR TINY GUESTS', W - 24, 6), '#e0ac78');
  },
  button(g, id, rect, label, show, o) { UI.button(id).show = show; UI.drawBigButton(g, id, rect, label, o); },
};

/* ---------- End of day ---------- */

const Summary = {
  age: 0,
  ticked: 0,

  lines() {
    const d = Game.today;
    return [
      ['HAPPY GUESTS', d.served, 'heart'], ['UNHAPPY', d.missed, null], ['BEST COMBO', d.bestCombo, null],
      ['DRINKS', d.sales, 'coin'], ['TIPS', d.tips, 'coin'],
    ];
  },

  update(dt) {
    this.age += dt;
    // One soft blip as each line appears
    const due = Math.min(6, Math.floor((this.age - 0.5) / 0.3) + 1);
    if (due > this.ticked) { this.ticked = due; Sound.play(due === 6 ? 'buy' : 'click'); if (due === 6 && Game.today.served) Particles.confetti(70); }
  },

  draw(g) {
    const { W, H } = View, d = Game.today, w = Math.min(212, W - 20), h = 168, x = (W - w) / 2, y = (H - h) / 2 + (View.portrait ? -6 : 1);
    const slide = (1 - Ease.outBack(clamp(this.age * 1.8, 0, 1))) * H;
    UI.dim(g, clamp(this.age * 2, 0, 1) * 0.5);
    g.save();
    g.translate(0, slide);

    // A regular peeks over the top of the receipt
    const mood = d.served >= d.missed ? 'happy' : 'sad', peek = Math.sin(Game.time * 3) * 1.5;
    if (y > 24) drawSprite(g, petSprite('cat', 0, mood, 0), W / 2, y + 34 + peek, { ay: 1, sx: 0.9 });
    paperPanel(g, x, y, w, h, { r: 5, depth: 4 });
    for (const dir of [-1, 1]) drawSprite(g, pawSprite('cat', 0), W / 2 + dir * 12, y + 1 + peek * 0.4, { sx: 0.95 });
    text(g, `DAY ${d.day} DONE!`, W / 2, y + 17, 11, '#b5482c');
    for (let i = x + 10; i < x + w - 10; i += 5) box(g, i, y + 28, 3, 1, '#b58d66');

    this.lines().forEach(([label, value, sign], i) => {
      const t = clamp((this.age - 0.5 - i * 0.3) * 4, 0, 1);
      if (t <= 0) return;
      const ly = y + 39 + i * 14;
      g.globalAlpha = t;
      text(g, label, x + 14 - (1 - t) * 10, ly, 7, COLOR.ink, { align: 'left' });
      text(g, String(Math.round(value * Ease.outCubic(t))), x + w - 28, ly, 7, COLOR.ink, { align: 'right' });
      if (sign) drawSprite(g, icon(sign), x + w - 18, ly, { sx: 0.62 });
      g.globalAlpha = 1;
    });

    const t = clamp((this.age - 2) * 3, 0, 1);
    for (let i = x + 10; i < x + w - 10; i += 5) box(g, i, y + 106, 3, 1, '#b58d66');
    if (t > 0) {
      const s = Ease.outBack(t);
      text(g, 'EARNED', x + 14, y + 119, 9, '#b5482c', { align: 'left' });
      text(g, String(Math.round((d.sales + d.tips) * Ease.outCubic(t))), x + w - 30, y + 119, 10 * s, '#b5482c', { align: 'right' });
      drawSprite(g, icon('coin'), x + w - 18, y + 119, { sx: 0.85 * s });
      UI.drawBigButton(g, 'shop', { x: W / 2 - 62, y: y + 133, w: 124, h: 25 }, 'VISIT SHOP', { size: 9 });
    }
    g.restore();
  },
};

/* ---------- Shop ---------- */

const ShopScreen = {
  age: 0,

  draw(g) {
    const { W, H, portrait } = View, cols = portrait ? 4 : 7, rows = Math.ceil(Shop.items.length / cols), gap = 4;
    const top = portrait ? 52 : 31, bottom = portrait ? 42 : 34;
    const cw = Math.min(78, (W - 12 - gap * (cols - 1)) / cols), ch = Math.min(portrait ? 116 : 98, (H - top - bottom - gap * (rows - 1)) / rows);
    const left = (W - cw * cols - gap * (cols - 1)) / 2;
    UI.dim(g, 0.62);

    const tx = portrait ? W / 2 : 8 + 62, ty = portrait ? 39 : 14;
    if (!portrait) woodPanel(g, 6, 4, 128, 21, { depth: 2 });
    text(g, 'UPGRADE SHOP', tx, ty, portrait ? 11 : 9, COLOR.amber, { outline: COLOR.woodLine });
    UI.drawCoins(g, W - 98, 4);

    Shop.items.forEach((item, i) => {
      const pop = Ease.outBack(clamp((this.age - i * 0.035) * 3.5, 0, 1)), b = UI.button('buy-' + item.id);
      b.show = pop;
      b.draw(g, { x: left + (i % cols) * (cw + gap), y: top + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }, (x, y, w, h) => this.card(g, item, b, x, y, w, h));
    });
    UI.drawBigButton(g, 'nextDay', { x: W / 2 - 80, y: H - bottom + (portrait ? 8 : 4), w: 160, h: 25 }, `OPEN DAY ${Game.day}`, { size: 10 });
  },

  card(g, item, b, x, y, w, h) {
    const done = Shop.soldOut(item), cost = Shop.price(item), rich = !done && Game.coins >= cost, color = Shop.colors[item.kind], level = Shop.level(item.id);
    woodPanel(g, x, y, w, h, { fill: done ? '#5a4a30' : mix(COLOR.wood, COLOR.woodLight, b.hover), lip: done ? '#3a3020' : COLOR.woodDark, shine: done ? '#8f8050' : '#b57b50', r: 4 });
    const ph = h - 45;
    pixelPath(g, x + 4, y + 4, w - 8, ph, 3); g.fillStyle = COLOR.woodLine; g.fill();
    pixelPath(g, x + 5, y + 5, w - 10, ph - 2, 3); g.fillStyle = mix(color, '#f6e2bc', rich || done ? 0.62 : 0.3); g.fill();
    this.picture(g, item, 0, y + 4 + ph / 2, w - 12, ph - 4, b.hover);
    text(g, item.name, 0, y + h - 34.5, fitSize(item.name, w - 8, 7), COLOR.cream);
    text(g, item.note, 0, y + h - 25.5, fitSize(item.note, w - 6, 5), mix(color, '#fff0d0', 0.35));

    const py = y + h - 20;
    panel(g, x + 5, py, w - 10, 14, done ? { fill: '#7f9a4c', line: COLOR.woodLine, lip: '#56702f', shine: '#b4cc7c', r: 2, depth: 1 }
      : rich ? { fill: mix('#ee9440', '#ffb35c', b.hover), line: COLOR.woodLine, lip: '#b8602a', shine: '#ffd79c', r: 2, depth: 1 }
        : { fill: '#5e3a28', line: COLOR.woodLine, lip: '#3f2419', shine: null, r: 2, depth: 1 });
    if (done) text(g, 'OWNED', 0, py + 6.6, 6, '#fbffe6');
    else {
      const wide = String(cost).length * 7 + 13;
      drawSprite(g, icon('coin'), -wide / 2 + 5, py + 6.6, { sx: 0.6, alpha: rich ? 1 : 0.6 });
      text(g, String(cost), -wide / 2 + 13, py + 6.6, 7, rich ? '#fffaf0' : '#b08a70', { align: 'left' });
    }
    if (item.price.length > 1) for (let i = 0; i < item.price.length; i++) box(g, x + 8 + i * 6, y + 8, 4, 4, i < level ? '#7f9a4c' : '#b08a66');
  },

  picture(g, item, x, y, w, h, hover) {
    const bob = Math.sin(Game.time * 3 + item.price[0]) * 0.8, grow = 1 + hover * 0.08;
    if (item.kind === 'pet') {
      g.save();
      g.beginPath(); g.rect(x - w / 2, y - h / 2 + 1, w, h - 1); g.clip();
      drawSprite(g, petSprite(item.id, 0, hover > 0.5 ? 'happy' : 'idle', Math.round(Math.sin(Game.time * 0.9 + item.price[0]) * 1.4)), x, y + h / 2 + 20 + bob, { ay: 1, sx: Math.min(1.05, h / 46) * grow });
      g.restore();
    } else if (item.kind === 'decor') {
      const { w: dw, h: dh } = DECOR[item.id], s = Math.min(1, (w - 2) / dw, (h - 2) / dh) * grow;
      if (item.id === 'neon') { pixelPath(g, x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2, 2); g.fillStyle = '#3a2630'; g.fill(); }
      drawSprite(g, decorSprite(item.id), x, y + bob * 0.5, { sx: s });
    } else drawSprite(g, icon(item.id), x, y + bob, { sx: Math.min(1.7, (h - 4) / 20, (w - 6) / 20) * grow });
  },
};

/* ---------- Pixel iris wipe between screens ---------- */

const Transition = {
  t: 1,
  action: null,
  get active() { return this.t < 1; },

  run(action) {
    if (this.active) return;
    this.t = 0;
    this.action = action;
  },
  update(dt) {
    if (!this.active) return;
    this.t = Math.min(1, this.t + dt / 0.95);
    if (this.t >= 0.5 && this.action) { const action = this.action; this.action = null; action(); }
  },
  draw(g) {
    if (!this.active) return;
    const { W, H } = View, p = this.t < 0.5 ? this.t * 2 : 2 - this.t * 2, size = 15;
    if (p > 0.97) { box(g, 0, 0, W, H, '#1a0c09'); return; }
    for (let y = 0; y < H; y += size) for (let x = 0; x < W; x += size) {
      const far = Math.hypot(x + size / 2 - W / 2, y + size / 2 - H / 2) / Math.hypot(W / 2, H / 2);
      const s = clamp(p * 2.1 - (1 - far), 0, 1) * (size + 0.6);
      if (s > 0) box(g, x + (size - s) / 2, y + (size - s) / 2, s, s, '#1a0c09');
    }
  },
};


/* ======================================================================
   20. GAME STATE, ECONOMY AND SAVING
   ====================================================================== */

const Save = {
  key: 'pet-pixel-cafe-save',
  muteKey: 'pet-pixel-cafe-muted',
  data: null,               // last saved game, or null

  /* Storage can be blocked or edited by hand, so nothing here is trusted. */
  read() {
    try {
      const d = JSON.parse(localStorage.getItem(this.key));
      const whole = (v, min) => (Number.isFinite(v) ? Math.max(min, Math.floor(v)) : min);
      const owned = {};
      for (const item of Shop.items) {
        const level = Math.min(item.price.length, whole(d.owned && d.owned[item.id], 0));
        if (level) owned[item.id] = level;
      }
      this.data = { coins: whole(d.coins, 0), day: whole(d.day, 1), totalServed: whole(d.totalServed, 0), atShop: d.atShop === true, owned };
    } catch (e) { this.data = null; }
    try { Sound.muted = localStorage.getItem(this.muteKey) === '1'; } catch (e) { /* storage unavailable */ }
  },
  write() {
    const { coins, day, totalServed, owned, screen } = Game;
    this.data = { coins, day, totalServed, owned: { ...owned }, atShop: screen === 'summary' || screen === 'shop' };
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* storage unavailable */ }
  },
  clear() {
    this.data = null;
    try { localStorage.removeItem(this.key); } catch (e) { /* storage unavailable */ }
  },
  writeMute() {
    try { localStorage.setItem(this.muteKey, Sound.muted ? '1' : '0'); } catch (e) { /* storage unavailable */ }
  },
};

const Game = {
  screen: 'title',        // title, play, summary or shop
  time: 0,                // seconds since the page opened
  day: 1,
  dayTime: 0.9,           // 0 to 1 through the current day; the title shows a cozy evening
  coins: 0,
  shownCoins: 0,          // what the counter displays while coins are still flying in
  totalServed: 0,
  owned: {},
  combo: 0,
  today: null,            // { day, served, missed, sales, tips, bestCombo }
  customers: [],
  spawnTimer: 0,
  shake: 0,
  machineSteam: 0,
  noteTimer: 0,

  reset() { Object.assign(this, { day: 1, coins: 0, shownCoins: 0, totalServed: 0, owned: {}, combo: 0 }); },
  load({ day, coins, totalServed, owned }) { Object.assign(this, { day, coins, shownCoins: coins, totalServed, owned: { ...owned }, combo: 0 }); },

  /* ---------- Flow ---------- */

  startDay() {
    this.today = { day: this.day, served: 0, missed: 0, sales: 0, tips: 0, bestCombo: 0 };
    Object.assign(this, { screen: 'play', dayTime: 0, customers: [], spawnTimer: 1.4, shownCoins: this.coins });
    Builder.reset();
    Particles.list = [];
    View.refresh();                       // new ingredients may need a different tray
    Save.write();
    UI.announce(`DAY ${this.day}`);
  },

  endDay() {
    this.day++;
    this.screen = 'summary';
    this.customers = [];
    this.shownCoins = this.coins;
    Summary.age = Summary.ticked = 0;
    Builder.reset();
    Save.write();
    Sound.play('dayEnd');
  },

  openShop() {
    this.screen = 'shop';
    this.dayTime = 1;
    ShopScreen.age = 0;
    Particles.list = [];
  },

  toggleMute() {
    Sound.muted = !Sound.muted;
    Save.writeMute();
    Sound.play('click');
  },

  /* ---------- Money ---------- */

  comboMult(combo) { return Math.min(CONFIG.comboMax, 1 + (combo - 1) * CONFIG.comboStep); },

  /* A correct drink: pay, tip, grow the combo and celebrate. */
  sale(customer) {
    const { patience, order, species } = customer, L = View.L, d = this.today;
    this.combo++;
    this.totalServed++;
    const mult = this.comboMult(this.combo), price = Orders.price(order);
    const paid = Math.round(price * mult);
    const tip = Math.max(1, Math.round(price * (CONFIG.tip.base + CONFIG.tip.speed * patience) * Shop.tipBoost(species) * mult));
    this.coins += paid + tip;
    d.served++; d.sales += paid; d.tips += tip;
    d.bestCombo = Math.max(d.bestCombo, this.combo);
    Save.write();

    const x = L.seatX, y = Math.max(44, customer.headY - 8), perfect = patience >= CONFIG.perfectAt;
    Particles.coins(x, L.counterY - 24, paid + tip);
    Particles.text(perfect ? 'PERFECT!' : 'YUM!', x, y, '#fff0b8', perfect ? 11 : 10);
    Particles.text(`+${paid}`, x + 34, y + 20, COLOR.coin, 9, 0.15);
    Particles.text(`+${tip} TIP!`, x + 40, y + 34, '#b8e08a', 7, 0.35);
    for (let i = 0; i < (perfect ? 26 : 12); i++) Particles.sparkle(x + rand(-20, 20), y + rand(8, 52), pick(['#ffe49a', '#ffc566', '#fff6e0']));
    UI.comboPop.kick(8);
    Sound.play(perfect ? 'perfect' : 'coin');
    if (perfect && !calmMotion) this.shake = 1;

    if (CONFIG.milestones.includes(this.totalServed)) this.celebrate(`${this.totalServed} SERVED!`);
    else if (this.combo % 5 === 0) this.celebrate(`COMBO ${this.combo}!`);
  },

  lose() {
    this.combo = 0;
    this.today.missed++;
  },

  celebrate(message) {
    Particles.confetti();
    UI.announce(message);
    Sound.play('confetti');
  },

  coinLanded(value) {
    this.shownCoins = Math.min(this.coins, this.shownCoins + value);
    UI.coinBump.kick(5);
    Sound.play('coin');
  },

  /* ---------- Frame update ---------- */

  update(dt) {
    this.time += dt;
    if (this.screen === 'play') this.updateDay(dt);
    if (this.screen === 'title') { Title.age += dt; Title.sure = Math.max(0, Title.sure - dt); }
    if (this.screen === 'summary') Summary.update(dt);
    if (this.screen === 'shop') ShopScreen.age += dt;

    Street.update(dt);
    Builder.update(dt);
    UI.update(dt);
    Particles.update(dt);
    Transition.update(dt);
    this.shake = damp(this.shake, 0, 7, dt);

    const { machineX, counterY, decor } = View.L;
    if (this.screen === 'play' || this.screen === 'title') {
      if (machineX && (this.machineSteam -= dt) <= 0) {
        this.machineSteam = 0.4;
        Particles.steam(machineX + 17, counterY - 12, 0.8);
      }
      if (Shop.level('record') && (this.noteTimer -= dt) <= 0) {
        this.noteTimer = 0.9;
        Particles.note(decor.record.x - 12, decor.record.y - 46);
      }
    }
  },

  updateDay(dt) {
    this.dayTime = Math.min(1, this.dayTime + dt / CONFIG.dayLength);

    // The next animal arrives as soon as the last one starts to leave
    const open = this.dayTime < CONFIG.lastOrder;
    if (open && !this.customers.some(c => c.busy) && (this.spawnTimer -= dt) <= 0) {
      this.customers.push(new Customer(this.day));
      this.spawnTimer = CONFIG.spawnDelay;
    }
    for (const c of this.customers) c.update(dt);
    this.customers = this.customers.filter(c => !c.gone);
    if (!Particles.list.some(p => p.kind === 'coin')) this.shownCoins = this.coins;

    // Closing time: wait for the last guest, then add up the day
    if (this.dayTime >= 1 && !this.customers.length) this.endDay();
  },

  draw() {
    const { S, W, H } = View, jolt = this.shake * 3.2;
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    box(ctx, 0, 0, W, H, '#24120c');
    ctx.save();
    if (jolt > 0.05) {
      ctx.translate(W / 2 + Math.sin(this.time * 71) * jolt, H / 2 + Math.cos(this.time * 57) * jolt);
      ctx.scale(1 + this.shake * 0.02, 1 + this.shake * 0.02);      // hides the edges while shaking
      ctx.translate(-W / 2, -H / 2);
    }
    Scene.draw(ctx);
    UI.draw(ctx);
    ctx.restore();
    Transition.draw(ctx);
  },
};


/* ======================================================================
   21. INPUT AND MAIN LOOP
   ====================================================================== */

/* Mouse and touch share pointer events. */
const Input = {
  hovered: null,

  init() {
    canvas.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      e.preventDefault();
      Sound.unlock();
      const b = this.find(e);
      if (b && !Transition.active) UI.press(b);
    });
    canvas.addEventListener('pointermove', e => {
      this.hovered = e.pointerType === 'mouse' ? this.find(e) : null;
      canvas.style.cursor = this.hovered ? 'pointer' : 'default';
    });
    canvas.addEventListener('pointerleave', () => { this.hovered = null; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('resize', () => View.resize());
  },

  find(e) {
    const r = canvas.getBoundingClientRect(), scale = canvas.width / r.width / View.S;
    const x = (e.clientX - r.left) * scale, y = (e.clientY - r.top) * scale;
    for (const b of UI.buttons.values()) if (b.contains(x, y)) return b;
    return null;
  },
};

function startGame() {
  Save.read();
  if (Save.data) Game.load(Save.data);         // so bought decor already shows on the title
  Input.init();
  View.resize();
  // Canvas text only uses a web font once something has asked for it.
  if (document.fonts) document.fonts.load(`8px ${FONT}`).catch(() => {});

  let last = performance.now();
  const frame = now => {
    const dt = clamp((now - last) / 1000, 0, CONFIG.maxStep);
    last = now;
    Game.update(dt);
    Game.draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

startGame();
