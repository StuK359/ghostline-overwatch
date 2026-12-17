/* ============================================================
   ORBIT / HUD-KIT  —  real-time telemetry components
   v2.3 · vanilla custom elements · no dependencies

   What changed in v2.3
   --------------------
   · <hud-globe>: a tilted, rotating wireframe globe with geo-located
     spike markers (setPoints / `points`). First element of the geo
     family and the first drawn on canvas. Press to hold it, drag (mouse,
     pen or touch) to turn it, flick for inertia, tap or Space to
     stop / resume; arrow keys step it. See README "hud-globe".
   · Fix: <hud-meter> and <hud-load-ring> printed their value rounded to
     the segment grid (98 of 500 read "100"; 45% read "46%"). The commit
     grid is now the printed one; segments derive from it.
   · define() accepts `props` (element-specific accessors, installed
     before upgrade) and returns the element class.

   What changed in v2.2
   --------------------
   · Default accent is now amber (#E8A93D); severity reads as temperature:
     amber accent → orange warn (#E0763A) → red crit (#E0606B). The old
     lavender palette is one :root override away (see MIGRATING-v2.md).

   What changed in v2.1
   --------------------
   · data-signal="none|live" on every value-bearing element: the accent
     ink only claims "live" once a real value has arrived (push, `value`,
     or `demo`); until then the seeded series draws in the dim tone.
     Decorative role="img" marks and chrome are exempt.
   · aria-valuetext reads "awaiting signal" until the first real value.
   · Pairs with hud-kit.css v2.1: :not(:defined) placeholders reserve
     each mark's box before the script lands (zero layout shift on load)
     and metric-matched fallback faces hold the layout through the
     webfont swap.

   What changed from v1.0
   ----------------------
   · Renders at the display refresh rate (60 fps default, HUD.fps(n)),
     with data sampling on a SEPARATE clock (30 Hz default) so stream
     marks keep their v1 pacing while animation doubles in smoothness.
   · Fully reactive: observedAttributes + attributeChangedCallback +
     reflecting prototype accessors, so attribute writes (Vue, Svelte,
     plain HTML) and property writes (React 19) are one code path.
   · One animated scalar per element. push() sets a target; a critically
     damped spring integrates toward it; every renderer reads the same
     quantized value. Never two tweens.
   · Cached DOM writes — an attribute is only touched when it changes.
   · role="meter" + aria-valuenow committed on settle, not per frame.
   ============================================================ */
