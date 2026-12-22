#!/usr/bin/env node
/* Pull the Predator Engine, and only the engine, out of an fx-lab checkout.
     node tools/sync-engine.cjs <path to fx-lab>
   Writes:
     src/engine/            fx-lab's src/engine, file for file (never edit it here: change it in fx-lab, then sync again)
     src/host/page-core.js  the page's WebGL2 helpers, post chain and FXR (what every engine file expects as globals)
     src/lib/engine-lib.js  from fx-lab's effect library, only the top-level statements the engine reaches
     src/ENGINE_VERSION.json  which fx-lab commit this is, and what was left out
   The 344 effects are not copied. Library names the engine only looks at behind a typeof (sprite packs for the effect object) are left out: see OPTIONAL. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const NM = process.env.NPM_TOOLS || '/opt/npm-tools/node_modules';
const need = n => { try { return require(n); } catch (e) { return require(path.join(NM, n)); } };
const acorn = need('acorn');
const FX = path.resolve(process.argv[2] || '../fx-lab'), OUT = path.resolve(__dirname, '..'), S = path.join(FX, 'src');
const rd = f => fs.readFileSync(f, 'utf8'), put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
/* typeof-guarded names the engine is better with (plants, bark, clouds, ground textures) */
const WANT = ['CloudSurf', 'DP', 'DP_BARK_SRC', 'DP_MAKE', 'PTG', 'PTG_MAKE', 'CREDITS'];
/* typeof-guarded names left out on purpose: sprite and effect packs, 3 MB */
const OPTIONAL = ['QK_DATA', 'QK_EDITOR', 'QK_TEX', 'QK_LEAF', 'TP_EX', 'TP_TEX', 'EFK_PACK', 'EFK_TEX', 'SPRITE_TEX', 'KENNEY_NAMES', 'SUZANNE', 'WIND_DATA'];

/* ---- free names of a piece of code, with real scopes ---- */
function pat(p, o) { if (!p) return; switch (p.type) {
  case 'Identifier': o.push(p.name); break;
  case 'ObjectPattern': p.properties.forEach(q => pat(q.value || q.argument, o)); break;
  case 'ArrayPattern': p.elements.forEach(q => pat(q, o)); break;
  case 'AssignmentPattern': pat(p.left, o); break;
  case 'RestElement': pat(p.argument, o); } }
const kids = n => { const o = []; for (const k in n) { const v = n[k]; if (k === 'type' || !v || typeof v !== 'object') continue; if (Array.isArray(v)) v.forEach(x => x && x.type && o.push(x)); else if (v.type) o.push(v); } return o; };
const isFn = n => /Function/.test(n.type);
function hoist(n, set) { /* var and function declarations of a function body */
  for (const c of kids(n)) { if (c.type === 'VariableDeclaration' && c.kind === 'var') c.declarations.forEach(d => { const o = []; pat(d.id, o); o.forEach(x => set.add(x)); });
    if (c.type === 'FunctionDeclaration') { set.add(c.id.name); continue; } if (!isFn(c)) hoist(c, set); } }
