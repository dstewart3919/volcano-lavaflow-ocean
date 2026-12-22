#!/usr/bin/env node
/* Headless look at a page: node tools/shot.cjs <page.html> <out folder> [steps.js] [--size 960x540]
   Serves the repo itself, opens the page in software-rendered Chromium, waits for the engine, then runs steps.js: module.exports=async({page,ev,shot,step})=>{}
     ev(code)      run code in the page and return the result      step(n,dt)  advance n frames of dt seconds (the page's loop held, drawing only the last)
     shot(name)    save a picture of the finished frame                                                                                                    */
const http = require('http'), fs = require('fs'), path = require('path'), R = path.resolve(__dirname, '..');
const need = n => { try { return require(n); } catch (e) { return require('/opt/npm-tools/node_modules/' + n); } }, { chromium } = need('playwright');
const [pg, out, steps] = process.argv.slice(2).filter((a, i, A) => !a.startsWith('--') && !(A[i - 1] || '').startsWith('--')), si = process.argv.indexOf('--size'), [W, H] = (si > 0 ? process.argv[si + 1] : '960x540').split('x').map(Number);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { const f = path.join(R, decodeURIComponent(q.url.split(/[?#]/)[0])); if (!f.startsWith(R) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
srv.listen(0, async () => {
  const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a); let code = 0; fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--no-sandbox', '--use-gl=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
  try {
    const p = await b.newPage({ viewport: { width: W, height: H } }); p.setDefaultTimeout(600000);
    p.on('console', m => { if (/error|warn/.test(m.type()) && !/GPU stall|GL Driver Message|performance warning|fonts\.g/.test(m.text())) log('console', m.text().slice(0, 1500)); }); p.on('pageerror', e => { code = 1; log('PAGEERROR', String(e.stack || e).slice(0, 900)); });
    p.on('requestfailed', q => { if (!/fonts/.test(q.url())) log('failed', q.url()); }); p.on('response', q => { if (q.status() >= 400) log(q.status(), q.url()); });
    await p.goto(`http://localhost:${srv.address().port}/${pg}`, { waitUntil: 'load', timeout: 300000 }); log('loaded');
    const ev = c => p.evaluate(c), step = (n, dt = 1 / 30) => p.evaluate(([n, dt]) => { FXHost.hold(true); for (let i = 0; i < n - 1; i++) { const S = state[cur.id]; const t = FXHost.clock() + dt; FXHost.clock(t); cur.update(dt, t, S.fx); } FXHost.step(dt); }, [n, dt]);
    const shot = async name => { const d = await p.evaluate(() => { const [w, h] = FXHost.size(); FXHost.hold(true); FXHost.step(1 / 30); return canvas.toDataURL('image/jpeg', .92); }); fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(d.split(',')[1], 'base64')); log('shot', name); };
    if (steps) await require(path.resolve(steps))({ page: p, ev, shot, step, log }); else { await p.waitForTimeout(40000); await shot('first'); }
    log(await ev(`typeof PELog!=='undefined'?(PELog.text().match(/errors recorded.*/)||[''])[0]:''`));
  } catch (e) { code = 1; log('FAILED', String(e.stack || e).slice(0, 1500)); }
  await b.close(); srv.close(); process.exit(code);
});
