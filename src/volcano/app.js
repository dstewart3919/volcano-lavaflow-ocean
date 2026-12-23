/* Volcano · what the demo asks of the engine: the world, the time of day, the camera, and which of the engine's own extras stay off. */
const VOLC_VIEWS = {
  Shore: { camMode: 'Orbit', tx: -30, tz: 84, ty: 3, camDist: 118, pitch: 9, orbit: .42, autoOrbit: 0, fov: 50 },
  'Sea entry': { camMode: 'Orbit', tx: -28, tz: 92, ty: 0, camDist: 46, pitch: 13, orbit: .62, autoOrbit: 0, fov: 50 },
  Volcano: { camMode: 'Orbit', tx: -30, tz: 10, ty: 0, camDist: 330, pitch: 21, orbit: .5, autoOrbit: 0, fov: 50 },
  Crater: { camMode: 'Orbit', tx: -30, tz: -78, ty: 2, camDist: 74, pitch: 36, orbit: .35, autoOrbit: 0, fov: 50 }
};
const VOLC_HOURS = { Dusk: 18.9, Night: 22.5, Day: 15.2 };
window.PE_APP = {
  id: 'volcano', title: 'Volcano', engine: window.PE_ENGINE_VERSION,
  fx: { world: 'Volcano: lava into the ocean', seed: 7, span: 640, oceanDepth: 34, hour: VOLC_HOURS.Dusk, ...VOLC_VIEWS.Shore, windSpeed: 7, wind: 20, waveH: .45,
    orbFx: 'Off (plain material)', onEffect: false, floaters: false, lavaSet: 'Moon and planet surface', erosion: .2, lapse: .08, autoExpKey: .2, rockSet: 'Granite rock face', rockMix: 'Boulders', plantMix: true, treeSpread: .8, props: false, boat: false, streetLamps: false, falls: false },
  post: { bloom: .55 },
  ready() {
    const $q = s => document.querySelector(s), go = o => { Object.assign(state.game_engine.fx, o); refresh(Object.keys(o)); save(); }, row = (sel, list, cur, fn) => {
      const box = $q(sel);
      for (const [n, v] of Object.entries(list)) {
        const b = document.createElement('button');
        b.textContent = n;
        b.className = n === cur ? 'on' : '';
        b.onclick = () => { fn(v); box.querySelectorAll('button').forEach(e => e.classList.toggle('on', e === b)); };
        box.append(b);
      }
    };
    row('#vView', VOLC_VIEWS, 'Shore', go);
    row('#vHour', Object.fromEntries(Object.entries(VOLC_HOURS).map(([k, h]) => [k, { hour: h }])), 'Dusk', go);
    const pw = $q('#vPow');
    pw.value = state.game_engine.fx.lavaPower;
    pw.oninput = () => go({ lavaPower: +pw.value });
    $q('#vReset').onclick = () => Volcano.restart();
    $q('#vPause').onclick = e => { paused = !paused; e.target.textContent = paused ? 'Play' : 'Pause'; };
    setInterval(() => { const r = Volcano.report(); $q('#vStat').textContent = r.failed ? 'The lava could not start on this device' : r.newLand_m2 > 0 ? `${r.newLand_m2.toLocaleString()} m\u00b2 of new land` : r.time > 0 ? 'Lava on its way to the sea' : 'Building the island\u2026'; }, 700);
  }
};