(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var doc = global.document;
  var raf = global.requestAnimationFrame.bind(global);

  /* ---------- math + format ---------- */
  var clamp = function (v, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var P = function (cx, cy, r, d) { var a = d * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  var n2 = function (v) { return Math.round(v * 100) / 100; };
  var pad = function (v, n) { return String(v).padStart(n, '0'); };
  var hex4 = function (v) { return Math.floor(v).toString(16).toUpperCase().padStart(4, '0'); };
  var num = function (v, d) { var n = parseFloat(v); return isFinite(n) ? n : d; };

  function rng(seed) {
    var s = (seed >>> 0) || 2463534242;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function arcPath(cx, cy, r, a0, a1) {
    var p0 = P(cx, cy, r, a0), p1 = P(cx, cy, r, a1);
    var large = Math.abs(a1 - a0) > 180 ? 1 : 0, sweep = a1 > a0 ? 1 : 0;
    return 'M' + n2(p0[0]) + ' ' + n2(p0[1]) + 'A' + r + ' ' + r + ' 0 ' + large + ' ' + sweep + ' ' + n2(p1[0]) + ' ' + n2(p1[1]);
  }
  function poly(pts) {
    return pts.map(function (p, i) { return (i ? 'L' : 'M') + n2(p[0]) + ' ' + n2(p[1]); }).join('');
  }

  /* ---------- cached DOM writes ----------
     Doubling the frame rate doubles the write pressure. Most writes set
     the value that is already there; the cache turns those into a compare.
     Every hot-path attribute and text write in this file goes through
     A() / T(). Setting an attribute is cheap; invalidating style and
     layout because you set it to the same string is not. */
  function A(node, k, v) {
    var c = node.__a || (node.__a = {});
    if (c[k] === v) return;
    c[k] = v;
    node.setAttribute(k, v);
  }
  function T(node, s) {
    if (node.__t === s) return;
    node.__t = s;
    node.textContent = s;
  }

  /* ---------- clock ----------
     Two rates, deliberately separate:
       clock.fps      — how often marks REDRAW      (default 60)
       clock.sampleHz — how often sources are POLLED (default 30)
     v1 conflated them, so raising the frame rate would have doubled the
     scroll speed of every stream mark. Keeping them apart means fps is a
     pure smoothness knob with no effect on what the data looks like. */
  var mq = global.matchMedia
    ? global.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener: function () {} };
  var reduced = mq.matches;

  var clock = {
    t: 0,
    dt: 0,
    rate: 1,
    running: !reduced,
    subs: new Set(),
    fps: 60,
    interval: 1000 / 60,
    sampleHz: 30,
    frame: 0,
    measured: 0
  };

  var last = 0, sampleAcc = 0, fpsAcc = 0, fpsN = 0;

  function loop(ts) {
    raf(loop);
    if (!last) { last = ts; return; }
    var gap = ts - last;
    /* 1.5 ms of slack. Without it a 16.667 ms budget on a 60 Hz panel
       rejects a 16.6 ms frame and you silently render at 30. */
    if (clock.interval > 1 && gap < clock.interval - 1.5) return;
    last = ts;

    var raw = Math.min(gap / 1000, 1 / 15);   // clamp after a tab-switch stall
    fpsAcc += raw; fpsN++;
    if (fpsAcc >= 0.5) { clock.measured = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }

    if (!clock.running || (doc && doc.hidden)) return;

    var dt = raw * clock.rate;
    clock.t += dt; clock.dt = dt; clock.frame++;

    /* how many data samples this frame is worth */
    var steps = 0, span = 1 / clock.sampleHz;
    sampleAcc += dt;
    while (sampleAcc >= span && steps < 8) { sampleAcc -= span; steps++; }

    clock.subs.forEach(function (fn) { fn(clock.t, dt, steps); });
  }
  raf(loop);

  if (mq.addEventListener) {
    mq.addEventListener('change', function (e) {
      reduced = e.matches;
      if (reduced) clock.running = false;
    });
  }

  /* ---------- viewport gating ----------
     27 marks at 60 fps is a lot of geometry for something scrolled off
     screen. Elements outside the viewport stop rendering (they keep
     sampling, so the buffer is correct when they come back). */
  var io = null;
  function observer() {
    if (io || !global.IntersectionObserver) return io;
    io = new global.IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        e.target._visible = e.isIntersecting;
        if (e.isIntersecting && e.target._up) e.target.render(clock.t, 0);
      });
    }, { rootMargin: '96px' });
    return io;
  }

  /* ---------- demo signal generators ---------- */
  var WORDS = ['SYNC', 'PACKET', 'RELAY', 'BUFFER', 'HANDOFF', 'CHECKSUM', 'INGEST', 'PARITY', 'BEACON', 'FLUSH'];
  function generator(kind, seed) {
    var r = rng(seed), v = r(), phase = r() * 6.28, cool = 0;
    switch (kind) {
      case 'sine':    return function (t) { return 0.5 + 0.42 * Math.sin(t * 0.9 + phase); };
      case 'breathe': return function (t) { return 0.5 + 0.34 * Math.sin(t * 0.35 + phase) + 0.06 * Math.sin(t * 2.7); };
      case 'noise':   return function () { return r(); };
      case 'spike':   return function (t, dt) {
        cool -= dt; if (cool <= 0 && r() > 0.94) { cool = 0.5 + r(); v = 0.75 + r() * 0.25; }
        v += (0.18 - v) * 0.08 + (r() - 0.5) * 0.03; return clamp(v);
      };
      case 'ramp':    return function (t) { return (t * 0.13 + phase) % 1; };
      /* walk is written against the sample rate, not the frame rate, so it
         drifts identically whatever fps is set to */
      default:        return function () { v += (r() - 0.5) * 0.16 + (0.5 - v) * 0.03; return clamp(v); };
    }
  }

  /* ============================================================
     BASE ELEMENT
     ============================================================ */

  /* every element observes these; spec.attrs adds element-specific ones */
  var CONF = ['label', 'unit', 'max', 'warn', 'crit', 'value', 'capacity', 'demo', 'smooth', 'paused'];
  /* changes to these never require rebuilding static chrome */
  var HOT = { value: 1, demo: 1, smooth: 1, paused: 1 };

  var uid = 0;

  class Base extends HTMLElement {
    constructor() {
      super();
      /* the constructor may not touch attributes or children — only fields */
      this._cfg = {};      // parsed attribute state; single source of truth
      this._own = [];      // nodes this element created; torn down on rebuild
      this._visible = true;
      this._value = 0.5;   // target
      this.disp = 0.5;     // animated scalar
      this.vel = 0;
      this.v = 0.5;        // quantized commit value — what every renderer reads
      this.series = [];
    }
  }

  /* ---------- reflecting accessors ----------
     Attribute is the source of truth; the property is a view onto it.
     Defining them on the PROTOTYPE (not in connectedCallback) is what makes
     React 19 take its property path — it tests `name in element`, which is
     false for a field that only exists after connect. */
  function reflect(name, get) {
    Object.defineProperty(Base.prototype, name, {
      configurable: true,
      get: get,
      set: function (v) {
        if (v == null || v === false) this.removeAttribute(name);
        else this.setAttribute(name, v === true ? '' : v);
      }
    });
  }
  reflect('label',    function () { return this._cfg.label || ''; });
  reflect('unit',     function () { return this._cfg.unit || ''; });
  reflect('max',      function () { return num(this._cfg.max, 1) || 1; });
  reflect('warn',     function () { return num(this._cfg.warn, 0.78); });
  reflect('crit',     function () { return num(this._cfg.crit, 0.92); });
  reflect('capacity', function () { return Math.max(2, Math.round(num(this._cfg.capacity, this.defaultCap || 64))); });
  reflect('demo',     function () { return this._cfg.demo == null ? null : (this._cfg.demo || 'walk'); });
  reflect('paused',   function () { return this._cfg.paused != null; });
  /* smoothing time constant in seconds; 0 snaps. Reduced motion forces 0. */
  reflect('smooth',   function () { return reduced ? 0 : Math.max(0, num(this._cfg.smooth, 0.11)); });

  /* legacy field names kept as aliases so element code and user code from
     v1 keeps working */
  Object.defineProperty(Base.prototype, 'warnAt', { configurable: true, get: function () { return this.warn; } });
  Object.defineProperty(Base.prototype, 'critAt', { configurable: true, get: function () { return this.crit; } });
  Object.defineProperty(Base.prototype, 'cap',    { configurable: true, get: function () { return this.capacity; } });

  /* value is property-only (never reflected) — the same convention as
     input.value. Reflecting a 60 Hz signal into an attribute would be a
     mutation-observer flood for no benefit. */
  Object.defineProperty(Base.prototype, 'value', {
    configurable: true,
    get: function () { return this._value; },
    set: function (v) { this.push(v); }
  });

  Base.prototype.quantum = 0;   // 0 = continuous; elements override in build()
  Base.prototype.semantics = 'meter';

  Base.prototype.attributeChangedCallback = function (name, old, val) {
    if (old === val) return;
    this._cfg[name] = val;
    if (!this._up) return;                       // pre-connect: record only

    if (name === 'value')  { this.push(num(val, this._value)); return; }
    if (name === 'demo')   { this.gen = val == null ? null : generator(val || 'walk', this.uid * 9176); if (this.gen) this.signalLive(); return; }
    if (name === 'capacity') { while (this.series.length > this.cap) this.series.shift(); }
    if (HOT[name] || (this._hot && this._hot[name])) return;

    this.invalidate();
  };

  /* props set before the definition upgraded (framework hydration order)
     land as own properties that shadow the prototype accessors */
  Base.prototype._upgradeProps = function () {
    var self = this;
    this._attrs.forEach(function (p) {
      if (Object.prototype.hasOwnProperty.call(self, p)) {
        var v = self[p];
        delete self[p];
        self[p] = v;
      }
    });
  };

  Base.prototype.connectedCallback = function () {
    if (this._up) {                              // re-attach (keyed list move)
      clock.subs.add(this._tick);
      if (global.IntersectionObserver) observer().observe(this);
      return;
    }
    this.uid = ++uid;
    this.rand = rng(this.uid * 2654435761);

    /* Attributes present at parse time have already fired
       attributeChangedCallback; this catches anything set imperatively
       between construction and connection. Both happen while _up is still
       false, so nothing renders and a pre-upgrade `value` is treated as a
       seed rather than as the first sample of a stream. */
    for (var i = 0; i < this._attrs.length; i++) {
      var a = this._attrs[i];
      if (this._cfg[a] == null && this.hasAttribute(a)) this._cfg[a] = this.getAttribute(a);
    }
    this._upgradeProps();
    var hasV = this._cfg.value != null || this._seed;
    this._up = true;
    if (this._cfg.value != null) this._value = clamp(num(this._cfg.value, 0.5));
    this.disp = this.v = this._value;
    this.series = [];
    this.seedSeries(hasV);

    if (!this.dom && !this.svg) {
      this.svg = doc.createElementNS(NS, 'svg');
      this.svg.setAttribute('viewBox', this.viewBox || '0 0 100 100');
      /* the picture is not the value — the host carries the semantics */
      this.svg.setAttribute('aria-hidden', 'true');
      this.svg.setAttribute('focusable', 'false');
      this.appendChild(this.svg);
    }

    this.gen = this._cfg.demo == null ? null : generator(this._cfg.demo || 'walk', this.uid * 9176);
    /* a value-bearing element that has never seen a value is not "live";
       its accent only activates once data actually arrives (or a demo
       feed is on). Decorative marks (role="img") and chrome animate
       ambiently by design, so they are exempt and never carry the flag. */
    if (this.semantics === 'meter') {
      this._sig = (hasV || this.gen) ? 'live' : 'none';
      this.setAttribute('data-signal', this._sig);
    } else {
      this._sig = 'live';
    }
    this.applySemantics();
    if (this.build) this.build();

    var self = this;
    this._tick = function (t, dt, steps) {
      if (self.paused) return;
      if (self.gen) for (var s = 0; s < steps; s++) self.push(self.gen(t, dt), true);
      self.advance(dt);
      if (self.semantics === 'meter') self.syncAria();
      if (!self._visible) return;
      if (self.renderHz && t - (self._rt || -1) < 1 / self.renderHz) return;
      self._rt = t;
      self.render(t, dt);
    };
    clock.subs.add(this._tick);
    if (global.IntersectionObserver) observer().observe(this);

    this.advance(0);
    this.render(clock.t, 0);
  };

  Base.prototype.disconnectedCallback = function () {
    clock.subs.delete(this._tick);
    if (io) io.unobserve(this);
    clearTimeout(this._ariaT);
  };

  /* ---------- rebuild on config change ----------
     Debounced to one frame, so a framework committing five prop changes
     together rebuilds once. Only nodes this element created are removed,
     so a hud-panel keeps its slotted children and a hud-log keeps its
     scrollback. */
  Base.prototype.invalidate = function () {
    if (this._dirty) return;
    this._dirty = true;
    var self = this;
    raf(function () {
      self._dirty = false;
      if (self._up && self.isConnected) self.remount();
    });
  };

  Base.prototype.remount = function () {
    for (var i = 0; i < this._own.length; i++) {
      var n = this._own[i];
      if (n.parentNode) n.parentNode.removeChild(n);
    }
    this._own = [];
    while (this.series.length > this.cap) this.series.shift();
    this.applySemantics();
    if (this.build) this.build();
    this.advance(0);
    this.render(clock.t, 0);
  };

  /* ---------- the commit ----------
     One scalar in, one quantized value out. Everything visible is a
     projection of this.v, computed once per frame in one place. */
  Base.prototype.advance = function (dt) {
    var target = this._value, s = this.smooth;
    if (s <= 0 || !clock.running || !dt) {
      this.disp = target; this.vel = 0;
    } else {
      /* critically damped spring, fixed sub-steps so it behaves the same
         on a 60 Hz and a 144 Hz panel. Retargeting mid-flight keeps
         velocity — a new packet never restarts the motion from zero. */
      var w = 2 / s, h = 1 / 480, t = Math.min(dt, 0.064);
      while (t > 0) {
        var step = Math.min(h, t);
        this.vel += (-(w * w) * (this.disp - target) - 2 * w * this.vel) * step;
        this.disp += this.vel * step;
        t -= step;
      }
      if (Math.abs(this.disp - target) < 0.0004 && Math.abs(this.vel) < 0.004) {
        this.disp = target; this.vel = 0;
      }
    }
    var q = this.quantum;
    this.v = q > 0 ? Math.round(this.disp / q) * q : this.disp;
  };

  /* deterministic pre-fill so a paused / reduced-motion page still reads as data */
  Base.prototype.seedSeries = function (keepValue) {
    var r = rng(this.uid * 40503), v = keepValue ? this._value : 0.5, cap = this.cap;
    for (var i = 0; i < cap; i++) { v = clamp(v + (r() - 0.5) * 0.22); this.series.push(v); }
    if (keepValue) this.series[cap - 1] = this._value;
    else this._value = this.disp = this.v = this.series[cap - 1];
  };

  /* ---------- signal state ----------
     "none" until the element has seen a real value; the stylesheet keys
     the accent off this, so the accent is only ever a claim that data has
     actually arrived. Demo generators count as live on purpose -- the
     author explicitly asked for a synthetic feed. */
  Base.prototype.signalLive = function () {
    if (this._sig === 'live') return;
    this._sig = 'live';
    this.setAttribute('data-signal', 'live');
    if (this._up && this.semantics === 'meter') { this._aria = null; this.syncAria(true); }
  };

  Base.prototype.push = function (v, quiet) {
    if (!this._up) {                              // pre-connect property write
      var pv = num(v, NaN);
      if (isFinite(pv)) { this._value = clamp(pv); this._seed = true; }
      return this;
    }
    v = num(v, NaN);
    if (!isFinite(v)) return this;                // a bad packet holds the last reading
    v = clamp(v);
    this.signalLive();
    this._value = v;
    this.series.push(v);
    var cap = this.cap;
    while (this.series.length > cap) this.series.shift();
    if (!quiet && (!clock.running || this.paused)) {
      this.advance(0);
      if (this.semantics === 'meter') this.syncAria(true);
      this.render(clock.t, 0);
    }
    return this;
  };

  Base.prototype.state = function (v) {
    v = v === undefined ? this._value : v;
    return v >= this.crit ? 'crit' : v >= this.warn ? 'warn' : 'ok';
  };
  Base.prototype.syncState = function () {
    var s = this.state();                         // thresholds fire on the real
    if (s !== this._s) {                          // value, not on the animation
      this._s = s;
      this.setAttribute('data-state', s);
    }
  };

  /* ---------- accessibility ---------- */
  Base.prototype.applySemantics = function () {
    var name = this.label || this.tagName.toLowerCase().slice(4).replace(/-/g, ' ');
    if (this.semantics === 'none') return;
    this.setAttribute('aria-label', name);
    if (this.semantics === 'img') { this.setAttribute('role', 'img'); return; }
    this.setAttribute('role', 'meter');
    this.setAttribute('aria-valuemin', '0');
    this.setAttribute('aria-valuemax', String(this.max));
    this._aria = null;
    this.syncAria(true);
  };

  /* Sixty attribute updates a second turns a screen reader into a slot
     machine. Visual surfaces update per frame; the accessibility tree
     updates when the value stops moving. */
  Base.prototype.syncAria = function (now) {
    var v = Math.round(this.v * this.max * 100) / 100;   // the committed value,
    if (v === this._aria) return;                        // same number the digits show
    this._aria = v;
    var self = this;
    var write = function () {
      self._ariaAt = Date.now();
      self.setAttribute('aria-valuenow', String(v));
      self.setAttribute('aria-valuetext', self._sig === 'none'
        ? 'awaiting signal'
        : v + (self.unit ? ' ' + self.unit : ''));
    };
    clearTimeout(this._ariaT);
    /* settle-triggered, with a 1 s staleness floor — a value that never
       stops moving would otherwise never reach the accessibility tree */
    if (now || Date.now() - (this._ariaAt || 0) > 1000) write();
    else this._ariaT = setTimeout(write, 220);
  };

  /* ---------- node helpers (all creation funnels through these, which is
     what makes remount() able to tear down exactly what build() made) ---- */
  Base.prototype.el = function (tag, attrs, parent) {
    var node = doc.createElementNS(NS, tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    (parent || this.svg).appendChild(node);
    if (!parent) this._own.push(node);
    return node;
  };
  Base.prototype.txt = function (x, y, str, cls, anchor) {
    var t = this.el('text', { x: x, y: y, class: 'hud-t ' + (cls || ''), 'text-anchor': anchor || 'start' });
    T(t, str);
    return t;
  };
  Base.prototype.node = function (tag, attrs, parent, before) {
    var node = doc.createElement(tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    var p = parent || this;
    if (before) p.insertBefore(node, before); else p.appendChild(node);
    if (!parent) this._own.push(node);
    return node;
  };
  /* display quantum for a readout showing `dp` decimals of a real-unit value */
  Base.prototype.q = function (dp) { return Math.pow(10, -dp) / this.max; };

  function define(name, spec) {
    var C = class extends Base {};
    for (var k in spec) if (k !== 'attrs' && k !== 'hot' && k !== 'props') C.prototype[k] = spec[k];
    /* element-specific accessors. They must exist BEFORE customElements.define:
       that call upgrades every matching tag already in the document, and
       build() runs inside it. Setter omitted = reflect to the attribute. */
    if (spec.props) Object.keys(spec.props).forEach(function (name) {
      var d = spec.props[name];
      Object.defineProperty(C.prototype, name, {
        configurable: true,
        get: d.get,
        set: d.set || function (v) {
          if (v == null || v === false) this.removeAttribute(name);
          else this.setAttribute(name, v === true ? '' : v);
        }
      });
    });
    var list = CONF.concat(spec.attrs || []);
    C.observedAttributes = list;
    C.prototype._attrs = list;
    if (spec.hot) {
      var h = {};
      spec.hot.forEach(function (a) { h[a] = 1; });
      C.prototype._hot = h;
    }
    customElements.define(name, C);
    return C;
  }

  /* ============================================================
     RADIAL FAMILY
     ============================================================ */

  define('hud-dial', {
    viewBox: '0 0 120 86',
    build: function () {
      var cx = 60, cy = 60, r = 42, a0 = 168, a1 = 372;
      this.a0 = a0; this.a1 = a1; this.cx = cx; this.cy = cy;
      this.dp = this.max > 10 ? 0 : 2;
      /* ONE quantum for the whole element: the needle lands on the value
         the digits print, because both are derived from this.v */
      this.quantum = this.q(this.dp);
      this.el('path', { d: arcPath(cx, cy, r, a0, a1), class: 'hud-hair' });
      for (var i = 0; i <= 28; i++) {
        var a = lerp(a0, a1, i / 28), maj = i % 7 === 0;
        var p1 = P(cx, cy, r, a), p2 = P(cx, cy, r - (maj ? 8 : 4), a);
        this.el('path', { d: poly([p1, p2]), class: maj ? 'hud-stroke' : 'hud-hair' });
      }
      this.needle = this.el('path', { class: 'hud-signal', 'stroke-width': 1.4, 'stroke-linecap': 'round' });
      this.track = this.el('path', { class: 'hud-signal', 'stroke-width': 2.2, opacity: 0.5 });
      this.el('circle', { cx: cx, cy: cy, r: 2.2, class: 'hud-fill' });
      this.val = this.txt(cx, cy - 12, '', 'big', 'middle');
      this.txt(cx, cy + 14, this.label || 'CHANNEL', '', 'middle');
      this.txt(cx - r, cy + 22, 'MIN', 'jp');
      this.txt(cx + r, cy + 22, 'MAX', 'jp', 'end');
    },
    render: function () {
      var v = this.v, a = lerp(this.a0, this.a1, v);
      A(this.needle, 'd', poly([P(this.cx, this.cy, 6, a), P(this.cx, this.cy, 34, a)]));
      A(this.track, 'd', arcPath(this.cx, this.cy, 42, this.a0, Math.max(this.a0 + 0.1, a)));
      T(this.val, (v * this.max).toFixed(this.dp) + (this.unit ? ' ' + this.unit : ''));
      this.syncState();
    }
  });

  define('hud-arc', {
    viewBox: '0 0 120 72',
    build: function () {
      var cx = 60, cy = 58, r = 44;
      this.cx = cx; this.cy = cy; this.r = r;
      this.quantum = this.q(1);
      this.el('path', { d: arcPath(cx, cy, r, 180, 360), class: 'hud-hair' });
      this.el('path', { d: arcPath(cx, cy, r - 7, 180, 360), class: 'hud-hair', opacity: 0.5 });
      this.prog = this.el('path', { class: 'hud-signal', 'stroke-width': 5, 'stroke-linecap': 'butt' });
      this.tipDot = this.el('circle', { r: 2, class: 'hud-fill' });
      this.val = this.txt(cx, cy - 6, '', 'big', 'middle');
      this.sub = this.txt(cx, cy + 5, '', '', 'middle');
      this.txt(cx - r, cy + 10, '00', 'jp');
      this.txt(cx + r, cy + 10, '99', 'jp', 'end');
    },
    render: function () {
      var v = this.v, a = lerp(180.2, 360, v);
      A(this.prog, 'd', arcPath(this.cx, this.cy, this.r, 180, a));
      var tip = P(this.cx, this.cy, this.r, a);
      A(this.tipDot, 'cx', n2(tip[0])); A(this.tipDot, 'cy', n2(tip[1]));
      T(this.val, (v * this.max).toFixed(1));
      T(this.sub, (this.label || 'THROUGHPUT') + (this.unit ? ' / ' + this.unit : ''));
      this.syncState();
    }
  });

  define('hud-load-ring', {
    viewBox: '0 0 100 100', defaultCap: 8,
    build: function () {
      var cx = 50, cy = 50;
      /* v2.3: the commit grid is the PRINTED one (1%), and the 48 segments
         are derived from it. With the grid on the segments the numeral could
         only show multiples of 2.08% — 45% in, "46%" out. */
      this.quantum = 0.01;
      this.segs = [];
      for (var i = 0; i < 48; i++) {
        var a = -90 + i * 7.5;
        var p1 = P(cx, cy, 32, a), p2 = P(cx, cy, 42, a);
        this.segs.push(this.el('path', { d: poly([p1, p2]), class: 'hud-dim', 'stroke-width': 2.4 }));
      }
      this.el('circle', { cx: cx, cy: cy, r: 27, class: 'hud-hair' });
      this.val = this.txt(cx, cy + 2, '', 'big', 'middle');
      this.txt(cx, cy + 12, this.label || 'LOAD', '', 'middle');
      this.txt(cx, cy - 16, 'システム', 'jp', 'middle');
    },
    render: function () {
      var v = this.v, lit = Math.round(v * 48), st = this.state(v);
      var col = st === 'crit' ? 'var(--hud-crit)' : st === 'warn' ? 'var(--hud-warn)' : 'var(--hud-halo)';
      for (var i = 0; i < 48; i++) {
        var on = i < lit;
        A(this.segs[i], 'stroke', on ? col : 'var(--hud-line)');
        A(this.segs[i], 'opacity', on ? (i > lit - 3 ? 1 : 0.72) : 1);
      }
      T(this.val, Math.round(v * 100) + '%');
      this.syncState();
    }
  });

  define('hud-orbit', {
    viewBox: '0 0 120 88', defaultCap: 8, semantics: 'img',
    build: function () {
      var cx = 60, cy = 44;
      this.cx = cx; this.cy = cy;
      var g = this.el('g', { transform: 'rotate(-14 ' + cx + ' ' + cy + ')' });
      this.el('ellipse', { cx: cx, cy: cy, rx: 50, ry: 27, class: 'hud-hair' }, g);
      this.el('ellipse', { cx: cx, cy: cy, rx: 33, ry: 16, class: 'hud-hair', opacity: 0.6 }, g);
      this.el('circle', { cx: cx, cy: cy, r: 5.5, class: 'hud-signal' });
      this.el('circle', { cx: cx, cy: cy, r: 1.6, class: 'hud-fill' });
      this.g = g; this.bodies = [];
      for (var i = 0; i < 3; i++) {
        this.bodies.push({
          rx: [50, 33, 50][i], ry: [27, 16, 27][i], ph: i * 2.2, sp: [0.5, 0.85, 0.28][i],
          dot: this.el('circle', { r: i === 1 ? 2.6 : 1.9, class: 'hud-fill' }, g),
          tie: this.el('path', { class: 'hud-dim', opacity: 0.35 }, g)
        });
      }
      this.txt(4, 82, 'ORBIT / ' + (this.label || 'NODE-07'), 'lit');
      this.rd = this.txt(116, 82, '', '', 'end');
    },
    render: function (t) {
      for (var i = 0; i < 3; i++) {
        var b = this.bodies[i], a = t * b.sp + b.ph;
        var x = this.cx + b.rx * Math.cos(a), y = this.cy + b.ry * Math.sin(a);
        A(b.dot, 'cx', n2(x)); A(b.dot, 'cy', n2(y));
        A(b.dot, 'opacity', n2(0.45 + 0.55 * (0.5 + 0.5 * Math.sin(a))));
        A(b.tie, 'd', poly([[this.cx, this.cy], [x, y]]));
      }
      T(this.rd, 'PHASE ' + pad(Math.floor((t * 28) % 360), 3) + '°');
    }
  });

  define('hud-radar', {
    viewBox: '0 0 100 100', defaultCap: 8, semantics: 'img',
    build: function () {
      var cx = 50, cy = 50;
      this.cx = cx; this.cy = cy;
      [44, 33, 22, 11].forEach(function (r) { this.el('circle', { cx: cx, cy: cy, r: r, class: 'hud-hair' }); }, this);
      for (var i = 0; i < 8; i++) {
        var a = i * 45;
        this.el('path', { d: poly([P(cx, cy, 6, a), P(cx, cy, 44, a)]), class: 'hud-hair', opacity: 0.6 });
      }
      var defs = this.el('defs', {});
      var grad = this.el('linearGradient', { id: 'hudSweep' + this.uid, x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
      this.el('stop', { offset: '0', 'stop-color': 'var(--hud-halo)', 'stop-opacity': '0' }, grad);
      this.el('stop', { offset: '1', 'stop-color': 'var(--hud-halo)', 'stop-opacity': '0.16' }, grad);
      this.wedgeG = this.el('g', {});
      var w1 = P(50, 50, 44, -52);
      this.el('path', { d: 'M50 50L94 50A44 44 0 0 0 ' + n2(w1[0]) + ' ' + n2(w1[1]) + 'Z', fill: 'url(#hudSweep' + this.uid + ')' }, this.wedgeG);
      this.beam = this.el('path', { class: 'hud-signal' });
      this.contacts = [];
      for (var j = 0; j < 6; j++) {
        var ang = this.rand() * 360, rad = 10 + this.rand() * 32;
        var p = P(cx, cy, rad, ang);
        this.contacts.push({
          a: (ang + 360) % 360,
          dot: this.el('circle', { cx: n2(p[0]), cy: n2(p[1]), r: 1.8, class: 'hud-fill' }),
          ring: this.el('circle', { cx: n2(p[0]), cy: n2(p[1]), r: 4, class: 'hud-dim' })
        });
      }
      this.rd = this.txt(50, 97, 'CONTACTS 06 / RANGE 4.2KM', '', 'middle');
    },
    render: function (t) {
      var a = (t * 62) % 360;
      A(this.wedgeG, 'transform', 'rotate(' + n2(a) + ' 50 50)');
      A(this.beam, 'd', poly([[50, 50], P(50, 50, 44, a)]));
      this.contacts.forEach(function (c) {
        var d = (a - c.a + 360) % 360;
        var glow = d < 90 ? 1 - d / 90 : 0;
        A(c.dot, 'opacity', n2(0.18 + 0.82 * glow));
        A(c.ring, 'opacity', n2(glow * 0.6));
        A(c.ring, 'r', n2(3 + (1 - glow) * 4));
      });
    }
  });

  define('hud-burst', {
    viewBox: '0 0 100 100', defaultCap: 56,
    build: function () {
      this.quantum = 0.01;
      this.spokes = [];
      for (var i = 0; i < 56; i++) this.spokes.push(this.el('path', { class: 'hud-signal', 'stroke-width': 1.1 }));
      this.el('circle', { cx: 50, cy: 50, r: 13, class: 'hud-hair' });
      this.el('circle', { cx: 50, cy: 50, r: 1.8, class: 'hud-fill' });
      this.rd = this.txt(50, 52, '', 'mid', 'middle');
    },
    render: function () {
      for (var i = 0; i < 56; i++) {
        var a = i * (360 / 56), v = this.series[i] || 0.2;
        A(this.spokes[i], 'd', poly([P(50, 50, 15, a), P(50, 50, 15 + v * 33, a)]));
        A(this.spokes[i], 'opacity', n2(0.35 + v * 0.65));
      }
      T(this.rd, String(Math.round(this.v * 100)));
    }
  });

  /* ============================================================
     STREAM FAMILY
     ============================================================ */

  define('hud-sparkline', {
    viewBox: '0 0 160 54', defaultCap: 80,
    build: function () {
      this.quantum = this.q(2);
      for (var i = 1; i < 4; i++) this.el('path', { d: 'M0 ' + i * 12 + 'H160', class: 'hud-hair', opacity: 0.55 });
      this.line = this.el('path', { class: 'hud-signal', 'stroke-linejoin': 'round' });
      this.hi = this.el('circle', { r: 1.6, class: 'hud-fill-d' });
      this.tip = this.el('circle', { r: 2.2, class: 'hud-fill' });
      this.tipLine = this.el('path', { class: 'hud-dim', 'stroke-dasharray': '1 2' });
      this.rd = this.txt(0, 52, '', 'lit');
      this.rd2 = this.txt(160, 52, '', '', 'end');
    },
    render: function () {
      var s = this.series, n = s.length, pts = [], hiI = 0;
      for (var i = 0; i < n; i++) {
        pts.push([i / (n - 1) * 160, 44 - s[i] * 40]);
        if (s[i] > s[hiI]) hiI = i;
      }
      A(this.line, 'd', poly(pts));
      A(this.hi, 'cx', n2(pts[hiI][0])); A(this.hi, 'cy', n2(pts[hiI][1]));
      /* the tip rides the animated value, not the last sample, so the
         marker and the readout move together between packets */
      var tx = pts[n - 1][0], ty = 44 - this.v * 40;
      A(this.tip, 'cx', n2(tx)); A(this.tip, 'cy', n2(ty));
      A(this.tipLine, 'd', 'M0 ' + n2(ty) + 'H' + n2(tx));
      T(this.rd, (this.label || 'STREAM') + ' ' + (this.v * this.max).toFixed(2) + ' ' + this.unit);
      T(this.rd2, 'PEAK ' + (s[hiI] * this.max).toFixed(2));
      this.syncState();
    }
  });

  define('hud-area', {
    viewBox: '0 0 160 54', defaultCap: 64,
    build: function () {
      this.quantum = this.q(1);
      var defs = this.el('defs', {});
      var g = this.el('linearGradient', { id: 'hudArea' + this.uid, x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
      this.el('stop', { offset: '0', 'stop-color': 'var(--hud-halo)', 'stop-opacity': '0.4' }, g);
      this.el('stop', { offset: '1', 'stop-color': 'var(--hud-halo)', 'stop-opacity': '0' }, g);
      this.fill = this.el('path', { fill: 'url(#hudArea' + this.uid + ')', stroke: 'none' });
      this.line = this.el('path', { class: 'hud-signal' });
      this.band = this.el('path', { class: 'hud-dim', 'stroke-dasharray': '3 3' });
      this.el('path', { d: 'M0 46H160', class: 'hud-hair' });
      this.rd = this.txt(0, 52, '', '');
    },
    render: function () {
      var s = this.series, n = s.length, pts = [], sum = 0;
      for (var i = 0; i < n; i++) { pts.push([i / (n - 1) * 160, 44 - s[i] * 38]); sum += s[i]; }
      var avg = sum / n, d = poly(pts);
      A(this.line, 'd', d);
      A(this.fill, 'd', d + 'L160 46L0 46Z');
      A(this.band, 'd', 'M0 ' + n2(44 - avg * 38) + 'H160');
      T(this.rd, (this.label || 'INGEST') + ' · AVG ' + (avg * this.max).toFixed(1) + ' ' + this.unit);
    }
  });

  define('hud-bars', {
    viewBox: '0 0 160 54', defaultCap: 44,
    build: function () {
      this.quantum = this.q(1);
      this.bars = [];
      for (var i = 0; i < 44; i++) this.bars.push(this.el('rect', { x: n2(i * 3.6 + 0.4), width: 2.4, class: 'hud-fill' }));
      this.el('path', { d: 'M0 46H160', class: 'hud-hair' });
      this.rd = this.txt(0, 52, '', '');
      this.rd2 = this.txt(160, 52, '', 'lit', 'end');
    },
    render: function () {
      for (var i = 0; i < 44; i++) {
        var v = this.series[i] || 0, h = Math.max(0.8, v * 40);
        A(this.bars[i], 'y', n2(45 - h));
        A(this.bars[i], 'height', n2(h));
        A(this.bars[i], 'opacity', n2(0.3 + v * 0.7));
      }
      T(this.rd, this.label || 'AUDIO-SIGNAL');
      T(this.rd2, (this.v * this.max).toFixed(1) + ' ' + this.unit);
    }
  });

  define('hud-meter', {
    viewBox: '0 0 160 24', defaultCap: 8,
    build: function () {
      /* v2.3: the finer of the segment grid and the printed integer grid.
         Quantizing to the 40 segments alone made the readout lie whenever
         max > 40: 98 of 500 printed "100", 1 of 100 printed "0". Segments
         still come from the same committed value. */
      this.quantum = Math.min(1 / 40, this.q(0));
      this.segs = [];
      for (var i = 0; i < 40; i++) this.segs.push(this.el('rect', { x: n2(i * 3.4), y: 6, width: 2.4, height: 8, class: 'hud-fill' }));
      /* the notch is drawn from the live threshold, so changing warn moves it */
      this.el('path', { d: 'M' + n2(40 * 3.4 * this.warn) + ' 3V17', class: 'hud-stroke' });
      this.rd = this.txt(0, 23, '', '');
      this.rd2 = this.txt(160, 23, '', 'lit', 'end');
    },
    render: function () {
      var v = this.v, lit = Math.round(v * 40), st = this.state(v);
      var col = st === 'crit' ? 'var(--hud-crit)' : st === 'warn' ? 'var(--hud-warn)' : 'var(--hud-halo)';
      for (var i = 0; i < 40; i++) A(this.segs[i], 'fill', i < lit ? col : 'var(--hud-line)');
      T(this.rd, this.label || 'BUS PRESSURE');
      T(this.rd2, Math.round(v * this.max) + ' ' + this.unit);
      this.syncState();
    }
  });

  define('hud-ribbon', {
    viewBox: '0 0 160 54', defaultCap: 8,
    build: function () {
      this.quantum = 0.01;
      this.lines = [];
      for (var i = 0; i < 7; i++) {
        this.lines.push(this.el('path', {
          class: i === 3 ? 'hud-signal' : 'hud-dim',
          opacity: n2(0.35 + (1 - Math.abs(i - 3) / 3) * 0.65)
        }));
      }
      this.rd = this.txt(0, 52, '', '');
    },
    render: function (t) {
      for (var i = 0; i < 7; i++) {
        var pts = [], amp = 5 + this.v * 11, ph = i * 0.42;
        for (var x = 0; x <= 160; x += 4) {
          var k = x / 160;
          var y = 24 + (i - 3) * 3.2
            + Math.sin(k * 6.2 + t * 1.3 + ph) * amp * Math.sin(k * Math.PI)
            + Math.sin(k * 13 - t * 0.7 + ph) * 2.2;
          pts.push([x, y]);
        }
        A(this.lines[i], 'd', poly(pts));
      }
      T(this.rd, (this.label || 'WAVE STACK') + ' · AMP ' + (this.v * 100).toFixed(0));
    }
  });

  define('hud-timeline', {
    viewBox: '0 0 160 40', defaultCap: 8, semantics: 'img',
    build: function () {
      this.el('path', { d: 'M0 22H160', class: 'hud-stroke' });
      for (var i = 0; i <= 32; i++) {
        var maj = i % 8 === 0;
        this.el('path', { d: 'M' + n2(i * 5) + ' 22V' + (maj ? 15 : 19), class: maj ? 'hud-stroke' : 'hud-hair' });
      }
      this.pips = [];
      for (var j = 0; j < 7; j++) {
        var x = this.rand() * 156 + 2;
        this.pips.push({ x: x, node: this.el('circle', { cx: n2(x), cy: 22, r: 2, class: 'hud-fill-d' }) });
      }
      this.head = this.el('path', { class: 'hud-signal', 'stroke-width': 1.3 });
      this.flag = this.el('path', { class: 'hud-fill' });
      this.rd = this.txt(0, 38, '', '');
      this.rd2 = this.txt(160, 38, '', 'lit', 'end');
    },
    render: function (t) {
      var x = (t * 11) % 160;
      A(this.head, 'd', 'M' + n2(x) + ' 8V32');
      A(this.flag, 'd', 'M' + n2(x) + ' 8l4 2-4 2z');
      this.pips.forEach(function (p) {
        var near = Math.abs(p.x - x) < 4;
        A(p.node, 'opacity', near ? 1 : 0.4);
        A(p.node, 'r', near ? 3 : 2);
      });
      T(this.rd, this.label || 'EVENT WINDOW · 24H');
      T(this.rd2, 'T+' + pad(Math.floor(t / 60), 2) + ':' + pad(Math.floor(t) % 60, 2));
    }
  });

  /* ============================================================
     MATRIX FAMILY
     ============================================================ */

  define('hud-matrix', {
    viewBox: '0 0 120 62', defaultCap: 8,
    /* 390 dots × 2 attributes: the field animation is slow enough that
       30 Hz is visually identical and costs half as much */
    renderHz: 30,
    build: function () {
      this.quantum = 0.01;
      this.cols = 30; this.rows = 13; this.dots = [];
      for (var y = 0; y < this.rows; y++) for (var x = 0; x < this.cols; x++) {
        this.dots.push(this.el('circle', { cx: n2(2 + x * 4), cy: n2(2 + y * 4), r: 1, class: 'hud-fill' }));
      }
      this.rd = this.txt(0, 60, '', '');
    },
    render: function (t) {
      var v = this.v;
      for (var y = 0; y < this.rows; y++) for (var x = 0; x < this.cols; x++) {
        var i = y * this.cols + x;
        var f = 0.5 + 0.5 * Math.sin(x * 0.42 + y * 0.31 + t * 1.1 + Math.sin(y * 0.7 - t * 0.4) * 1.2);
        var a = clamp(f * (0.35 + v));
        A(this.dots[i], 'opacity', n2(0.06 + a * 0.94));
        A(this.dots[i], 'r', n2(0.5 + a * 1.1));
      }
      T(this.rd, (this.label || 'DENSITY FIELD') + ' · ' + this.cols + '×' + this.rows);
    }
  });

  define('hud-heatgrid', {
    viewBox: '0 0 120 62', defaultCap: 8, renderHz: 30,
    build: function () {
      this.quantum = 0.01;
      this.cols = 20; this.rows = 9; this.cells = []; this.phase = [];
      for (var y = 0; y < this.rows; y++) for (var x = 0; x < this.cols; x++) {
        this.cells.push(this.el('rect', { x: n2(x * 6), y: n2(y * 6), width: 4.6, height: 4.6, class: 'hud-fill' }));
        this.phase.push(this.rand() * 6.28);
      }
      this.rd = this.txt(0, 60, '', '');
    },
    render: function (t) {
      for (var i = 0; i < this.cells.length; i++) {
        var a = clamp(0.5 + 0.5 * Math.sin(t * 0.8 + this.phase[i]) * (0.4 + this.v));
        A(this.cells[i], 'opacity', n2(0.05 + a * 0.85));
        A(this.cells[i], 'fill', a > 0.86 ? 'var(--hud-warn)' : 'var(--hud-halo)');
      }
      T(this.rd, (this.label || 'SHARD OCCUPANCY') + ' · ' + Math.round(this.v * 100) + '%');
    }
  });

  define('hud-braille', {
    viewBox: '0 0 160 14', defaultCap: 8,
    build: function () {
      this.quantum = 1 / 64;
      this.dots = [];
      for (var i = 0; i < 64; i++) this.dots.push(this.el('circle', { cx: n2(1 + i * 2.5), cy: 5, r: 1, class: 'hud-fill' }));
      this.rd = this.txt(0, 13, '', '');
      this.rd2 = this.txt(160, 13, '', 'lit', 'end');
    },
    render: function () {
      var lit = this.v * 64;
      for (var i = 0; i < 64; i++) {
        var on = i < lit;
        A(this.dots[i], 'opacity', on ? (i > lit - 4 ? 1 : 0.6) : 0.14);
        A(this.dots[i], 'r', on && i > lit - 2 ? 1.6 : 1);
      }
      T(this.rd, this.label || 'BUFFER FILL');
      T(this.rd2, Math.round(this.v * 64) + '/64');
    }
  });

  define('hud-sequence', {
    viewBox: '0 0 160 26', defaultCap: 8, semantics: 'img',
    build: function () {
      this.blocks = [];
      for (var b = 0; b < 10; b++) {
        var g = this.el('g', { transform: 'translate(' + n2(b * 16) + ' 2)' }), px = [];
        for (var y = 0; y < 4; y++) for (var x = 0; x < 4; x++) {
          px.push(this.el('rect', { x: n2(x * 3), y: n2(y * 3), width: 2.2, height: 2.2, class: 'hud-fill' }, g));
        }
        this.blocks.push({ px: px, seed: rng((b + 1) * 7919) });
      }
      this.rd = this.txt(0, 25, '', '');
    },
    render: function (t) {
      var head = Math.floor(t * 2.2) % 10, flick = Math.floor(t * 6);
      for (var b = 0; b < 10; b++) {
        var active = b === head, done = b < head;
        for (var i = 0; i < 16; i++) {
          var on = ((i * 2654435761 + b * 40503 + (active ? flick : 0)) % 7) > 2;
          A(this.blocks[b].px[i], 'opacity', active ? (on ? 1 : 0.2) : done ? 0.55 : 0.18);
        }
      }
      T(this.rd, (this.label || 'PIPELINE STAGE') + ' ' + pad(head + 1, 2) + '/10');
    }
  });

  /* ============================================================
     TOPOLOGY FAMILY
     ============================================================ */

  define('hud-nodes', {
    viewBox: '0 0 100 100', defaultCap: 8, semantics: 'img',
    build: function () {
      var cx = 50, cy = 50, r = 34, n = 8, pts = [];
      for (var i = 0; i < n; i++) pts.push(P(cx, cy, r, -90 + i * (360 / n)));
      this.pts = pts;
      this.el('path', { d: poly(pts) + 'Z', class: 'hud-hair' });
      this.chords = [];
      for (var a = 0; a < n; a++) for (var b = a + 2; b < n; b++) {
        if ((a + b) % 3) continue;
        this.chords.push({ a: a, b: b, node: this.el('path', { d: poly([pts[a], pts[b]]), class: 'hud-dim', opacity: 0.3 }) });
      }
      this.dots = pts.map(function (p) { return this.el('circle', { cx: n2(p[0]), cy: n2(p[1]), r: 2.6, class: 'hud-fill' }); }, this);
      this.rings = pts.map(function (p) { return this.el('circle', { cx: n2(p[0]), cy: n2(p[1]), r: 5, class: 'hud-dim', opacity: 0 }); }, this);
      this.pulse = this.el('circle', { r: 2, class: 'hud-fill' });
      this.rd = this.txt(50, 97, '', '', 'middle');
    },
    render: function (t) {
      var n = 8, k = (t * 0.9) % n, i = Math.floor(k), f = k - i, j = (i + 1) % n;
      var a = this.pts[i], b = this.pts[j];
      A(this.pulse, 'cx', n2(lerp(a[0], b[0], f)));
      A(this.pulse, 'cy', n2(lerp(a[1], b[1], f)));
      for (var d = 0; d < n; d++) {
        var hot = d === i ? 1 - f : d === j ? f : 0;
        A(this.dots[d], 'opacity', n2(0.4 + hot * 0.6));
        A(this.rings[d], 'opacity', n2(hot * 0.7));
        A(this.rings[d], 'r', n2(4 + (1 - hot) * 3));
      }
      this.chords.forEach(function (c) { A(c.node, 'opacity', c.a === i || c.b === i ? 0.75 : 0.22); });
      T(this.rd, (this.label || 'MESH') + ' · 8 PEERS · HOP ' + pad(i + 1, 2));
    }
  });

  define('hud-cluster', {
    viewBox: '0 0 100 76', defaultCap: 8,
    build: function () {
      this.quantum = 0.01;
      var defs = this.el('defs', {});
      var f = this.el('filter', { id: 'hudGoo' + this.uid, x: '-40%', y: '-40%', width: '180%', height: '180%' }, defs);
      this.el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '3', result: 'b' }, f);
      this.el('feColorMatrix', {
        in: 'b', mode: 'matrix',
        values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7'
      }, f);
      var g = this.el('g', { filter: 'url(#hudGoo' + this.uid + ')' });
      this.blobs = [];
      for (var i = 0; i < 7; i++) {
        this.blobs.push({
          ang: i * 51 + this.rand() * 20, orb: 6 + this.rand() * 17,
          base: 4 + this.rand() * 4, ph: this.rand() * 6.28,
          node: this.el('circle', { r: 5, class: 'hud-fill' }, g)
        });
      }
      this.rd = this.txt(0, 74, '', '');
      this.rd2 = this.txt(100, 74, '', 'lit', 'end');
    },
    render: function (t) {
      var v = this.v;
      this.blobs.forEach(function (b) {
        var wob = Math.sin(t * 0.6 + b.ph) * 2.6;
        var orb = b.orb * (0.72 + v * 0.5) + wob;
        var p = P(50, 34, orb, b.ang + Math.sin(t * 0.22 + b.ph) * 14);
        A(b.node, 'cx', n2(p[0]));
        A(b.node, 'cy', n2(p[1]));
        A(b.node, 'r', n2(b.base * (0.62 + v * 0.6)));
      });
      T(this.rd, this.label || 'POOL CAPACITY');
      T(this.rd2, Math.round(v * 100) + '%');
    }
  });

  define('hud-hexes', {
    viewBox: '0 0 100 76', defaultCap: 8, semantics: 'img',
    build: function () {
      var self = this, coords = [[50, 30], [50, 8], [69, 19], [69, 41], [50, 52], [31, 41], [31, 19]];
      function hexD(cx, cy, r) {
        var p = [];
        for (var i = 0; i < 6; i++) p.push(P(cx, cy, r, -90 + i * 60));
        return poly(p) + 'Z';
      }
      this.cells = coords.map(function (c) {
        return {
          ph: self.rand() * 6.28,
          out: self.el('path', { d: hexD(c[0], c[1] + 8, 12), class: 'hud-hair' }),
          fill: self.el('path', { d: hexD(c[0], c[1] + 8, 8), class: 'hud-fill', opacity: 0.2 })
        };
      });
      this.rd = this.txt(0, 74, '', '');
      this.rd2 = this.txt(100, 74, '', 'lit', 'end');
    },
    render: function (t) {
      var live = 0;
      this.cells.forEach(function (c) {
        var a = 0.5 + 0.5 * Math.sin(t * 0.7 + c.ph);
        if (a > 0.5) live++;
        A(c.fill, 'opacity', n2(0.08 + a * 0.8));
        A(c.out, 'stroke', a > 0.88 ? 'var(--hud-halo)' : 'var(--hud-line)');
      });
      T(this.rd, this.label || 'CELL ARRAY');
      T(this.rd2, pad(live, 2) + '/07 ACTIVE');
    }
  });

  define('hud-tree', {
    viewBox: '0 0 100 76', defaultCap: 8, semantics: 'img',
    build: function () {
      this.el('path', { d: 'M50 70V44', class: 'hud-dim' });
      this.el('path', { d: 'M18 44H82', class: 'hud-dim' });
      this.tips = [18, 50, 82].map(function (x) {
        this.el('path', { d: 'M' + x + ' 44V22', class: 'hud-dim' });
        this.el('circle', { cx: x, cy: 18, r: 4, class: 'hud-hair' });
        return { x: x, dot: this.el('circle', { cx: x, cy: 18, r: 2, class: 'hud-fill' }) };
      }, this);
      this.el('circle', { cx: 50, cy: 70, r: 2.4, class: 'hud-fill' });
      this.pulse = this.el('circle', { r: 1.8, class: 'hud-fill' });
      this.rd = this.txt(50, 74, '', '', 'middle');
    },
    render: function (t) {
      var k = (t * 0.55) % 1, br = Math.floor(t * 0.55) % 3, x = this.tips[br].x;
      var cx, cy;
      if (k < 0.4) { cx = 50; cy = lerp(70, 44, k / 0.4); }
      else if (k < 0.7) { cx = lerp(50, x, (k - 0.4) / 0.3); cy = 44; }
      else { cx = x; cy = lerp(44, 18, (k - 0.7) / 0.3); }
      A(this.pulse, 'cx', n2(cx)); A(this.pulse, 'cy', n2(cy));
      this.tips.forEach(function (tp, i) { A(tp.dot, 'opacity', i === br && k > 0.95 ? 1 : 0.35); });
      T(this.rd, (this.label || 'FANOUT') + ' · BRANCH ' + (br + 1));
    }
  });

  define('hud-reticle', {
    viewBox: '0 0 100 100', defaultCap: 8, semantics: 'img',
    build: function () {
      this.el('path', { d: 'M50 0V100M0 50H100', class: 'hud-hair', opacity: 0.5 });
      this.g = this.el('g', {});
      var d = 'M-9 -5V-9H-5 M5 -9H9V-5 M9 5V9H5 M-5 9H-9V5';
      this.el('path', { d: d, class: 'hud-signal', 'stroke-width': 1.3 }, this.g);
      this.el('circle', { r: 12, class: 'hud-dim' }, this.g);
      this.el('path', { d: 'M-3 0H3M0 -3V3', class: 'hud-stroke' }, this.g);
      this.hx = this.el('path', { class: 'hud-dim', 'stroke-dasharray': '2 3' });
      this.vy = this.el('path', { class: 'hud-dim', 'stroke-dasharray': '2 3' });
      this.rd = this.txt(0, 96, '', 'lit');
      this.rd2 = this.txt(100, 96, 'TRACK LOCK', '', 'end');
    },
    render: function (t) {
      var x = 50 + Math.cos(t * 0.6) * 26 + Math.sin(t * 1.7) * 6;
      var y = 46 + Math.sin(t * 0.9) * 22;
      A(this.g, 'transform', 'translate(' + n2(x) + ' ' + n2(y) + ')');
      A(this.hx, 'd', 'M0 ' + n2(y) + 'H100');
      A(this.vy, 'd', 'M' + n2(x) + ' 0V100');
      T(this.rd, 'X' + pad(Math.round(x * 10), 4) + ' Y' + pad(Math.round(y * 10), 4));
    }
  });

  /* ============================================================
     GEO FAMILY  (canvas, not SVG)
     ============================================================ */

  /* <hud-globe> — tilted wireframe globe with geo-located spike markers.

     Canvas rather than SVG on purpose: one frame is ~1,400 graticule
     segments plus ~1,900 visible land dots, all of which move every frame.
     As SVG nodes that is thousands of attribute writes per tick; as canvas
     it is three path fills. The compare-first rule still applies, one
     level up: the whole frame is keyed (longitude, tilt, data version,
     size, palette) and skipped when the key has not changed, so a held
     globe costs one string compare per tick.

     Rotation runs on the shared clock (HUD.pause / HUD.rate apply), and
     ONE angular velocity eases toward its target — the `spin` rate, or 0
     when `stopped`. A drag owns the longitude directly while the pointer
     is down; a flick hands its velocity back to the same integrator, so
     release, inertia and resume are one motion, never two tweens. */

  /* land mask: 180 x 70 cells of 2 degrees, 83N..57S, row-major from the
     north-west corner, one bit per cell (LSB first) */
  var LAND = 'AAAAAACA/gf4fwAAAAAAAAAAAAAAAAAAAAAAwOPn//8/AAAHwAAAcAAAAAAAAAAAAMTy3////wAADwAAAABwAAAAAAAAAACG0H34//8PAAAAAIABAD4AAAAAAAAAAALgAMD//wAAAADAAOD/AQAAAAAAAAD/e74A+P8HAAAAAAOG//9/cAAAAHwAAH7M/4D/XwAAwAMA8P//////A+D//////////////z8A/gYJAAAAAAAA4P//////////////AYgAQAAAAAAAAIDA/////5sf8AN4APD9/v////////9/AP////8PiQEeAADg5////////////w/w7///f4AHgAEAAH7+/////////48PABDg//8P+AYAAABhx/////////8BBABAAPD//wN/AAAAGDz+////////B/AAAAAA/v///T8AAEAD/P///////38ABwAAAMD//5//AwAAdP//////////PxAAAAAA/P///w8AAAD5//////////8DAAAAAAD+//8/DgAA8P//////////LwAAAAAA8P///wcAAAD+/+/n/////38CAAAAAAD///8vAAAAwM8fvv//////IwAAAAAA8P//fwAAAMAP+YDj/////w8DAAAAAAD///8BAAAAfETrf/7///9/EAAAAAAA4P//HwAAAMADIP/n////HwIBAAAAAAD+//8AAAAAiA9i//////9nHAAAAAAAwP//DwAAAIB/APD/////P1IAAAAAAADw/z8AAAAA/D8C//////+HAAAAAAAAAP3/AwAAAOD/////////fwAAAAAAAADgPyAAAAAA/v9/P/////8HAAAAAAAAAPADAgAAAPj///eH////PwAAAAAAAABAHwAAAACA/////gb///8DAAAAAAAAAOABBwAAAPz//8//4P//TwAAAAAAAAAAPgYBAADA/////Q/44w8AAAAAAAAAAMA34AAAAPz//59/gA9+AAAAAAAAAAAA4AMAAADA////8wF44A8EAAAAAAAAAADwAQAAAPz//38HgAP4QQAAAAAAAAAAABgAAADA////DwAwgB4QAAAAAAAAAACAsQ0AAPj///8OAAPIAAAAAAAAAAAAALD/AAAA////fwBAgAAAAAAAAAAAAAAA8B8AAOD///8HAAQQEAEAAAAAAAAAAAD/DwAABP7/PwAAQIIDAAAAAAAAAAAA+P8BAACA//8BAAAoHAAAAAAAAAAAAMD/HwAAAPj/DwAAAONNAAAAAAAAAAAA/P8PAACA/38AAAAgXhAAAAAAAAAAAMD//wcAAPD/AwAAAIagPgAAAAAAAAAA/P//AQAA/z8AAABAgKA3AAAAAAAAAMD//x8AAOD/AwAAAHAA+CAAAAAAAAAA+P//AAAA/j8AAAAAAAEQBAAAAAAAAAD//w8AAOD/AwAAAAAAIQAAAAAAAAAA8P9/AAAA/n8AAAAAADgCAAAAAAAAAAD+/wcAAPD/QwAAAADwYwAAAAAAAAAAgP9/AAAA/x8HAAAAgP8GAAgAAAAAAAD4/wMAAOD/cAAAAAD4/wAAAAAAAAAAgP8/AAAA/g8DAAAA8P8fAAAAAAAAAAD4/wAAAOD/MAAAAID//wMAAAAAAAAAgP8DAAAA/AcAAAAA+P9/AAAAAAAAAAD4PwAAAMB/AAAAAID//wcAAAAAAAAAgP8BAAAA+AMAAAAA8P9/AAAAAAAAAAD8HwAAAIAfAAAAAAD//wcAAAAAAAAAwP8AAAAA+AAAAAAA8MA/AAAAAAAAAAD8AwAAAAAAAAAAAAAA+AEAAAAAAAAA4D8AAAAAAAAAAAAAAAAfAAAAAAAAAAB8AAAAAAAAAAAAAAAAAABgAAAAAAAA4AMAAAAAAAAAAAAAAAAIAAEAAAAAAAA8AAAAAAAAAAAAAAAAgAAYAAAAAAAA4AEAAAAAAAAAAAAAAAAAwAAAAAAAAAAeAAAAAAAAAAAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAQAAAAAAAAAAAAAAAAAAAAAAAAAA4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  var RAD = Math.PI / 180;
  var wrapLon = function (d) { return ((d + 180) % 360 + 360) % 360 - 180; };
  /* unit-sphere coordinates that make the per-frame projection 6 multiplies */
  function geo(lon, lat) {
    var l = lon * RAD, p = lat * RAD, cp = Math.cos(p);
    return [cp * Math.sin(l), cp * Math.cos(l), Math.sin(p)];
  }
  var geoCache = null;
  function geoData() {
    if (geoCache) return geoCache;
    var land = [], lines = [], lo, la, i, j, pts;
    try {
      var b = global.atob(LAND);
      for (j = 0; j < 70; j++) for (i = 0; i < 180; i++) {
        var n = j * 180 + i;
        if (b.charCodeAt(n >> 3) >> (n & 7) & 1) land.push(geo(i * 2 - 179.5, 82.5 - j * 2));
      }
    } catch (e) { land = []; }
    for (lo = -180; lo < 180; lo += 15) {            // meridians
      pts = [];
      for (la = -90; la <= 90; la += 6) pts.push(geo(lo, la));
      lines.push(pts);
    }
    for (la = -75; la <= 75; la += 15) {             // parallels
      pts = [];
      for (lo = -180; lo <= 180; lo += 6) pts.push(geo(lo, la));
      lines.push(pts);
    }
    return (geoCache = { land: land, lines: lines });
  }

  define('hud-globe', {
    dom: true, defaultCap: 8, semantics: 'none',
    attrs: ['lon', 'tilt', 'spin', 'stopped', 'drag', 'labels', 'cx', 'cy', 'r', 'density'],
    /* `stopped`, `spin`, `tilt`, `drag`, `labels` and `density` reflect like
       every other config attribute. `lon` and `points` are live state, so —
       same convention as `value` — they are property-only: reflecting a
       spinning longitude would be an attribute write per frame. The `lon`
       ATTRIBUTE is the centring command. */
    props: {
      stopped: { get: function () { return this._cfg.stopped != null; } },
      drag:    { get: function () { return this._cfg.drag !== 'off' && this._cfg.drag !== 'false'; },
                 set: function (v) { if (v === false || v === 'off' || v === 'false') this.setAttribute('drag', 'off'); else this.removeAttribute('drag'); } },
      spin:    { get: function () { return num(this._cfg.spin, 4); } },
      tilt:    { get: function () { return clamp(num(this._cfg.tilt, 18), -90, 90); } },
      labels:  { get: function () { return Math.max(0, Math.round(num(this._cfg.labels, 4))); } },
      density: { get: function () { return clamp(num(this._cfg.density, Math.min(global.devicePixelRatio || 1, 3)), 0.5, 4); } },
      lon:     { get: function () { return this.glon || 0; }, set: function (v) { this.rotateTo(v); } },
      points:  { get: function () {
                   return this._data().map(function (p) {
                     return { lon: p.lon, lat: p.lat, value: p.value, size: p.size, label: p.label, state: p.state };
                   });
                 },
                 set: function (v) { this.setPoints(v); } }
    },
    build: function () {
      var self = this;
      if (!this.cv) {
        /* created outside node(): the canvas, its listeners and an
           in-flight drag all survive a config rebuild */
        this.cv = doc.createElement('canvas');
        this.cv.setAttribute('aria-hidden', 'true');
        this.appendChild(this.cv);
        this.ctx = this.cv.getContext('2d');
        this.glon = 0; this.om = this.stopped ? 0 : this.spin;
        this._held = false; this._ver = 0; this._R = 1;
        if (!this._pts) this._pts = [];
        this.addEventListener('pointerdown', function (e) { self._down(e); });
        this.addEventListener('pointermove', function (e) { self._move(e); });
        this.addEventListener('pointerup', function (e) { self._release(e, false); });
        this.addEventListener('pointercancel', function (e) { self._release(e, true); });
        this.addEventListener('keydown', function (e) { self._key(e); });
        if (global.ResizeObserver) {
          this._ro = new global.ResizeObserver(function () { self._frame = null; self.kick(); });
          this._ro.observe(this);
        }
        /* a `points` array assigned before the definition upgraded */
        if (Object.prototype.hasOwnProperty.call(this, 'points')) {
          var early = this.points; delete this.points; this.points = early;
        }
      }
      var c = this._cfg;
      if (c.lon !== this._lonSeen) {                 // `lon` re-centres; nothing else does
        this._lonSeen = c.lon;
        if (c.lon != null) this.glon = wrapLon(num(c.lon, this.glon));
      }
      this.setAttribute('role', 'slider');
      this.setAttribute('aria-orientation', 'horizontal');
      this.setAttribute('aria-valuemin', '-180');
      this.setAttribute('aria-valuemax', '180');
      this.setAttribute('aria-label', this.label || 'globe');
      if (this.drag) { if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0'); }
      else if (this.getAttribute('tabindex') === '0') this.removeAttribute('tabindex');
      this._frame = null;
      this._say();
    },

    /* ---------- data ---------- */
    setPoints: function (list) {
      var out = [];
      if (list && typeof list.length === 'number') {
        for (var i = 0; i < list.length && out.length < 2000; i++) {
          var p = list[i] || {}, lon = num(p.lon, NaN), lat = num(p.lat, NaN);
          if (!isFinite(lon) || !isFinite(lat)) continue;      // a bad row is dropped, not drawn at 0,0
          lat = clamp(lat, -90, 90);
          out.push({
            lon: lon, lat: lat, g: geo(lon, lat),
            value: clamp(num(p.value, 0.5)),
            size: clamp(num(p.size, 0)),
            label: p.label == null ? '' : String(p.label),
            state: p.state === 'crit' || p.state === 'warn' || p.state === 'ok' ? p.state : null
          });
        }
      }
      this._pts = out; this._user = true; this._ver = (this._ver || 0) + 1;
      if (this._up) { this._say(); this.kick(); }
      return this;
    },
    _data: function () {
      if (this._user) return this._pts;
      if (this.demo == null) return (this._demoPts = null) || this._pts;
      if (!this._demoPts) {
        /* seeded, land-anchored synthetic contacts: the author asked for a
           demo feed, so it counts as signal — same rule as every element */
        var land = geoData().land, r = rng(this.uid * 7741), a = [];
        for (var i = 0; i < 14 && land.length; i++) {
          var g = land[Math.floor(r() * land.length)], v = 0.25 + r() * 0.75;
          a.push({ g: g, value: v, size: r(), label: 'N' + pad(i + 1, 2), state: null });
        }
        a.sort(function (x, y) { return y.value - x.value; });
        this._demoPts = a;
      }
      return this._demoPts;
    },

    /* ---------- motion ---------- */
    advance: function (dt) {
      if (!dt || this._held) return;
      var target = this.stopped ? 0 : this.spin;
      this.om += (target - this.om) * (1 - Math.exp(-dt * 3));
      if (Math.abs(this.om - target) < 0.02) this.om = target;
      if (this.om) this.glon = wrapLon(this.glon + this.om * dt);
    },
    stop: function () { this.stopped = true; return this; },
    start: function () { this.stopped = false; return this; },
    toggle: function () { this.stopped = !this.stopped; return this; },
    rotateTo: function (lon, tilt) {
      lon = num(lon, NaN);
      if (isFinite(lon)) this.glon = wrapLon(lon);
      if (tilt !== undefined && isFinite(num(tilt, NaN))) this.tilt = num(tilt, 0);
      if (this._up) { this._say(); this.kick(); }
      return this;
    },
    rotateBy: function (deg) { return this.rotateTo((this.glon || 0) + num(deg, 0)); },
    /** refresh() — redraw now, re-reading the theme tokens */
    refresh: function () { this._pal = null; this._frame = null; if (this._up) this.render(clock.t, 0); return this; },
    /* The shared loop draws this element when it is running and on screen.
       When it is not (HUD.pause, reduced motion, `paused`, hidden tab),
       interaction still has to paint — one coalesced frame per kick. */
    kick: function () {
      if (!this._up) return;
      if (clock.running && !this.paused && this._visible && !(doc && doc.hidden)) return;
      if (this._kq) return;
      this._kq = true;
      var self = this;
      raf(function () { self._kq = false; if (self.isConnected) self.render(clock.t, 0); });
    },

    /* ---------- pointer + keyboard ---------- */
    _degPerPx: function () {
      /* the surface follows the finger at the globe's centre; measured in
         SCREEN pixels, so it stays 1:1 inside a CSS-transformed stage */
      var box = this.getBoundingClientRect();
      var sc = this.offsetWidth ? box.width / this.offsetWidth : 1;
      return 1 / (RAD * Math.max(8, this._R * (sc || 1)));
    },
    _down: function (e) {
      if (!this.drag || this._held || (e.pointerType === 'mouse' && e.button !== 0)) return;
      this._held = true; this._pid = e.pointerId;
      this._x0 = this._lx = e.clientX; this._t0 = this._lt = e.timeStamp;
      this._l0 = this.glon; this._k = this._degPerPx();
      this._moved = 0; this._flick = 0; this.om = 0;
      try { this.setPointerCapture(e.pointerId); } catch (err) {}
      this.setAttribute('data-drag', '');
    },
    _move: function (e) {
      if (!this._held || e.pointerId !== this._pid) return;
      var dt = (e.timeStamp - this._lt) / 1000, dx = e.clientX - this._lx;
      this._moved = Math.max(this._moved, Math.abs(e.clientX - this._x0));
      this.glon = wrapLon(this._l0 - (e.clientX - this._x0) * this._k);
      if (dt > 0) this._flick = this._flick * 0.6 + (-dx * this._k / dt) * 0.4;
      this._lx = e.clientX; this._lt = e.timeStamp;
      this.kick();
    },
    _release: function (e, cancelled) {
      if (!this._held || e.pointerId !== this._pid) return;
      this._held = false;
      this.removeAttribute('data-drag');
      try { this.releasePointerCapture(e.pointerId); } catch (err) {}
      var tap = !cancelled && this._moved < 5 && e.timeStamp - this._t0 < 500;
      if (tap) this.toggle();
      /* a flick keeps its speed; a drag that came to rest before lifting does not */
      else if (!cancelled && e.timeStamp - this._lt < 80) this.om = clamp(this._flick, -540, 540);
      this._say(); this.kick();
      this._emit(tap ? 'tap' : 'drag');
    },
    _key: function (e) {
      if (!this.drag || e.altKey || e.ctrlKey || e.metaKey) return;
      var step = e.shiftKey ? 30 : 10, k = e.key;
      if (k === 'ArrowLeft') this.rotateBy(-step);
      else if (k === 'ArrowRight') this.rotateBy(step);
      else if (k === 'Home') this.rotateTo(num(this._cfg.lon, 0));
      else if (k === ' ' || k === 'Enter') this.toggle();
      else return;
      e.preventDefault();
      this._say();
      this._emit('key');
    },
    _emit: function (source) {
      this.dispatchEvent(new CustomEvent('rotate', {
        bubbles: true,
        detail: { lon: this.glon, tilt: this.tilt, stopped: this.stopped, source: source }
      }));
    },
    /* accessibility tree: written on interaction and data change, never per frame */
    _say: function () {
      var lon = Math.round(this.glon || 0), n = this._data().length;
      this.setAttribute('aria-valuenow', String(lon));
      this.setAttribute('aria-valuetext',
        'centre ' + Math.abs(lon) + '° ' + (lon < 0 ? 'west' : 'east') + ', ' +
        (n ? n + ' point' + (n === 1 ? '' : 's') : 'awaiting signal') + ', ' +
        (this.stopped ? 'holding' : clock.running && this.spin ? 'rotating' : 'still'));
    },

    /* ---------- draw ---------- */
    _palette: function () {
      var now = Date.now();
      if (this._pal && now - this._palAt < 1000) return this._pal;
      var cs = global.getComputedStyle(this), g = function (n, d) { return (cs.getPropertyValue(n) || '').trim() || d; };
      this._palAt = now;
      this._pal = {
        line: g('--hud-line', '#2B2440'), mute: g('--hud-mute', '#7A7095'), ink: g('--hud-ink', '#ECE8F7'),
        ok: g('--hud-halo', '#E8A93D'), warn: g('--hud-warn', '#E0763A'), crit: g('--hud-crit', '#E0606B'),
        mono: g('--hud-mono', 'monospace')
      };
      this._pal.key = [this._pal.line, this._pal.mute, this._pal.ink, this._pal.ok, this._pal.warn, this._pal.crit].join();
      return this._pal;
    },
    render: function () {
      var cv = this.cv, g = this.ctx;
      if (!cv || !g) return;
      var w = this.clientWidth, h = this.clientHeight;
      if (!w || !h) return;
      var den = this.density, W = Math.max(1, Math.round(w * den)), H = Math.max(1, Math.round(h * den));
      var c = this._cfg, pal = this._palette(), pts = this._data(), tilt = this.tilt, labels = this.labels;
      var fx = clamp(num(c.cx, 0.5)), fy = clamp(num(c.cy, 0.5)), fr = clamp(num(c.r, 0.33), 0.05, 1);   // 0.33: a full-height spike (1.45 R) still fits the box

      A(this, 'data-signal', pts.length ? 'live' : 'none');
      var frame = [this.glon.toFixed(2), tilt, this._ver, pts.length, W, H, fx, fy, fr, labels, this.warn, this.crit, pal.key].join('|');
      if (frame === this._frame) return;             // nothing moved: no paint
      this._frame = frame;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }

      var Rc = fr * Math.min(w, h);                  // radius in CSS px
      this._R = Rc;
      var u = den * clamp(Rc / 112, 0.6, 2.5);       // stroke / glyph scale
      var R = Rc * den, CX = fx * W, CY = fy * H;
      var cl = Math.cos(this.glon * RAD), sl = Math.sin(this.glon * RAD), cT = Math.cos(tilt * RAD), sT = Math.sin(tilt * RAD);
      var X = 0, Y = 0, Z = 0;
      var proj = function (q, lift) {
        var x = q[0] * cl - q[1] * sl, d = q[1] * cl + q[0] * sl, k = R * (1 + (lift || 0));
        X = CX + x * k; Y = CY - (cT * q[2] - sT * d) * k; Z = sT * q[2] + cT * d;
      };
      var data = geoData(), i, j;

      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, W, H);

      var front = new global.Path2D(), back = new global.Path2D();
      for (i = 0; i < data.lines.length; i++) {
        var ln = data.lines[i];
        proj(ln[0]);
        var ax = X, ay = Y, az = Z;
        for (j = 1; j < ln.length; j++) {
          proj(ln[j]);
          var path = az + Z > 0 ? front : back;
          path.moveTo(ax, ay); path.lineTo(X, Y);
          ax = X; ay = Y; az = Z;
        }
      }
      g.lineWidth = 0.6 * u; g.strokeStyle = pal.line; g.stroke(back);
      g.globalAlpha = 0.55; g.strokeStyle = pal.mute; g.stroke(front);
      g.globalAlpha = 1; g.lineWidth = 0.8 * u;
      g.beginPath(); g.arc(CX, CY, R, 0, 6.2832); g.stroke();

      var d2 = 1.2 * u, d1 = d2 / 2;
      g.fillStyle = pal.ink; g.globalAlpha = 0.5; g.beginPath();
      for (i = 0; i < data.land.length; i++) { proj(data.land[i]); if (Z > 0) g.rect(X - d1, Y - d1, d2, d2); }
      g.fill(); g.globalAlpha = 1;

      if (!pts.length) return;
      /* painter's order: far side first, so near spikes overdraw far ones */
      var order = [];
      for (i = 0; i < pts.length; i++) { proj(pts[i].g); order.push([Z, i]); }
      order.sort(function (a, b) { return a[0] - b[0]; });
      g.font = '500 ' + n2(8.4 * u) + 'px ' + pal.mono;
      g.lineWidth = 1.2 * u;
      for (j = 0; j < order.length; j++) {
        var idx = order[j][1], p = pts[idx];
        var st = p.state || this.state(p.value), col = pal[st] || pal.ok;
        proj(p.g);
        var bx = X, by = Y, near = Z > 0;
        proj(p.g, 0.05 + 0.4 * p.value);
        g.globalAlpha = near ? 1 : 0.22; g.strokeStyle = col; g.fillStyle = col;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(X, Y); g.stroke();
        g.beginPath(); g.arc(X, Y, (1.6 + 3.2 * p.size) * u, 0, 6.2832); g.fill();
        g.beginPath(); g.arc(bx, by, 1.2 * u, 0, 6.2832); g.fill();
        if (near && idx < labels && p.label) { g.fillStyle = pal.ink; g.fillText(p.label, X + 5.6 * u, Y + 2.4 * u); }
      }
      g.globalAlpha = 1;
    }
  });

  /* ============================================================
     ANNOTATION FAMILY  (DOM, not SVG)
     ============================================================ */

  define('hud-panel', {
    dom: true, semantics: 'none', attrs: ['tag'],
    build: function () {
      /* inserted before slotted content, and registered in _own so a label
         change rebuilds the bar without disturbing the children */
      var bar = this.node('div', { class: 'hud-panel-bar' }, null, this.firstChild);
      this.node('span', {}, bar).textContent = this.label || 'MODULE';
      this.node('span', { class: 'rule' }, bar);
      this.node('span', { class: 'id' }, bar).textContent =
        this.getAttribute('tag') || ('ID ' + hex4(this.uid * 1471));
    },
    render: function () {}
  });

  define('hud-readout', {
    dom: true, defaultCap: 16,
    build: function () {
      this.dp = this.max > 100 ? 0 : 2;
      this.quantum = this.q(this.dp);
      this.k = this.node('span', { class: 'k' });
      this.vNode = this.node('span', { class: 'v' });
      this.u = this.node('span', { class: 'u' });
      this.d = this.node('span', { class: 'd' });
      T(this.k, this.label || 'METRIC');
      T(this.u, this.unit);
    },
    render: function () {
      var s = this.series, prev = s[s.length - 2];
      var delta = (this._value - (prev === undefined ? this._value : prev)) * this.max;
      T(this.vNode, (this.v * this.max).toFixed(this.dp));
      T(this.d, (delta >= 0 ? '+' : '') + delta.toFixed(2));
      A(this.d, 'data-dir', delta >= 0 ? '+' : '-');
      this.syncState();
    }
  });

  define('hud-status', {
    dom: true, defaultCap: 8, semantics: 'none',
    attrs: ['state', 'auto', 'meta'], hot: ['state', 'auto', 'meta'],
    build: function () {
      this.quantum = 0.01;
      this.classList.add('blink');
      this.led = this.node('span', { class: 'led' });
      this.lab = this.node('span', {});
      this.met = this.node('span', { class: 'meta' });
      T(this.lab, this.label || 'ONLINE');
      if (!this.hasAttribute('state')) this.setAttribute('state', 'ok');
    },
    render: function () {
      if (this.hasAttribute('auto')) {
        var s = this.state();
        if (s !== this._as) { this._as = s; this.setAttribute('state', s); }
      }
      T(this.met, this.getAttribute('meta') || (Math.round(this.v * 100) + '%'));
    }
  });

  define('hud-ticker', {
    dom: true, defaultCap: 8, semantics: 'none',
    attrs: ['fields', 'static'], hot: ['static'],
    build: function () {
      this.row = this.node('div', { class: 'row' });
      this.fields = (this.getAttribute('fields') || 'LAT,LOSS,JITTER,QUEUE,RTT,DRIFT').split(',');
      /* built with createElement/textContent, never innerHTML: `fields` is
         config, but config gets templated from external data in real
         dashboards, and a string sink here would be a stored-XSS vector */
      var row = this.row;
      this.fields.concat(this.fields).forEach(function (f) {
        f = f.trim();
        var s = doc.createElement('s'); s.textContent = f; row.appendChild(s);
        var b = doc.createElement('b'); b.setAttribute('data-f', f);
        b.textContent = '0.00'; row.appendChild(b);
      });
      this.cells = this.row.querySelectorAll('b');
      this.offset = 0;
    },
    render: function (t, dt) {
      this.offset -= (this.hasAttribute('static') ? 0 : 18 * dt);
      var w = this.row.scrollWidth / 2;
      if (w && this.offset < -w) this.offset += w;
      this.row.style.transform = 'translateX(' + this.offset.toFixed(2) + 'px)';
      if (t - (this._last || 0) < 0.25) return;
      this._last = t;
      var self = this;
      this.cells.forEach(function (b, i) {
        T(b, ((self.series[(i * 7) % self.series.length] || 0) * 100).toFixed(1));
      });
    }
  });

  define('hud-log', {
    dom: true, defaultCap: 8, semantics: 'none', attrs: ['rows'],
    build: function () {
      this.setAttribute('role', 'log');
      this.setAttribute('aria-live', 'polite');
      this.rows = Math.max(1, +this.getAttribute('rows') || 6);
      while (this.childElementCount > this.rows) this.removeChild(this.firstChild);
      while (this.childElementCount < this.rows) this.write();
      this._next = 0;
    },
    write: function (msg, lv) {
      var d = new Date();
      var line = doc.createElement('div');
      line.className = 'ln';
      if (lv) line.setAttribute('data-lv', lv);
      var ts = doc.createElement('span'); ts.className = 'ts';
      ts.textContent = pad(d.getHours(), 2) + ':' + pad(d.getMinutes(), 2) + ':' + pad(d.getSeconds(), 2);
      var tx = doc.createElement('span');
      tx.textContent = msg || (WORDS[Math.floor(Math.random() * WORDS.length)] + ' ' + hex4(Math.random() * 65535) + ' OK');
      line.append(ts, tx);
      this.appendChild(line);
      while (this.childElementCount > this.rows) this.removeChild(this.firstChild);
      return this;
    },
    render: function (t) {
      if (t < this._next) return;
      this._next = t + 0.7 + Math.random() * 1.4;
      var r = Math.random();
      this.write(null, r > 0.94 ? 'crit' : r > 0.84 ? 'warn' : null);
    }
  });

  /* ---------- public API ---------- */
  var HUD = {
    clock: clock,
    play: function () { clock.running = true; return this; },
    pause: function () { clock.running = false; return this; },
    rate: function (r) { clock.rate = r; return this; },
    /** fps(n) — render cap. 60 default; 0 = every frame the display offers */
    fps: function (n) {
      clock.fps = n;
      clock.interval = n > 0 ? 1000 / n : 0;
      return this;
    },
    /** sampleRate(n) — how often bound sources and demo generators are polled */
    sampleRate: function (n) { clock.sampleHz = Math.max(1, n); return this; },
    /** bind(el, fn) — fn(t, dt) returns 0..1, called at clock.sampleHz */
    bind: function (el, fn) { el.gen = fn; return el; },
    /** feed(el, v) — one-shot push, e.g. from a websocket handler */
    feed: function (el, v) { el.push(v); return el; },
    /** smooth(el, seconds) — animation time constant; 0 snaps */
    smooth: function (el, s) { el.smooth = s; return el; },
    stats: function () {
      return {
        fps: clock.measured,
        target: clock.fps,
        sampleHz: clock.sampleHz,
        elements: clock.subs.size,
        frame: clock.frame,
        rate: clock.rate,
        running: clock.running
      };
    },
    version: '2.3.0'
  };
  global.HUD = HUD;
})(window);
