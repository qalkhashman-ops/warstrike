import { G } from './state.js';
import { S } from './settings.js';
/* Measures on the real device what each part of the picture costs, in thousandths of a second per frame. Started from Settings while a flight is paused.
 * Reading back one pixel makes the graphics chip finish, so the time covers everything, whatever the screen's own pace. */
const PARTS = [['land', 'Land'], ['woods', 'Woods'], ['cities', 'Cities and traffic'], ['clouds', 'Clouds'], ['sky', 'Sky'], ['rest', 'Jets, smoke and fire']];
export const tagParts = (from, part) => { for (let i = from; i < G.scene.children.length; i++) G.scene.children[i].userData.part ??= part; };
const layer = (part, n) => { for (const o of G.scene.children) if ((o.userData.part || 'rest') === part && !o.isLight) o.traverse(c => c.layers.set(n)); };
export async function speedTest({ frame, post, hud, player }, tell) {
  const gl = G.renderer.getContext(), px = new Uint8Array(4), now = () => performance.now(), next = () => new Promise(r => requestAnimationFrame(r)), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), keep = post.scale, was = { bloom: S.bloom, mblur: S.mblur }, out = []; let js = 0;
  const run = async n => { frame(0); frame(0); sync(); let t = 0, k = 0; js = 0; while (k < n) { await next(); const a = now(); let d = 0; for (let i = 0; i < 3 && k < n; i++, k++) { const b = now(); frame(0); d += now() - b; sync(); } t += now() - a; js += d; } js /= n; return t / n; };
  const pace = async f => { for (let i = 0; i < 4; i++) { await next(); f(); } const a = now(); let n = 0; while (now() - a < 900) { await next(); f(); n++; } return Math.round(n * 1000 / (now() - a)); };
  G.testing = G.noAdapt = true;
  try {
    tell('Measuring: resolution'); for (const s of [1, .7, .5]) { post.scale = s; out.push([`Whole picture at ${s * 100}%`, await run(G.fast || 24), true]); } const all = out.at(-1)[1]; out.push(['Processor work in that', js]);
    for (const [id, name] of PARTS) { tell('Measuring: ' + name.toLowerCase()); if (id === 'clouds') G.noClouds = true; layer(id, 1); const t = await run(G.fast || 18); layer(id, 0); G.noClouds = false; out.push([name, all - t]); }
    tell('Measuring: glow and blur'); S.bloom = S.mblur = 0; out.push(['Glow and motion blur', all - await run(G.fast || 18)]); Object.assign(S, was);
    tell('Measuring: screen'); const c = hud.c, f1 = await pace(() => { frame(0); hud.draw(player); }); c.style.display = 'none'; const f2 = await pace(() => frame(0)); c.style.display = ''; const f3 = await pace(() => hud.draw(player)); out.push(['Frames a second at 50%', f1, 'fps'], ['Same without the flight display', f2, 'fps'], ['Flight display alone', f3, 'fps']);
  } catch (e) { console.error(e); } finally { Object.assign(S, was); for (const [id] of PARTS) layer(id, 0); G.noClouds = false; hud.c.style.display = ''; hud.clear(); post.scale = keep; G.testing = G.noAdapt = false; }
  const x = gl.getExtension('WEBGL_debug_renderer_info'), chip = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); let hot = 0; try { hot = window.Shell?.heat?.() / 1000 | 0; } catch { /* an older app */ }
  return { rows: out.map(([n, v, k]) => [n, k === 'fps' ? v + ' FPS' : (v < .3 ? 'under 0.3' : v.toFixed(1)) + ' ms']), info: `${chip}. ${post.W} by ${post.H}, screen ${G.hz} Hz, heat level ${hot} of 6.` };
}
