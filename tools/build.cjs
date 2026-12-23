#!/usr/bin/env node
/* Build the site: node tools/build.cjs
     dist/core.js     the page's WebGL2 helpers and post chain (strict)          src/host/page-core.js
     dist/engine.js   the library pieces the engine uses + the engine            src/lib/engine-lib.js, src/engine/manifest.json (all but main.js)
     dist/boot.js     makes and wires every system, then the page shell          src/engine/main.js, src/host/shell.js
     dist/<app>.js    an app's own systems, loaded between engine.js and boot.js  apps below
   Pages: engine.html is the bare engine (the template to start a new demo from); index.html is the lava demo. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const R = path.resolve(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const APPS = {
  bare: { page: 'engine.html', title: 'Predator Engine: bare template', about: 'The Predator Engine on its own: a real-time 3D island with sea, plants, sky and clouds, and a settings panel. The template that new demos start from.', files: ['src/host/app.js'] },
  volcano: { page: 'index.html', title: 'Volcano: lava into the ocean', about: 'A real-time 3D lava simulation. Molten lava runs from a volcano crater down a channel to the sea, cools, steams and freezes into new black land. Buttons change the view and time of day, a slider sets the eruption strength. WebGL demo, volcano simulator.', files: ['src/volcano/app.js', 'src/volcano/world.js', 'src/volcano/lava_sim.js', 'src/volcano/lava_draw.js', 'src/volcano/lava_air.js', 'src/volcano/steam.js', 'src/volcano/system.js', 'src/volcano/haze.js'], body: 'src/volcano/ui.html', css: 'src/volcano/ui.css' }
};
const man = JSON.parse(rd('src/engine/manifest.json')).map(m => 'src/' + m.file), main = man.filter(f => /\/main\.js$/.test(f)), eng = man.filter(f => !main.includes(f));
const PATCH = require('../src/host/engine-patches.cjs'), patched = f => PATCH.filter(p => p.file === f).reduce((t, p) => { const n = t.split(p.find).length - 1; if (n !== 1) throw new Error(`engine patch matches ${n} times in ${f}: ${p.why}`); return t.replace(p.find, () => p.put); }, rd(f));
const join = l => l.map(patched).join('\n') + '\n', v = {};
const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(R, f)), { recursive: true }); fs.writeFileSync(path.join(R, f), t); v[f] = crypto.createHash('md5').update(t).digest('hex').slice(0, 8); console.log(f.padEnd(18), (t.length / 1024).toFixed(0) + ' KB'); };
put('dist/core.js', rd('src/host/page-core.js'));
put('dist/engine.js', rd('src/lib/engine-lib.js') + '\n' + join(eng));
put('dist/boot.js', join(main) + rd('src/host/shell.js'));
const ver = JSON.parse(rd('src/ENGINE_VERSION.json'));
for (const [id, a] of Object.entries(APPS)) {
  const files = a.files.filter(f => fs.existsSync(path.join(R, f))); if (!files.length) continue;
  put(`dist/${id}.js`, `window.PE_ENGINE_VERSION=${JSON.stringify(ver.version)};\n` + join(files));
  const s = ['core', 'engine', id, 'boot'].map(n => `<script src="dist/${n}.js?v=${v[`dist/${n}.js`]}"></script>`).join('\n'), opt = f => f && fs.existsSync(path.join(R, f)) ? rd(f) : '';
  put(a.page, rd('src/host/page.html').replace('{{title}}', a.title).replace('{{about}}', a.about).replace('{{css}}', () => rd('src/host/page.css') + opt(a.css)).replace('{{body}}', () => opt(a.body)).replace('{{scripts}}', () => s));
}
