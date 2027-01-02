// Sells the jets in shop.json for Robux: one game pass each. Creates what is missing, changes a price only when shop.json changed, and never deletes anything.
// Needs the key permissions game-pass:read and game-pass:write. Without them the game goes on selling those jets for credits.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), { ROBLOX_API_KEY: KEY, ROBLOX_UNIVERSE_ID: U } = process.env, API = (process.env.ROBLOX_API || 'https://apis.roblox.com') + `/game-passes/v1/universes/${U}/game-passes`;
const want = JSON.parse(fs.readFileSync(HERE + '/shop.json')), store = HERE + '/assets.json', db = JSON.parse(fs.readFileSync(store)); db.passes ??= {}; const save = () => fs.writeFileSync(store, JSON.stringify(db, null, 1) + '\n'), sleep = ms => new Promise(r => setTimeout(r, ms));
const { AIRCRAFT } = await import(path.join(HERE, '../js/aircraft/index.js')), nice = id => ({ b1b: 'B-1B Lancer', j20: 'J-20 Mighty Dragon', f22: 'F-22A Raptor', f15ex: 'F-15EX Eagle II', j36: 'J-36', ngf: 'NGF-1 Spectre' })[id] || AIRCRAFT[id].name;
async function ask(url, method, form) { const r = await fetch(url, { method, headers: { 'x-api-key': KEY }, body: form }), t = await r.text(); if (!r.ok) throw Object.assign(new Error(`${r.status} ${t.slice(0, 300)}`), { status: r.status }); await sleep(600); return t ? JSON.parse(t) : {}; }
try {
  const have = []; for (let page = ''; ;) { const r = await ask(`${API}/creator?pageSize=50${page && '&pageToken=' + encodeURIComponent(page)}`, 'GET'); have.push(...r.gamePasses); if (!(page = r.nextPageToken)) break; }
  for (const [id, price] of Object.entries(want)) {
    if (!Number.isInteger(price) || price < 100 || price > 1500) throw new Error(`price of ${id} is outside 100 to 1500`); const name = nice(id), old = db.passes[id] || (p => p && { id: p.gamePassId, price: p.priceInformation?.defaultPriceInRobux })(have.find(p => p.name === name)), f = new FormData();
    if (old && old.price === price) { db.passes[id] = old; save(); continue; } f.append('price', String(price)); f.append('isForSale', 'true'); f.append('isManagedPricingEnabled', 'false'); // the same price for everybody
    if (old) { await ask(`${API}/${old.id}`, 'PATCH', f); db.passes[id] = { id: old.id, price }; console.log(`PASS ${name} now costs ${price}`); }
    else { f.append('name', name); f.append('description', `Get the ${name} in Active Duty right away, for good. You can also earn it by flying. Try it free in Sandbox first.`); const pic = `${HERE}/shop/${id}.png`; if (fs.existsSync(pic)) f.append('imageFile', new Blob([fs.readFileSync(pic)], { type: 'image/png' }), id + '.png'); const r = await ask(API, 'POST', f); db.passes[id] = { id: r.gamePassId, price }; console.log(`PASS ${name} created as ${r.gamePassId} for ${r.priceInformation?.defaultPriceInRobux} Robux, for sale ${r.isForSale}`); }
    save();
  }
  console.log('PASSES ' + JSON.stringify(db.passes));
} catch (e) { console.log(`PASS FAILED ${e.message}`); console.log('::warning::The jets are not sold for Robux yet' + ([401, 403].includes(e.status) ? ': the API key needs game-pass:read and game-pass:write.' : '.')); }
