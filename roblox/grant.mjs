// Roblox keeps uploaded sounds private: the game must be allowed to play each of them, or it stays silent. Needs the key permission asset-permissions:write.
import fs from 'node:fs';
const { assets } = JSON.parse(fs.readFileSync(new URL('./assets.json', import.meta.url))), ids = Object.entries(assets).filter(([n]) => /^snd_(sfx|music|raid)$/.test(n)).map(([, id]) => id);
const r = await fetch('https://apis.roblox.com/asset-permissions-api/v1/assets/permissions', { method: 'PATCH', headers: { 'x-api-key': process.env.ROBLOX_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ subjectType: 'Universe', subjectId: process.env.ROBLOX_UNIVERSE_ID, action: 'Use', requests: ids.map(assetId => ({ assetId })) }) }), t = await r.text();
console.log('GRANT', r.status, t.slice(0, 900)); if (!r.ok) console.log('::warning::The game may not play its sounds yet. Allow them by hand: Creator Dashboard > Warstrike > Configurations > Permissions, and paste ' + ids.join(','));