function lexical(list, set) { for (const c of list) { if (c.type === 'VariableDeclaration') c.declarations.forEach(d => { const o = []; pat(d.id, o); o.forEach(x => set.add(x)); }); else if (/^(Class|Function)Declaration$/.test(c.type)) set.add(c.id.name); } }
function free(root) {
  const hard = new Set(), soft = new Set();
  const see = (name, sc, s) => { for (const x of sc) if (x.has(name)) return; (s ? soft : hard).add(name); };
  const go = (n, sc) => {
    if (!n) return; if (Array.isArray(n)) return n.forEach(x => go(x, sc));
    switch (n.type) {
      case 'Identifier': see(n.name, sc); return;
      case 'UnaryExpression': if (n.operator === 'typeof' && n.argument.type === 'Identifier') { see(n.argument.name, sc, 1); return; } break;
      case 'MemberExpression': go(n.object, sc); if (n.computed) go(n.property, sc); return;
      case 'Property': if (n.computed) go(n.key, sc); go(n.value, sc); return;
      case 'MethodDefinition': case 'PropertyDefinition': if (n.computed) go(n.key, sc); go(n.value, sc); return;
      case 'LabeledStatement': go(n.body, sc); return; case 'BreakStatement': case 'ContinueStatement': return; case 'MetaProperty': return;
      case 'CatchClause': { const o = []; pat(n.param, o); go(n.body, [new Set(o), ...sc]); return; }
      case 'BlockStatement': case 'StaticBlock': { const s = new Set(); lexical(n.body, s); go(n.body, [s, ...sc]); return; }
      case 'SwitchStatement': { go(n.discriminant, sc); const s = new Set(); n.cases.forEach(c => lexical(c.consequent, s)); n.cases.forEach(c => { go(c.test, [s, ...sc]); go(c.consequent, [s, ...sc]); }); return; }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': { const s = new Set(); lexical([n.init || n.left].filter(Boolean), s); kids(n).forEach(k => go(k, [s, ...sc])); return; }
      case 'ClassExpression': case 'ClassDeclaration': go(n.superClass, sc); go(n.body.body, [new Set(n.id ? [n.id.name] : []), ...sc]); return; }
    if (isFn(n)) { const s = new Set(['arguments']); if (n.id) s.add(n.id.name); n.params.forEach(p => { const o = []; pat(p, o); o.forEach(x => s.add(x)); }); if (n.body.type === 'BlockStatement') hoist(n.body, s); n.params.forEach(p => go(p, [s, ...sc])); go(n.body, [s, ...sc]); return; }
    kids(n).forEach(k => go(k, sc)); };
  go(root, []); return { hard, soft };
}
/* ---- split a file into top-level statements ---- */
function pieces(file, src) {
  return acorn.parse(src, { ecmaVersion: 'latest' }).body.map(b => {
    const defs = new Set(); lexical([b], defs); const F = free(b); let root = null;
    if (b.type === 'ExpressionStatement') { let e = b.expression; if (e.type === 'CallExpression' && e.arguments[0] && e.callee.type === 'MemberExpression' && e.callee.object.name === 'Object') e = e.arguments[0]; else if (e.type === 'AssignmentExpression') e = e.left; else if (e.type === 'CallExpression') e = e.callee;
      while (e && e.type === 'MemberExpression') e = e.object; root = e && e.type === 'Identifier' ? e.name : null; }
    return { file, src: src.slice(b.start, b.end), defs, root, hard: F.hard, soft: F.soft, type: b.type }; });
}
/* ---- 1. the engine ---- */
const man = JSON.parse(rd(path.join(S, 'engine/manifest.json')));
fs.rmSync(path.join(OUT, 'src/engine'), { recursive: true, force: true });
fs.cpSync(path.join(S, 'engine'), path.join(OUT, 'src/engine'), { recursive: true });
const engAst = acorn.parse(man.map(m => rd(path.join(S, m.file))).join('\n'), { ecmaVersion: 'latest' });
const engTop = new Set(); lexical(engAst.body, engTop); const engFree = { hard: new Set(), soft: new Set() };
for (const b of engAst.body) { const F = free(b); F.hard.forEach(x => engFree.hard.add(x)); F.soft.forEach(x => engFree.soft.add(x)); }
/* ---- 2. the page core ---- */
const html = rd(path.join(FX, 'index.html')), HM = '/* =====================================================================\n   ';
const cut = (a, b) => { const i = html.indexOf(HM + a), j = html.indexOf(HM + b); if (i < 0 || j < i) throw new Error('page marker moved: ' + a); return html.slice(i, j); };
const core = "'use strict';\n" + cut('FX LAB — core (WebGL2 helpers', 'EFFECT 1 — Fluid');
put(path.join(OUT, 'src/host/page-core.js'), core);
const coreTop = new Set(); lexical(acorn.parse(core, { ecmaVersion: 'latest' }).body, coreTop);
/* ---- 3. the library: only what is reached ---- */
const skip = new Set(OPTIONAL), order = /new_effects|_data|_tex|_lib/, lib = [];
const buildPy = rd(path.join(S, 'tools/build.py')).split('\n').find(l => l.startsWith('lib_part')); /* the library's own order */
const names = ['new_effects13.js', 'new_effects14.js', 'new_effects15.js', 'new_effects16.js', ...[...buildPy.matchAll(/ROOT\+'\/([\w]+\.js)'/g)].map(m => m[1])];
for (const f of names) lib.push(...pieces(f, rd(path.join(S, f))));
/* the effects between the page core and the registry define a few helpers too (smoothstep...) */
const pageFx = cut('EFFECT 1 — Fluid', 'REGISTRY + STATE').replace(/<\/script>[\s\S]*$/, '');
const all = [...pieces('index.html', pageFx), ...lib], DEF = {}; all.forEach(p => p.defs.forEach(d => { DEF[d] = DEF[d] || p; }));
const shell = new Set(['state', 'cur', 'panel', 'refresh', 'save', 'changed', 'el', 'FXHost', 'EFFECTS', 'POST', 'freshState', 'merge', 'normDef', 'ptr', 'hud', 'PE_API', 'PE_loadGpu', 'EMBED', 'paused', 'last', 'frame']);
const taken = new Set(), have = new Set(), missing = new Map(), q = [];
const want = (n, by) => { if (engTop.has(n) || coreTop.has(n) || have.has(n) || shell.has(n) || skip.has(n)) return; const p = DEF[n]; if (!p) { if (!(n in globalThis)) missing.set(n, by); return; } p.defs.forEach(d => have.add(d)); if (!taken.has(p)) { taken.add(p); q.push(p); } };
engFree.hard.forEach(n => want(n, 'engine')); WANT.forEach(n => want(n, 'wanted'));
for (;;) { while (q.length) { const p = q.pop(); p.hard.forEach(n => want(n, p.file)); }
  let more = false; for (const p of all) if (!taken.has(p) && p.root && have.has(p.root)) { taken.add(p); q.push(p); more = true; } if (!more) break; }
