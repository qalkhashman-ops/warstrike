import { G, clamp } from './state.js';
const grab = (el, id) => { try { el.setPointerCapture(id); } catch { /* the finger is already gone */ } };
/** Merges keyboard + mouse, touch and gamepad into one small state object. */
export class Input {
  constructor() {
    this.keys = {}; this.edge = {}; this.dx = this.dy = 0; this.drag = false; this.btn = {}; this.mouse = {}; this.touch = matchMedia('(pointer: coarse)').matches; this.pp = []; this.thr = undefined; this.burner = false; this.slot = undefined;
    const game = () => G.mode === 'play';
    addEventListener('keydown', e => { if (!this.keys[e.code]) this.edge[e.code] = true; this.keys[e.code] = true; if (game() && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ControlLeft'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => { this.keys[e.code] = false; }); addEventListener('blur', () => { this.keys = {}; this.mouse = {}; });
    const cv = document.getElementById('view');
    addEventListener('mousemove', e => { if (!game() || this.touch) return; this.dx += e.movementX; this.dy += e.movementY; });
    cv.addEventListener('mousedown', e => { if (!game() || this.touch) return; if (!document.pointerLockElement) this.lock(); this.mouse[e.button] = true; if (e.button === 2) this.edge.Mouse2 = true; });
    addEventListener('mouseup', e => { this.mouse[e.button] = false; }); addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { if (game()) this.edge[e.deltaY > 0 ? 'WheelDn' : 'WheelUp'] = true; }, { passive: true });
    addEventListener('touchstart', () => { if (!this.touch) { this.touch = true; document.body.classList.add('touch'); } }, { passive: true });
    if (this.touch) document.body.classList.add('touch'); this.bindTouch(); this.bindThrottle();
  }
  lock() { if (this.touch) return; try { const p = document.getElementById('view').requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* unsupported: unlocked mouse still steers */ } }
  /** One finger anywhere on the picture steers. Buttons sit on top and keep their own touches. */
  bindTouch() {
    // Steering belongs to a finger that really swipes. A palm or thumb that only rests on the glass never gets it, so it cannot hold the jet in a turn.
    const z = document.getElementById('view'), F = new Map(), pads = [...document.querySelectorAll('[data-btn]')]; let id = null;
    z.addEventListener('pointerdown', e => { if (!this.touch || G.mode !== 'play') return; F.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, t: -1e9 }); grab(z, e.pointerId); });
    z.addEventListener('pointermove', e => {
      const f = F.get(e.pointerId); if (!f || !this.touch) return; f.x = e.clientX; f.y = e.clientY;
      if (id !== e.pointerId) {
        const o = F.get(id), far = Math.hypot(f.x - f.x0, f.y - f.y0); if (far < (o ? 22 : 5)) { if (e.timeStamp - f.t0 > 450) { f.x0 = f.x; f.y0 = f.y; f.t0 = e.timeStamp; } return; } // slow creeping is a resting hand
        if (o) { if (e.timeStamp - o.t < 200) return; o.x0 = o.x; o.y0 = o.y; o.t0 = e.timeStamp; } id = e.pointerId; this.drag = true;
      }
      this.dx += f.x - f.x0; this.dy += f.y - f.y0; f.x0 = f.x; f.y0 = f.y; f.t0 = f.t = e.timeStamp;
    });
    const up = e => { F.delete(e.pointerId); if (e.pointerId === id) { id = null; this.drag = false; } }; for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(k, up);
    for (const b of pads) { const n = b.dataset.btn; b.addEventListener('pointerdown', e => { e.preventDefault(); this.btn[n] = true; grab(b, e.pointerId); this.edge['T_' + n] = true; b.classList.add('on'); }); const u = () => { this.btn[n] = false; b.classList.remove('on'); }; for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, u); }
    /** Let go of everything. Android sometimes swallows the "finger up", for example on a system gesture; nothing may stay pressed after that. */
    this.release = () => { F.clear(); id = null; this.drag = false; this.dx = this.dy = 0; this.btn = {}; for (const b of pads) b.classList.remove('on'); };
    const none = e => { if (this.touch && !e.touches.length) this.release(); }; addEventListener('touchend', none); addEventListener('touchcancel', none); addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
  }
  /** Vertical throttle. The top of the travel latches the afterburner. */
  bindThrottle() {
    const el = document.getElementById('thr'), kn = document.getElementById('thrk'); let id = null; const set = e => { const r = el.getBoundingClientRect(), v = clamp(1 - (e.clientY - r.top - 12) / (r.height - 24), 0, 1); this.burner = v > .88; this.thr = clamp(v / .86, 0, 1); };
    el.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; set(e); grab(el, id); }); el.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); }); const up = () => { id = null; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    this.showThr = (v, b) => { kn.style.bottom = `calc(12px + (100% - 24px) * ${(b ? .95 : v * .86).toFixed(3)})`; el.classList.toggle('ab', b); };
    document.getElementById('weapons').addEventListener('pointerdown', e => { const r = e.target.closest('[data-slot]'); if (r) { e.preventDefault(); this.slot = +r.dataset.slot; } });
  }
  /** Called once per frame; returns the actions the game cares about. */
  read() {
    const k = this.keys, e = this.edge, m = this.mouse, t = this.btn, a = {}; let gx = 0, gy = 0, pd = [], pe = () => false; const p = [...(navigator.getGamepads?.() || [])].find(q => q?.connected && q.axes.length >= 2 && q.buttons.length >= 4);
    // A controller counts from its first button press or real stick push, and where its sticks rested is their zero: worn sticks and odd devices that report themselves as gamepads cannot steer.
    if (p && this.pad?.id !== p.id) this.pad = { id: p.id, rest: p.axes.map(v => Math.abs(v) < .4 ? v : 0), on: false }; if (p && !this.pad.on) this.pad.on = p.buttons.some(b => b.pressed) || p.axes.slice(0, 2).some((v, i) => Math.abs(v - this.pad.rest[i]) > .5 && Math.abs(v) < 1);
    if (p && this.pad.on) { const z = this.pad.rest, dz = (v, i) => { v = clamp((v || 0) - (z[i] || 0), -1, 1); return Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84; }; if (!this.drag) { gx = dz(p.axes[0], 0); gy = dz(p.axes[1], 1); } pd = p.buttons.map(b => b.value > .4); const old = this.pp; pe = i => pd[i] && !old[i]; this.pp = pd; a.lookX = dz(p.axes[2], 2); a.lookY = dz(p.axes[3], 3); }
    a.stickX = gx; a.stickY = gy; a.drag = this.touch && !!this.drag; a.dx = this.dx; a.dy = this.dy; a.mx = this.touch ? 0 : this.dx; a.my = this.touch ? 0 : this.dy;
    a.pitch = (k.KeyS ? 1 : 0) - (k.KeyW ? 1 : 0); a.roll = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0); a.yaw = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0); a.thr = (k.ArrowUp || pd[12] ? 1 : 0) - (k.ArrowDown || pd[13] ? 1 : 0);
    a.ability = e.KeyQ || e.T_ability || pe(0) || pe(15); a.dodge = e.KeyG || e.T_dodge || pe(12); a.thrSet = this.thr; this.thr = undefined; a.burner = this.burner; if (this.slot !== undefined) { a.slot = this.slot; this.slot = undefined; }
    a.boost = k.ShiftLeft || k.ShiftRight || t.boost || pd[5]; a.brake = k.ControlLeft || k.KeyX || t.brake || pd[4]; a.gun = m[0] || t.gun || pd[7]; a.fire = k.Space || m[2] || t.fire || pd[6]; a.firePress = e.Space || e.Mouse2 || e.T_fire || pe(6);
    a.flare = e.KeyF || e.T_flare || pe(1); a.target = e.KeyT || e.Tab || e.T_target || pe(3); a.next = e.KeyR || e.WheelDn || e.T_weapon || pe(2); a.prev = e.WheelUp; a.view = e.KeyV || e.T_view || pe(11); a.look = k.KeyC || pd[10]; a.pause = e.Escape || e.KeyP || e.T_pause || pe(9); a.mute = e.KeyM; a.revive = e.Enter; a.ok = pe(0);
    for (let i = 1; i <= 6; i++) if (e['Digit' + i]) a.slot = i - 1;
    this.dx = this.dy = 0; this.edge = {}; return a;
  }
}
