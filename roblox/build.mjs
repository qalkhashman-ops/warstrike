// Builds the Roblox place from the same numbers the web game uses.
//   node roblox/build.mjs                 writes roblox/out/WARSTRIKE.rbxlx
// Weapons and jets come straight from js/config.js and js/aircraft/, so a change there reaches both versions.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE), SH = path.join(HERE, 'src/shared'), load = f => import(pathToFileURL(path.join(ROOT, f)));
const C = await load('js/config.js'), A = (await load('js/aircraft/index.js')).AIRCRAFT, meta = JSON.parse(fs.readFileSync(SH + '/Meta.json')), world = JSON.parse(fs.readFileSync(SH + '/World.json'));
const ids = fs.existsSync(HERE + '/assets.json') ? JSON.parse(fs.readFileSync(HERE + '/assets.json')) : {};
const NONCOMMERCIAL = new Set(['typhoon', 'su35', 'f18']); // CC BY-NC-SA models stay out of Roblox
const key = k => /^[A-Za-z_]\w*$/.test(k) && !/^(and|break|do|else|elseif|end|false|for|function|if|in|local|nil|not|or|repeat|return|then|true|until|while)$/.test(k) ? k : `[${JSON.stringify(k)}]`;
const lua = v => v === null || v === undefined ? 'nil' : typeof v === 'number' ? String(+v.toPrecision(7)) : typeof v === 'boolean' ? String(v) : typeof v === 'string' ? JSON.stringify(v) : v.V3 ? `Vector3.new(${v.V3.map(x => +x.toFixed(4)).join(', ')})` : Array.isArray(v) ? `{${v.map(lua).join(',')}}` : `{${Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => `${key(k)}=${lua(x)}`).join(',')}}`;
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
const G = path.join(HERE, 'out/gen'); fs.rmSync(G, { recursive: true, force: true }); fs.mkdirSync(G, { recursive: true }); for (const k in gen) fs.writeFileSync(`${G}/${k}.lua`, gen[k]);
// ---------- the place file ----------
let n = 0; const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), cdata = s => `<![CDATA[${s.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
const item = (cls, name, props = '', kids = '') => `<Item class="${cls}" referent="R${n++}"><Properties><string name="Name">${esc(name)}</string>${props}</Properties>${kids}</Item>\n`, bool = (k, v) => `<bool name="${k}">${v}</bool>`, num = (k, v) => `<float name="${k}">${v}</float>`, tok = (k, v) => `<token name="${k}">${v}</token>`, col = (k, r, g, b) => `<Color3 name="${k}"><R>${r}</R><G>${g}</G><B>${b}</B></Color3>`, src = s => `<ProtectedString name="Source">${cdata(s)}</ProtectedString>`;
const dir = d => fs.readdirSync(path.join(HERE, 'src', d)).filter(f => f.endsWith('.lua')).sort().map(f => [f.replace(/(\.(client|server))?\.lua$/, ''), fs.readFileSync(path.join(HERE, 'src', d, f), 'utf8')]);
const shared = [...dir('shared'), ...Object.entries(gen)].map(([k, s]) => item('ModuleScript', k, src(s))).join(''), client = dir('client').map(([k, s]) => item(k === 'Main' ? 'LocalScript' : 'ModuleScript', k, src(s))).join(''), server = dir('server').map(([k, s]) => item('Script', k, src(s))).join('');
const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" version="4">\n<External>null</External><External>nil</External>\n` +
  item('Workspace', 'Workspace', bool('StreamingEnabled', false) + num('Gravity', 196.2)) +
  item('Lighting', 'Lighting', tok('Technology', 4) + col('Ambient', .27, .30, .36) + col('OutdoorAmbient', .42, .46, .54) + num('Brightness', 3) + num('EnvironmentDiffuseScale', 1) + num('EnvironmentSpecularScale', 1) + bool('GlobalShadows', true) + `<string name="TimeOfDay">10:30:00</string>`) +
  item('Players', 'Players', bool('CharacterAutoLoads', false)) + item('ReplicatedStorage', 'ReplicatedStorage', '', item('Folder', 'WS', '', shared) + item('Folder', 'Imported')) + item('ServerScriptService', 'ServerScriptService', '', server) +
  item('StarterPlayer', 'StarterPlayer', '', item('StarterPlayerScripts', 'StarterPlayerScripts', '', item('Folder', 'Client', '', client) + /* empty stand-ins: nobody walks here, so Roblox's own camera and thumbstick must not load */ item('ModuleScript', 'PlayerModule', src('return {}')) + item('LocalScript', 'PlayerScriptsLoader', src('')))) + item('StarterGui', 'StarterGui', tok('ScreenOrientation', 2)) + `</roblox>\n`;
fs.writeFileSync(path.join(HERE, 'out/WARSTRIKE.rbxlx'), xml); console.log(`WARSTRIKE.rbxlx ${(xml.length / 1e6).toFixed(2)} MB, ${order.length} jets, ${Object.keys(C.WEAPONS).length} weapons, ${Object.keys(ids.assets || {}).length} uploaded files`);