const kept = all.filter(p => taken.has(p)); let last = '', out = '/* From fx-lab\'s effect library: only the statements the Predator Engine reaches. Generated by tools/sync-engine.cjs; do not edit. */\n';
for (const p of kept) { if (p.file !== last) out += `\n/* ---- ${last = p.file} ---- */\n`; out += p.src + '\n'; }
put(path.join(OUT, 'src/lib/engine-lib.js'), out);
const per = {}; kept.forEach(p => per[p.file] = (per[p.file] || 0) + p.src.length);
let sha = ''; try { sha = cp.execSync('git rev-parse HEAD', { cwd: FX }).toString().trim(); } catch (e) { }
const ver = (cp.execSync('git log -1 --format=%s', { cwd: FX }).toString().match(/v\d+/) || [''])[0];
const softOut = [...engFree.soft].filter(n => DEF[n] && !have.has(n));
put(path.join(OUT, 'src/ENGINE_VERSION.json'), JSON.stringify({ from: 'dstewart3919/fx-lab', commit: sha, version: ver, engineFiles: man.length, libraryBytes: out.length, libraryFrom: per, leftOut: softOut }, null, 1) + '\n');
console.log(`engine ${man.length} files, page core ${core.length} B, library ${out.length} B of ${all.reduce((a, p) => a + p.src.length, 0)}`); console.log(per);
console.log('left out (guarded):', softOut.join(' ')); console.log('not found:', [...missing].filter(([n]) => !/^[A-Z][a-z].*(Array|Element|Context|Event|Observer|Error)$/.test(n)).map(([n, b]) => n + '<' + b).join(' '));
