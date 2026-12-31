import { G, clamp } from './state.js';
/** Merges keyboard + mouse, touch and gamepad into one small state object. */
export class Input {
  constructor() {
    this.keys = {}; this.edge = {}; this.dx = this.dy = 0; this.stick = { x: 0, y: 0 }; this.btn = {}; this.mouse = {}; this.touch = matchMedia('(pointer: coarse)').matches; this.pp = []; this.thr = undefined; this.burner = false; this.slot = undefined;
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
  bindTouch() {
    const z = document.getElementById('stick'), k = document.getElementById('knob'), base = document.getElementById('stickbase'); let id = null, ox = 0, oy = 0; const R = 58;
    const move = e => { let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y); if (l > R) { x *= R / l; y *= R / l; } k.style.transform = `translate(${x}px,${y}px)`; const dz = v => Math.abs(v) < .1 ? 0 : (v - Math.sign(v) * .1) / .9; this.stick.x = dz(x / R); this.stick.y = dz(y / R); };
    z.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; z.setPointerCapture(id); ox = e.clientX; oy = e.clientY; base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on'); move(e); });
    z.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    const up = e => { if (e.pointerId !== id) return; id = null; this.stick.x = this.stick.y = 0; k.style.transform = ''; base.classList.remove('on'); base.style.left = base.style.top = ''; }; z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up);
    for (const b of document.querySelectorAll('[data-btn]')) { const n = b.dataset.btn; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); this.btn[n] = true; this.edge['T_' + n] = true; b.classList.add('on'); }); const u = () => { this.btn[n] = false; b.classList.remove('on'); }; b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); }
  }
  /** Vertical throttle. The top of the travel latches the afterburner. */
  bindThrottle() {
    const el = document.getElementById('thr'), kn = document.getElementById('thrk'); let id = null; const set = e => { const r = el.getBoundingClientRect(), v = clamp(1 - (e.clientY - r.top - 12) / (r.height - 24), 0, 1); this.burner = v > .88; this.thr = clamp(v / .86, 0, 1); };
    el.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; el.setPointerCapture?.(id); set(e); }); el.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); }); const up = () => { id = null; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    this.showThr = (v, b) => { kn.style.bottom = `calc(12px + (100% - 24px) * ${(b ? .95 : v * .86).toFixed(3)})`; el.classList.toggle('ab', b); };
    document.getElementById('weapons').addEventListener('pointerdown', e => { const r = e.target.closest('[data-slot]'); if (r) this.slot = +r.dataset.slot; });
  }
  /** Called once per frame; returns the actions the game cares about. */
  read() {
    const k = this.keys, e = this.edge, m = this.mouse, t = this.btn, a = {}; let gx = 0, gy = 0, pd = [], pe = () => false; const p = [...(navigator.getGamepads?.() || [])].find(q => q?.connected);
    if (p) { const dz = v => Math.abs(v) < .14 ? 0 : (v - Math.sign(v) * .14) / .86; gx = dz(p.axes[0] || 0); gy = dz(p.axes[1] || 0); pd = p.buttons.map(b => b.value > .4); const old = this.pp; pe = i => pd[i] && !old[i]; this.pp = pd; a.lookX = dz(p.axes[2] || 0); a.lookY = dz(p.axes[3] || 0); }
    a.stickX = clamp(this.stick.x + gx, -1, 1); a.stickY = clamp(this.stick.y + gy, -1, 1); a.mx = this.dx; a.my = this.dy;
    a.pitch = (k.KeyS ? 1 : 0) - (k.KeyW ? 1 : 0); a.roll = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0); a.yaw = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0); a.thr = (k.ArrowUp || pd[12] ? 1 : 0) - (k.ArrowDown || pd[13] ? 1 : 0);
    a.ability = e.KeyQ || e.T_ability || pe(0) || pe(15); a.thrSet = this.thr; this.thr = undefined; a.burner = this.burner; if (this.slot !== undefined) { a.slot = this.slot; this.slot = undefined; }
    a.boost = k.ShiftLeft || k.ShiftRight || t.boost || pd[5]; a.brake = k.ControlLeft || k.KeyX || t.brake || pd[4]; a.gun = m[0] || t.gun || pd[7]; a.fire = k.Space || m[2] || t.fire || pd[6]; a.firePress = e.Space || e.Mouse2 || e.T_fire || pe(6);
    a.flare = e.KeyF || e.T_flare || pe(1); a.target = e.KeyT || e.Tab || e.T_target || pe(3); a.next = e.KeyR || e.WheelDn || e.T_weapon || pe(2); a.prev = e.WheelUp; a.view = e.KeyV || e.T_view || pe(11); a.look = k.KeyC || pd[10]; a.pause = e.Escape || e.KeyP || e.T_pause || pe(9); a.mute = e.KeyM; a.ok = pe(0);
    for (let i = 1; i <= 5; i++) if (e['Digit' + i]) a.slot = i - 1;
    this.dx = this.dy = 0; this.edge = {}; return a;
  }
}
