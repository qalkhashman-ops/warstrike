import { G } from './state.js';
import { S } from './settings.js';
/* Measures on the real device what each part of the picture costs, in thousandths of a second per frame. Started from Settings while a flight is paused.
 * Reading back one pixel makes the graphics chip finish, so the time covers everything, whatever the screen's own pace.
 * Chips change their own speed all the time. So everything is measured in turns, with and without the part, several times over, and the middle value counts. */
const PARTS = [['land', 'Land'], ['woods', 'Woods'], ['cities', 'Cities and traffic'], ['clouds', 'Clouds'], ['sky', 'Sky'], ['rest', 'Jets, smoke and fire']];
export const tagParts = (from, part) => { for (let i = from; i < G.scene.children.length; i++) G.scene.children[i].userData.part ??= part; };
const layer = (part, n) => { for (const o of G.scene.children) if ((o.userData.part || 'rest') === part && !o.isLight) o.traverse(c => c.layers.set(n)); }, mid = a => a.sort((x, y) => x - y)[a.length >> 1];
export async function speedTest({ frame, post, hud, player }, tell) {
  const gl = G.renderer.getContext(), px = new Uint8Array(4), now = () => performance.now(), next = () => new Promise(r => requestAnimationFrame(r)), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), keep = post.scale, was = { bloom: S.bloom, mblur: S.mblur, clouds: S.clouds }, out = []; let js = 0;
  const shot = n => { frame(0); sync(); const a = now(); let d = 0; for (let i = 0; i < n; i++) { const b = now(); frame(0); d += now() - b; sync(); } js = d / n; return (now() - a) / n; }, N = G.fast ? 1 : 4, R = G.fast ? 1 : 5, size = s => { post.scale = s; for (let i = 0; i < 42; i++) post.fit(); };
  const turns = async (off, on) => { const A = [], B = []; for (let i = 0; i < R; i++) { on(); await next(); A.push(shot(N)); off(); await next(); B.push(shot(N)); } on(); return [mid(A), mid(B)]; };
  const pace = async f => { for (let i = 0; i < 6; i++) { await next(); f(); } const a = now(); let n = 0; while (now() - a < (G.fast ? 300 : 1300)) { await next(); f(); n++; } return Math.round(n * 1000 / (now() - a)); };
  G.testing = G.noAdapt = true; document.body.classList.add('testing');
  try {
    tell('Warming up'); const t0 = now(); while (now() - t0 < (G.fast ? 50 : 1500)) { await next(); shot(2); }
    tell('Measuring: resolution'); const T = {}; for (let r = 0; r < (G.fast ? 1 : 3); r++) for (const s of [1, .72, .5, .42]) { size(s); await next(); (T[s] ??= []).push(shot(N)); } for (const s of [1, .72, .5, .42]) out.push([`Whole picture at ${Math.round(s * 100)}%`, mid(T[s])]); size(.72); shot(2); out.push(['Processor work in that', js]);
    for (const [id, name] of PARTS) { tell('Measuring: ' + name.toLowerCase()); const [a, b] = await turns(() => { layer(id, 1); if (id === 'clouds') G.noClouds = true; }, () => { layer(id, 0); G.noClouds = false; }); out.push([name, a - b]); }
    { tell('Measuring: glow and blur'); const [a, b] = await turns(() => { S.bloom = S.mblur = 0; }, () => { Object.assign(S, was); }); out.push(['Glow and motion blur', a - b]); }
    { tell('Measuring: flight display'); const [a, b] = await turns(() => { hud.clear(); }, () => { hud.draw(player); }); out.push(['Flight display', a - b]); }
    tell('Measuring: screen'); size(.5); const f1 = await pace(() => { hud.draw(player); frame(0); }); size(.42); const f2 = await pace(() => { hud.draw(player); frame(0); }), f3 = await pace(() => {}); out.push(['Frames a second at 50%', f1, 'fps'], ['At 42%', f2, 'fps'], ['Empty screen', f3, 'fps']);
  } catch (e) { console.error(e); } finally { Object.assign(S, was); for (const [id] of PARTS) layer(id, 0); G.noClouds = false; post.scale = keep; post.fit(); G.testing = G.noAdapt = false; document.body.classList.remove('testing'); }
  const x = gl.getExtension('WEBGL_debug_renderer_info'), chip = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); let hot = 0; try { hot = window.Shell?.heat?.() / 1000 | 0; } catch { /* an older app */ }
  return { rows: out.map(([n, v, k]) => [n, k === 'fps' ? v + ' FPS' : (v < .3 ? 'under 0.3' : v.toFixed(1)) + ' ms']), info: `${G.q.label} quality. ${chip}. ${post.W} by ${post.H}, screen ${G.hz} Hz, heat level ${hot} of 6.` };
}
