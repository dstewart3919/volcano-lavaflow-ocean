/* =====================================================================
   Volcano · the controller (src/volcano/system.js): class VolcanoSystem (Volcano), an engine system like any other (Predator.auto).
   Runs the lava (lava_sim.js) at a fixed step, draws it (lava_draw.js) with the solid world, the steam and spatter (steam.js) after the water, and ties them
   to the rest of the engine:
     ground    every few seconds the new rock is read back on the terrain grid and becomes real ground: the sea's shore and foam follow it, plants under it burn away,
               collision and the walking map see it (GameEngine.terrainChanged)
     light     up to eight point lights follow the hottest parts of the flow (light manager), so rock, land and steam round it are lit
     air       the air over the hot parts glows and wavers (lava_air.js), drawn before the steam
     wind      steam drifts with the engine's one global wind
   Settings: group Lava flow. Commands: lava reset | lava (report). Needs: terrain, water, lights, tiers.
   ===================================================================== */
const VOLC_SET = {
  lavaPower: [1, 0, 3, .01, 'Eruption strength (0 = the vent stops; past 2 the crater runs over its rim)'],
  lavaSpeed: [2, .25, 4, .05, 'Lava time (\u00d7)'],
  lavaRun: [1, .2, 3, .05, 'Runniness (\u00d7)'],
  lavaCool: [1, .1, 4, .05, 'Cooling (\u00d7)'],
  lavaGlow: [1, .2, 3, .05, 'Glow (\u00d7)'],
  lavaAir: [1, 0, 4, .05, 'Volumetric glow: the air over the lava (\u00d7, 0 = off)'],
  lavaAirH: [14, 4, 40, 1, 'Volumetric glow: how high it reaches (m)'],
  lavaShimmer: [1, 0, 3, .05, 'Heat shimmer over the lava (\u00d7)'],
  lavaLights: { v: true, label: 'The flow lights the land round it' },
  lavaSteam: [1, 0, 2, .05, 'Steam and gas (\u00d7)'],
  lavaSpatter: { v: true, label: 'Fountain in the vent, bursts at the shore' },
  lavaLand: { v: true, label: 'Cooled lava becomes real ground (shoreline, collision)' },
  hazeSky: { v: true, label: 'Haze takes its colour from the sky on screen (off = by the hour)' }
};
GameEngine.schema = { 'Lava flow': VOLC_SET, ...GameEngine.schema };
class VolcanoSystem extends PESystem {
  static key = 'volcano';
  static needs = ['terrain', 'water', 'lights', 'tiers'];
  constructor() {
    super('volcano', { label: 'Lava flow into the ocean', file: 'volcano/system.js', groups: ['Lava flow'] });
    Object.assign(this, { sim: null, face: null, steam: null, built: 0, failed: '', lamps: [], probeT: 0, landT: 0, wetN: 0, land: 0, newLand: 0, landMs: 0, k: 0 });
  }
  init(R) {
    this.R = R;
    const S = this;
    R.core.step('volcano', 'lava: flow, cool, freeze; steam and spatter; the ground it makes', (dt, t, P) => S.update(dt, P), 35); /* before the water's step (40): new ground and the water over it change in the same frame */
    Object.assign(GameEngine, { passLavaMirror(X) {
        S.mirror(X);
      }, passLava(X) {
        S.draw(X);
      }, passLavaAir(X) {
        S.drawAir(X);
      }, passLavaSteam(X) {
        S.drawSteam(X);
      } });
    Predator.pass({ fn: 'passLavaMirror', sys: 'volcano', label: 'lava: joins the sea\'s mirror picture', reads: 'world', makes: 'world', at: 79 });
    Predator.pass({ fn: 'passLava', sys: 'volcano', label: 'lava and the rock it makes', reads: 'P g geoOn VP U', makes: '', at: 100.8 });
    Predator.pass({ fn: 'passLavaAir', sys: 'volcano', label: 'volumetric glow over the lava', reads: 'P w h fin geoOn U cam eye aspect zoom', makes: '', at: 112.4 }); /* before the steam: the steam stands in front of it */
    Predator.pass({ fn: 'passLavaSteam', sys: 'volcano', label: 'steam, gas, spatter', reads: 'P g fin geoOn VP U cam eye', makes: '', at: 112.5 });
    R.commands.on('lava', a => {
      if (a === 'reset')
        this.restart();
      return this.report();
    }, 'lava: what the flow is doing; lava reset starts the eruption over');
  }
  P() {
    return state.game_engine.fx;
  }
  live() {
    return !!(this.sim && this.G && this.G._volcReady);
  }
  /* a new island is up: ground under the flow, everything cold */
  start(G) {
    this.G = G;
    if (!this.sim) {
      const t = GE_TIERS.indexOf(this.R.tiers.now);
      this.sim = new LavaSim(t <= 1 ? 256 : 384, VOLC.size, VOLC.x0, VOLC.z0);
      this.face = new LavaDraw();
      this.air = new LavaAir(t <= 0 ? 14 : t <= 1 ? 18 : t <= 2 ? 24 : 32);
      this.rows = t <= 1 ? 160 : t <= 2 ? 256 : 384;
      this.steam = new VolcSteam(t <= 0 ? 130 : t <= 1 ? 180 : t <= 2 ? 240 : 340);
    }
    this.base = Float32Array.from(this.R.terrain.heights);
    this.baseID = this.G.ID.slice();
    this.top = new Float32Array(this.sim.L.w * this.sim.L.w);
    this.burnt = new Uint8Array(this.top.length);
    this.reset0();
  }
  reset0() {
    const S = this.sim, T = this.R.terrain;
    S.reset((x, z) => T.heightAt(x, z), (x, z) => this.first(x, z));
    this.steam.clear();
    this.lamps = [];
    this.newLand = this.land = this.wetN = 0;
    this.k = 0;
    this.probeT = this.landT = 0;
    let rim = 0; /* the crater's rim: the lake must be able to rise past it */
    for (let k = 0; k < 24; k++)
      rim = Math.max(rim, T.heightAt(VOLC.cx + VOLC.rim * Math.cos(k * .2618), VOLC.cz + VOLC.rim * Math.sin(k * .2618)));
    this.rimY = rim;
    this.lakeY = T.heightAt(VOLC.cx, VOLC.cz) + 6.4;
  }
  /* the eruption is already under way when the page opens: the channel is running for its first two thirds */
  first(x, z) {
    if (Math.abs(x - VOLC.cx) > 40 || z < VOLC.cz + 20)
      return null;
    const pt = VOLC.path.pt, M = pt.length - 1, k0 = (z - VOLC.cz - 8) / (VOLC.coast - 3) * M | 0;
    let b = 1e9, bk = 0;
    for (let k = Math.max(0, k0 - 14); k <= Math.min(M, k0 + 14); k++) {
      const d = Math.hypot(x - pt[k][0], z - pt[k][1]);
      if (d < b) {
        b = d;
        bk = k;
      }
    }
    const t = bk / M, w = 5.5;
    return t > .72 || b > w ? null : [1.35 * (1 - b * b / w / w) + .1, .97 - t * .1, .86 - t * .12 - .25 * b / w];
  }
  /* put the land back as it was and erupt again */
  restart() {
    const G = this.G;
    if (!this.live())
      return;
    const HW = this.R.terrain.heights;
    HW.set(this.base);
    G.ID.set(this.baseID);
    this.burnt.fill(0);
    this.top.fill(0);
    G.terrainChanged(VOLC.x0, VOLC.z0, VOLC.x0 + VOLC.size, VOLC.z0 + VOLC.size, { hw: true });
    this.reset0();
  }
  update(dt, P) {
    const G = this.R.engine;
    if (this.failed || !EXT_CBF && !gl.getExtension('EXT_color_buffer_half_float'))
      return;
    if (!G._volcReady || G.genJob) {
      this.R.lights.put('volcano', null);
      return;
    }
    if (this.built !== G._volcReady) {
      try {
        this.start(G);
        this.built = G._volcReady;
      }
      catch (e) {
        this.failed = String(e && e.message || e).slice(0, 700);
        PELog.add('lava', this.failed);
        return;
      }
    }
    const S = this.sim, h = 1 / 60;
    S.poll();
    /* fixed steps; a slow frame runs at most 8, so a slow device sees slower lava, not a stall */
    S.acc += Math.min(dt, .1) * (P.lavaSpeed ?? 2);
    const n = Math.min(8, Math.floor(S.acc / h));
    S.acc = Math.min(S.acc - n * h, h);
    const p1 = P.lavaPower ?? 1, pw = p1 + Math.max(0, p1 - 1) ** 2 * 1.1; /* past 1 it climbs faster: near the top the crater runs over on every side */
    if (n > 0) {
      S.step(n, h, { vent: [VOLC.cx, VOLC.cz, 7], lakeR: VOLC.rim * .8, fill: this.lakeY, rim: this.rimY, rate: .62 * pw, run: P.lavaRun ?? 1, cool: P.lavaCool ?? 1 });
      S.display();
      this.k++;
    }
    if (dt > 0 && (this.probeT -= dt) < 0) {
      this.probeT = .2;
      S.read('probe', (a, b) => this.probe(a, b));
    }
    if (dt > 0 && P.lavaLand !== false && (this.landT -= dt) < 0) {
      this.landT = 3;
      S.read('land', a => this.ground(a));
    }
    this.light(dt, P);
    const w = (P.wind ?? 40) * Math.PI / 180, ws = Math.min(9, (P.windSpeed ?? 6) * .55);
    this.steam.step(Math.min(dt, .05), { wind: [Math.cos(w) * ws, Math.sin(w) * ws], vent: [VOLC.cx, this.lakeY, VOLC.cz], power: P.lavaSpatter === false ? 0 : P.lavaPower ?? 1, steam: P.lavaSteam ?? 1, ground: (x, z) => this.R.terrain.heightAt(x, z) });
  }
  /* 32 x 32 sums: where it steams, where it glows */
  probe(a, b) {
    const S = this.sim, m = 32, q = S.n / m, list = [], hot = [];
    let wet = 0;
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const c = (j * m + i) * 4, x = u => S.x0 + (i * q + u) * S.dx, z = v => S.z0 + (j * q + v) * S.dx;
        if (a[c] > .15) {
          list.push({ x: x(a[c + 1]), z: z(a[c + 2]), y: a[c + 3], w: Math.min(a[c], 14) });
          wet += a[c];
        }
        if (b[c] > .4)
          hot.push({ x: x(b[c + 1]), z: z(b[c + 2]), y: b[c + 3], w: b[c] });
      }
    this.wetN = wet;
    this.steam.sources(list);
    this.hot = hot;
  }
  /* eight lights share out the hot cells between them and slide to the middle of their share: they follow the flow without popping */
  light(dt, P) {
    const H = this.hot, L = this.lamps, N = 8;
    if (P.lavaLights === false || !H || !H.length) {
      this.R.lights.put('volcano', null);
      return;
    }
    while (L.length < Math.min(N, H.length)) {
      let best = null, bd = -1;
      for (const h of H) {
        const d = L.reduce((m, l) => Math.min(m, Math.hypot(l.x - h.x, l.z - h.z)), 1e3) * Math.sqrt(h.w);
        if (d > bd) {
          bd = d;
          best = h;
        }
      }
      L.push({ x: best.x, y: best.y, z: best.z, w: 0 });
    }
    const A = L.map(() => [0, 0, 0, 0]);
    for (const h of H) {
      let b = 0, bd = 1e9;
      L.forEach((l, i) => {
        const d = Math.hypot(l.x - h.x, l.z - h.z);
        if (d < bd) {
          bd = d;
          b = i;
        }
      });
      const a = A[b];
      a[0] += h.x * h.w;
      a[1] += h.y * h.w;
      a[2] += h.z * h.w;
      a[3] += h.w;
    }
    const k = Math.min(1, dt * 1.6), t = this.sim.time;
    L.forEach((l, i) => {
      const a = A[i];
      if (a[3] > 0) {
        l.x += (a[0] / a[3] - l.x) * k;
        l.y += (a[1] / a[3] - l.y) * k;
        l.z += (a[2] / a[3] - l.z) * k;
      }
      l.w += (Math.min(a[3], 160) - l.w) * k;
    });
    const g = P.lavaGlow ?? 1;
    this.R.lights.put('volcano', L.filter(l => l.w > .5).map((l, i) => {
      const c = 26 * Math.sqrt(l.w) * g * (1 + .07 * Math.sin(t * 5.1 + i * 2.3) + .05 * Math.sin(t * 11.7 + i));
      return { type: 'point', mode: 'forward', p: [l.x, l.y + 5.5, l.z], c: [c, c * .27, c * .045], r: 52, sprite: 0 };
    }));
  }
  /* the new rock becomes the engine's ground: only the box that changed, a little under the lava's own surface */
  ground(a) {
    if (!this.live())
      return;
    const G = this.G, N = GE_N, HW = this.R.terrain.heights, S = VOLC.span, cell = S / N, oi = Math.round((VOLC.x0 / S + .5) * N), oj = Math.round((VOLC.z0 / S + .5) * N), V = GE_MATS.indexOf('Volcanic');
    const M = this.sim.L.w;
    if (Math.abs(this.P().span - S) > .5)
      return; /* another world size: the grids do not line up; the lava still runs, the ground stays */
    let x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1, area = 0, vol = 0;
    const t0 = performance.now(), done = [], burn = new Map();
    for (let j = 1; j < M - 1; j++)
      for (let i = 1; i < M - 1; i++) {
        const q = j * M + i, so = a[q * 4], c = (oj + j) * N + oi + i, b = this.base[c];
        vol += so;
        if (b < 0 && b + so + a[q * 4 + 1] > .1)
          area++;
        if (!this.burnt[q] && so + a[q * 4 + 1] > .22) {
          this.burnt[q] = 1; /* trees and grass under the flow burn */
          if (b > 0) {
            for (let e = 0; e < 4; e++)
              G.PL[c * 4 + e] = 0;
            G.PL2[c * 4] = 0;
            G.PL2[c * 4 + 1] = 0;
            const k = (j >> 2) * M + (i >> 2);
            if (!burn.has(k))
              burn.set(k, { x: 0, z: 0, n: 0 });
            const B = burn.get(k);
            B.x += (oi + i + .5) * cell - S / 2;
            B.z += (oj + j + .5) * cell - S / 2;
            B.n++;
            x0 = Math.min(x0, i);
            x1 = Math.max(x1, i);
            z0 = Math.min(z0, j);
            z1 = Math.max(z1, j);
          }
        }
        if (so - this.top[q] < .12 && so - this.top[q] > -.25 || so < .15 && this.top[q] < .15)
          continue;
        done.push(q, c);
        x0 = Math.min(x0, i);
        x1 = Math.max(x1, i);
        z0 = Math.min(z0, j);
        z1 = Math.max(z1, j);
      }
    this.newLand = area * cell * cell;
    this.land = vol * cell * cell;
    if (x1 < 0)
      return;
    for (let k = 0; k < done.length; k += 2) {
      const q = done[k], c = done[k + 1];
      this.top[q] = a[q * 4];
      HW[c] = this.base[c] + a[q * 4] - Math.min(.3, a[q * 4] * .5);
      G.ID[c] = V;
      if (G.BIO)
        G.BIO[c] = 0;
      for (let e = 0; e < 4; e++)
        G.PL[c * 4 + e] = 0;
      G.PL2[c * 4] = 0;
      G.PL2[c * 4 + 1] = 0;
    }
    const X = i => (oi + i + .5) * cell - S / 2, Z = j => (oj + j + .5) * cell - S / 2;
    G.terrainChanged(X(x0), Z(z0), X(x1), Z(z1), { hw: true, clear: [...burn.values()].map(b => ({ x: b.x / b.n, z: b.z / b.n, r: 1.6 + 1.25 * Math.sqrt(b.n) })) });
    this.landMs = performance.now() - t0;
  }
  /* ---------- drawing ---------- */
  opt(P) {
    return { rows: this.rows, glow: P.lavaGlow ?? 1 };
  }
  on(X) {
    return this.live() && X.geoOn && this.k > 0 && !this.failed;
  }
  /* the sea's planar reflection draws the world a second time through X.world: the lava goes along */
  mirror(X) {
    if (!this.on(X) || !X.world)
      return;
    const w = X.world, S = this;
    X.world = function (U, mir) {
      const r = w.apply(this, arguments);
      if (mir)
        S.face.draw(S.sim, U, { rows: 160, glow: X.P.lavaGlow ?? 1 });
      return r;
    };
  }
  draw(X) {
    if (!this.on(X) || !X.g)
      return;
    target(X.g);
    this.face.draw(this.sim, { ...X.U, uVP: X.VP }, this.opt(X.P));
    if (this.G.pm)
      this.G.pm('lava');
  }
  drawAir(X) {
    if (!this.on(X) || !X.fin || (X.P.lavaAir ?? 1) <= 0)
      return;
    this.air.draw(X, X.U, this.sim, this.hot, this.face.T[1], X.P);
    if (this.G.pm)
      this.G.pm('lava air');
  }
  drawSteam(X) {
    if (!this.on(X) || !X.fin || (X.P.lavaSteam ?? 1) <= 0 && X.P.lavaSpatter === false)
      return;
    this.steam.draw(X, { ...X.U, uVP: X.VP, uAirW: { tex: this.air.W[0].tex }, uGrid: [this.sim.x0, this.sim.z0, this.sim.size, (X.P.lavaAir ?? 1) > 0 ? 1 : 0] }, this.face.T[1], X.P.lavaGlow ?? 1);
    if (this.G.pm)
      this.G.pm('steam');
  }
  report() {
    return { time: +(this.sim ? this.sim.time : 0).toFixed(1), rock_m3: Math.round(this.land), newLand_m2: Math.round(this.newLand), steaming: +this.wetN.toFixed(1), puffs: this.steam ? this.steam.A.length : 0, clots: this.steam ? this.steam.E.length : 0, lights: this.lamps.length, groundMs: +this.landMs.toFixed(1), failed: this.failed || undefined };
  }
  line() {
    const r = this.report();
    return `lava: ${r.time} s · ${r.rock_m3} m3 of rock · ${r.newLand_m2} m2 of new land · steam ${r.steaming}` + (r.failed ? ' · FAILED ' + r.failed : '');
  }
}
Predator.auto(VolcanoSystem, 'Volcano');
