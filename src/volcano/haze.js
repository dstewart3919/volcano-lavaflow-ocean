/* =====================================================================
   Volcano · haze that matches the sky (src/volcano/haze.js): class SkyHaze (SkyHazeSys).
   The engine tints distance with one colour worked out from the hour. Near sunset that formula parts from the clouds and sky actually on screen, and the far sea
   fades to blue or black against a pink sky. Here a strip of the finished sky picture just above the horizon is read back (one row of pixels, a few times a second, no
   stall) and, eased, used as the haze colour. Setting hazeSky (group Lava flow); off = the engine's own colour.
   ===================================================================== */
class SkyHaze extends PESystem {
  static key = 'skyHaze';
  static needs = [];
  constructor() {
    super('volcano.haze', { label: 'Haze colour from the sky picture', file: 'volcano/haze.js', groups: ['Lava flow'] });
    Object.assign(this, { c: null, want: null, rd: null, n: 0 });
  }
  init(R) {
    this.R = R;
    const S = this;
    Object.assign(GameEngine, { passSkyHaze(X) {
        S.run(X);
      } });
    Predator.pass({ fn: 'passSkyHaze', sys: 'volcano.haze', label: 'haze colour from the sky', reads: 'P U cam zoom', makes: 'U', at: 78 });
  }
  run(X) {
    if (X.P.hazeSky === false || !X.U || !X.buf || !X.buf.sky) {
      this.c = this.want = null;
      return;
    }
    this.poll();
    if (!this.rd && (this.n++ % 12 === 0 || !this.want))
      this.read(X);
    if (this.want) {
      this.c = this.c ? this.c.map((v, i) => v + (this.want[i] - v) * .06) : this.want.slice();
      X.U.uFogC = this.c;
    }
  }
  read(X) {
    const f = X.cam.f, u = X.cam.u, l = Math.hypot(f[0], f[2]);
    if (l < .05)
      return;
    const y = .5 + .5 * ((u[0] * f[0] + u[2] * f[2]) / l) / l * X.zoom, s = X.buf.sky, row = Math.round((y + .02) * s.h);
    if (row < 1 || row > s.h - 2)
      return; /* the horizon is off the screen: the last colour stays */
    const b = gl.createBuffer(), w = Math.min(s.w, 256);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, w * 16, gl.STREAM_READ);
    gl.readPixels((s.w - w) >> 1, row, w, 1, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.rd = { b, w, s: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) };
  }
  poll() {
    const r = this.rd;
    if (!r)
      return;
    const st = gl.clientWaitSync(r.s, 0, 0);
    if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED)
      return;
    const d = new Float32Array(r.w * 4), a = [0, 0, 0];
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, r.b);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(r.b);
    gl.deleteSync(r.s);
    this.rd = null;
    for (let i = 0; i < r.w; i++)
      for (let k = 0; k < 3; k++)
        a[k] += Math.min(d[i * 4 + k], 3) / r.w; /* the sun's own disc does not count */
    if (a.every(isFinite))
      this.want = a;
  }
}
Predator.auto(SkyHaze, 'SkyHazeSys');
