// Builds the Roblox place from the same numbers the web game uses.
//   node roblox/build.mjs                 writes roblox/out/WARSTRIKE.rbxl
// Weapons and jets come straight from js/config.js and js/aircraft/, so a change there reaches both versions.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE), SH = path.join(HERE, 'src/shared'), load = f => import(pathToFileURL(path.join(ROOT, f)));
const C = await load('js/config.js'), A = (await load('js/aircraft/index.js')).AIRCRAFT, meta = JSON.parse(fs.readFileSync(SH + '/Meta.json')), world = JSON.parse(fs.readFileSync(SH + '/World.json'));
const ids = fs.existsSync(HERE + '/assets.json') ? JSON.parse(fs.readFileSync(HERE + '/assets.json')) : {};
const NONCOMMERCIAL = new Set(['typhoon', 'su35', 'f18']); // CC BY-NC-SA models stay out of Roblox
const key = k => /^[A-Za-z_]\w*$/.test(k) && !/^(and|break|do|else|elseif|end|false|for|function|if|in|local|nil|not|or|repeat|return|then|true|until|while)$/.test(k) ? k : `[${JSON.stringify(k)}]`;
const lua = v => v === null || v === undefined ? 'nil' : typeof v === 'number' ? String(Number.isInteger(v) ? v : +v.toPrecision(7)) : typeof v === 'boolean' ? String(v) : typeof v === 'string' ? JSON.stringify(v) : v.V3 ? `Vector3.new(${v.V3.map(x => +x.toFixed(4)).join(', ')})` : Array.isArray(v) ? `{${v.map(lua).join(',')}}` : `{${Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => `${key(k)}=${lua(x)}`).join(',')}}`;
const S = C.WORLD.visScale, v3 = (a, s = S) => ({ V3: a.map(x => x * s) }), both = l => l.flatMap(p => [v3(p), v3([-p[0], p[1], p[2]])]);
const jets = {}, order = [];
for (const [id, a] of Object.entries(A)) {
  if (NONCOMMERCIAL.has(id)) continue; const { model: m, ...s } = a, file = id === 'ucav' ? 'j36' : id, parts = meta.jets[file], body = Object.entries(parts).filter(([n]) => n.startsWith('body')).map(([, p]) => p), k = id === 'ucav' ? m.length / A.j36.model.length : 1, belly = -Math.min(...body.map(p => p.c[1] - p.s[1] / 2)) * k;
  const found = Object.values(parts).filter(p => p.e).map(p => p.e), exits = m.exits || [...new Map(found.map(e => [e.join(), e])).values()]; s.mesh = file; s.meshScale = S * k; s.length = m.length * S; s.muzzle = v3(m.gun); s.exits = exits.map(e => v3(e)); s.tips = both(m.tips); s.burner = { r: m.burner.r * S, flat: m.burner.flat }; s.gear = m.gear || null; s.belly = belly * S; s.feet = m.gear ? (belly + Math.max(.55, m.gear.stand * .55)) * S : belly * S + .5;
  s.ability ??= { id: 'none', name: '', cd: 0 }; jets[id] = s; if (!s.hidden) order.push(id);
}
order.sort((a, b) => jets[a].price - jets[b].price);
const chunk = (s, n, sep) => { const o = []; while (s.length > n) { let c = n; if (sep) c = s.lastIndexOf(sep, n); o.push(s.slice(0, c)); s = s.slice(c + (sep ? 1 : 0)); } o.push(s); return o; };
const H = chunk(world.heights, 180000), B = chunk(world.buildings, 180000, ';'), gen = {};
gen.Data = `-- Made by roblox/build.mjs from js/config.js and js/aircraft/. Do not edit.\nlocal D = {}\nD.WORLD = ${lua(C.WORLD)}\nD.PACE = ${lua(C.PACE)}\nD.MACH = ${C.MACH}\nD.WEAPONS = ${lua(C.WEAPONS)}\nD.AIRCRAFT = {\n${Object.entries(jets).map(([k, v]) => `\t${k} = ${lua(v)},`).join('\n')}\n}\nD.ORDER = ${lua(order)}\nD.sites = ${lua(world.sites)}\nD.pads = ${lua(world.pads)}\nD.targets = ${lua(world.targets)}\nD.heightParts = ${H.length}\nD.buildingParts = ${B.length}\nfunction D.capOf(spec, id) return spec.caps and spec.caps[id] or D.WEAPONS[id].cap end\nreturn D\n`;
H.forEach((s, i) => { gen['Heights' + (i + 1)] = `return [[${s}]]\n`; }); B.forEach((s, i) => { gen['Buildings' + (i + 1)] = `return [[${s}]]\n`; });
gen.Meta = `-- Size, centre and hinge of every imported part (roblox/tools/assets.py), and the numbers Roblox gave the uploaded files.\nreturn { assets = ${lua(ids.assets || {})}, jets = ${lua(meta.jets)}, ships = ${lua(meta.ships)}, land = ${lua(meta.land)} }\n`;
for (const [k, v] of Object.entries(ids.assets || {})) if (!gen.Meta.includes(`${k}=${v}`)) throw new Error(`the number of ${k} was damaged`); // they have up to 15 digits
const G = path.join(HERE, 'out/gen'); fs.rmSync(G, { recursive: true, force: true }); fs.mkdirSync(G, { recursive: true }); for (const k in gen) fs.writeFileSync(`${G}/${k}.lua`, gen[k]);
// ---------- the place file ----------
// Written as .rbxl, the binary format Studio itself saves (https://dom.rojo.space/binary.html). Every instance of a class must list the same properties.
const P = { str: v => [1, v], bool: v => [2, v], num: v => [4, v], col: (...v) => [12, v], tok: v => [18, v] }, SERVICES = new Set(['Workspace', 'Lighting', 'Players', 'ReplicatedStorage', 'ServerScriptService', 'StarterPlayer', 'StarterGui']);
const item = (cls, name, props = {}, kids = []) => ({ cls, kids, props: { Name: P.str(name), ...props } }), src = s => ({ Source: P.str(s) });
function rbxl(roots) {
  const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }, str = s => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([u32(b.length), b]); }, weave = list => { const n = list.length, o = Buffer.alloc(n * 4); list.forEach((v, i) => { for (let k = 0; k < 4; k++) o[k * n + i] = v >>> (24 - k * 8) & 255; }); return o; };
  const zig = v => ((v << 1) ^ (v >> 31)) >>> 0, refs = l => weave(l.map((v, i) => zig(v - (i ? l[i - 1] : 0)))), flt = v => { const b = Buffer.alloc(4); b.writeFloatBE(v); const x = b.readUInt32BE(); return (x << 1 | x >>> 31) >>> 0; }; // the sign bit goes last
  const chunk = (name, data) => { const h = Buffer.alloc(16); h.write(name, 0, 'latin1'); h.writeUInt32LE(data.length, 8); return Buffer.concat([h, data]); }, all = [], child = [], parent = [], by = new Map();
  const walk = (o, up) => { o.ref = all.length; all.push(o); let l = by.get(o.cls); if (!l) by.set(o.cls, l = []); l.push(o); for (const k of o.kids) walk(k, o); }; for (const r of roots) walk(r, null); const order = (o, up) => { for (const k of o.kids) order(k, o.ref); child.push(o.ref); parent.push(up); }; for (const r of roots) order(r, -1);
  const classes = [...by.keys()].sort(), out = [], head = Buffer.alloc(32); head.write('<roblox!', 0, 'latin1'); Buffer.from([0x89, 0xff, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 8); head.writeInt32LE(classes.length, 16); head.writeInt32LE(all.length, 20); out.push(head);
  classes.forEach((c, id) => { const l = by.get(c), sv = SERVICES.has(c); out.push(chunk('INST', Buffer.concat([u32(id), str(c), Buffer.from([sv ? 1 : 0]), u32(l.length), refs(l.map(o => o.ref)), Buffer.alloc(sv ? l.length : 0, 1)]))); });
  classes.forEach((c, id) => { const l = by.get(c); for (const k of Object.keys(l[0].props).sort()) { const v = l.map(o => { if (!o.props[k]) throw new Error(`${c}.${k} is missing somewhere`); return o.props[k][1]; }), t = l[0].props[k][0]; const d = t === 1 ? Buffer.concat(v.map(str)) : t === 2 ? Buffer.from(v.map(x => x ? 1 : 0)) : t === 4 ? weave(v.map(flt)) : t === 18 ? weave(v) : Buffer.concat([0, 1, 2].map(i => weave(v.map(x => flt(x[i]))))); out.push(chunk('PROP', Buffer.concat([u32(id), str(k), Buffer.from([t]), d]))); } });
  out.push(chunk('PRNT', Buffer.concat([Buffer.from([0]), u32(all.length), refs(child), refs(parent)])), chunk('END\0', Buffer.from('</roblox>'))); return Buffer.concat(out); // nothing may follow the last word: Roblox checks it
}
const dir = d => fs.readdirSync(path.join(HERE, 'src', d)).filter(f => f.endsWith('.lua')).sort().map(f => [f.replace(/(\.(client|server))?\.lua$/, ''), fs.readFileSync(path.join(HERE, 'src', d, f), 'utf8')]);
const shared = [...dir('shared'), ...Object.entries(gen)].map(([k, s]) => item('ModuleScript', k, src(s))), client = dir('client').map(([k, s]) => item(k === 'Main' ? 'LocalScript' : 'ModuleScript', k, src(s))), server = dir('server').map(([k, s]) => item('Script', k, src(s)));
const place = rbxl([
  item('Workspace', 'Workspace', { StreamingEnabled: P.bool(false), Gravity: P.num(196.2) }),
  item('Lighting', 'Lighting', { Technology: P.tok(4), Ambient: P.col(.27, .30, .36), OutdoorAmbient: P.col(.42, .46, .54), Brightness: P.num(3), EnvironmentDiffuseScale: P.num(1), EnvironmentSpecularScale: P.num(1), GlobalShadows: P.bool(true), TimeOfDay: P.str('10:30:00') }),
  item('Players', 'Players', { CharacterAutoLoads: P.bool(false) }), item('ReplicatedStorage', 'ReplicatedStorage', {}, [item('Folder', 'WS', {}, shared), item('Folder', 'Imported')]), item('ServerScriptService', 'ServerScriptService', {}, server),
  item('StarterPlayer', 'StarterPlayer', {}, [item('StarterPlayerScripts', 'StarterPlayerScripts', {}, [item('Folder', 'Client', {}, client), /* empty stand-ins: nobody walks here, so Roblox's own camera and thumbstick must not load */ item('ModuleScript', 'PlayerModule', src('return {}')), item('LocalScript', 'PlayerScriptsLoader', src('-- empty on purpose'))])]), item('StarterGui', 'StarterGui', { ScreenOrientation: P.tok(2) })]);
fs.rmSync(path.join(HERE, 'out/WARSTRIKE.rbxlx'), { force: true }); fs.writeFileSync(path.join(HERE, 'out/WARSTRIKE.rbxl'), place); console.log(`WARSTRIKE.rbxl ${(place.length / 1e6).toFixed(2)} MB, ${order.length} jets, ${Object.keys(C.WEAPONS).length} weapons, ${Object.keys(ids.assets || {}).length} uploaded files`);
