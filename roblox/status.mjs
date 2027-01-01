// Asks Roblox whether the uploaded sounds, pictures and models have passed its review. Changes nothing.
import fs from 'node:fs';
const { assets } = JSON.parse(fs.readFileSync(new URL('./assets.json', import.meta.url))), only = process.argv[2] || '';
for (const [n, id] of Object.entries(assets)) if (n.startsWith(only)) { const r = await fetch(`https://apis.roblox.com/assets/v1/assets/${id}`, { headers: { 'x-api-key': process.env.ROBLOX_API_KEY } }), t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} console.log('STATUS', n, id, r.ok ? j.moderationResult?.moderationState || 'no answer: ' + t.slice(0, 150) : r.status + ' ' + t.slice(0, 150)); await new Promise(f => setTimeout(f, 400)); }
