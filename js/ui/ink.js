import * as THREE from 'three';
/* The flight display, drawn by the graphics chip as the last thing in the picture.
 * It understands the handful of canvas commands the display uses (lines, arcs, small shapes, text), collects them as a list of little rectangles and draws them all in one go.
 * A canvas of its own would be a second full-screen picture to paint, to keep and to lay over the first one in every frame, which cost a tablet more than ten milliseconds. */
const MAX = 2600, GLYPH = 0, LINE = 1, RING = 2, TRI = 3, BOX = 4, DISC = 5, GLOW = 6, ARC = 7, TAU = Math.PI * 2, PAD = 3;
const VS = /* glsl */`attribute vec4 iA, iB, iC; attribute vec2 iE; uniform vec2 uR; uniform float uD; flat varying vec4 a, b, c; flat varying vec2 e; varying vec2 p, vT;
  void main(){ a = iA; b = iB; c = iC; e = iE; vec2 lo, hi; float w = e.x + 1.2 / uD; int t = int(e.y + .5);
    if (t == 1) { vec2 d = a.zw - a.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(1., 0.); p = a.xy + d * mix(-w, l + w, position.x) + vec2(-d.y, d.x) * mix(-w, w, position.y); vT = vec2(0.); gl_Position = vec4(p / uR * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); return; } // a slanted line only touches the dots it covers
    if (t == 7) { vec2 d = b.xy; float h = b.z, sn = (a.z + w) * sin(h) + 1., x0 = (a.z - w) * cos(h) - 1.; p = a.xy + d * mix(x0, a.z + w, position.x) + vec2(-d.y, d.x) * mix(-sn, sn, position.y); vT = vec2(0.); gl_Position = vec4(p / uR * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); return; }
    if (t == 0 || t == 4 || t == 6) { lo = a.xy; hi = a.zw; } else if (t == 2 || t == 5) { lo = a.xy - a.z - w; hi = a.xy + a.z + w; } else { lo = min(min(a.xy, a.zw), b.xy) - 1. / uD; hi = max(max(a.xy, a.zw), b.xy) + 1. / uD; }
    p = mix(lo, hi, position.xy); vT = mix(b.xy, b.zw, position.xy); gl_Position = vec4(p / uR * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }`;
const FS = /* glsl */`uniform sampler2D t; uniform float uD, uA; flat varying vec4 a, b, c; flat varying vec2 e; varying vec2 p, vT;
  float seg(vec2 q, vec2 s, vec2 f){ vec2 d = f - s, v = q - s; return length(v - d * clamp(dot(v, d) / max(dot(d, d), 1e-6), 0., 1.)); }
  void main(){ int k = int(e.y + .5); float m;
    if (k == 0) m = texture2D(t, vT).r; else if (k == 4) m = 1.;
    else if (k == 1) m = clamp((e.x - seg(p, a.xy, a.zw)) * uD + .5, 0., 1.);
    else if (k == 2) { vec2 q = p - a.xy; float r = length(q), d = abs(r - a.z), n = mod(atan(q.y, q.x) - b.x, 6.2831853); if (n > b.y) d = min(length(q - a.z * vec2(cos(b.x), sin(b.x))), length(q - a.z * vec2(cos(b.x + b.y), sin(b.x + b.y)))); m = clamp((e.x - d) * uD + .5, 0., 1.); }
    else if (k == 7) { vec2 q = p - a.xy; float o = dot(q, vec2(-b.y, b.x)), i = dot(q, b.xy); if (abs(o) > i * b.w) discard; m = clamp((e.x - abs(length(q) - a.z)) * uD + .5, 0., 1.); } // one piece of a big circle
    else if (k == 5) m = clamp((a.z - length(p - a.xy)) * uD + .5, 0., 1.);
    else if (k == 3) { vec2 s = a.xy, f = a.zw, g = b.xy; float o = sign((f.x - s.x) * (g.y - s.y) - (f.y - s.y) * (g.x - s.x)); vec2 u = normalize(f - s), v = normalize(g - f), w = normalize(s - g), x = p - s, y = p - f, z = p - g; m = clamp(min(min(o * (u.x * x.y - u.y * x.x), o * (v.x * y.y - v.y * y.x)), o * (w.x * z.y - w.y * z.x)) * uD + .7, 0., 1.); }
    else m = smoothstep(b.z, b.w, length(p - b.xy));
    float A = c.a * m * uA; if (A < .004) discard; gl_FragColor = vec4(c.rgb * A, A); }`;
const COL = new Map(), probe = document.createElement('canvas').getContext('2d');
/** Any CSS colour as four numbers from 0 to 255. */
function rgba(s) {
  let c = COL.get(s); if (c) return c; const m = /^rgba?\(([^)]+)\)$/.exec(s); if (m) { const v = m[1].split(',').map(Number); c = [v[0], v[1], v[2], (v[3] ?? 1) * 255]; }
  else { probe.fillStyle = s; const h = probe.fillStyle; c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); c.push(255); } if (COL.size > 400) COL.clear(); COL.set(s, c); return c;
}
export class Ink {
  constructor() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (k, T, n, norm) => { const a = new THREE.InstancedBufferAttribute(new T(MAX * n), n, norm); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.a = at('iA', Float32Array, 4); this.b = at('iB', Float32Array, 4); this.c = at('iC', Uint8Array, 4, true); this.e = at('iE', Float32Array, 2); g.instanceCount = 0; this.g = g;
    this.page = document.createElement('canvas'); this.page.width = this.page.height = 1024; this.px = this.page.getContext('2d', { willReadFrequently: true }); this.tex = new THREE.CanvasTexture(this.page); this.tex.flipY = false; this.tex.generateMipmaps = false; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.format = THREE.RedFormat; this.fonts = new Map(); this.wipe();
    this.u = { t: { value: this.tex }, uR: { value: new THREE.Vector2(1, 1) }, uD: { value: 1 }, uA: { value: 1 } }; const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.scene = new THREE.Scene(); const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.scene.add(o); this.scene.matrixWorldAutoUpdate = false; this.cam = new THREE.Camera(); this.n = 0; this.sent = -1; this.path = []; this.stack = []; this.tx = this.ty = 0; this.co = 1; this.si = 0;
    this.globalAlpha = 1; this.fillStyle = this.strokeStyle = '#fff'; this.lineWidth = 1; this.font = '600 12px monospace'; this.textAlign = 'left';
  }
  /** css: size in points. d: picture dots per point. */
  size(w, h, d) { this.u.uR.value.set(w, h); if (Math.abs(d - this.u.uD.value) > 1e-3) { this.u.uD.value = d; this.wipe(); } }
  /** An empty sheet of letters: white on black, so that red is how much of a dot is covered. */
  wipe() { this.fonts.clear(); this.y = 0; this.px.fillStyle = '#000'; this.px.fillRect(0, 0, 1024, 1024); }
  clearRect() { this.n = 0; this.dirty = true; }
  put(t, w, c, a0, a1, a2, a3, b0 = 0, b1 = 0, b2 = 0, b3 = 0) {
    const n = this.n; if (n >= MAX) return; const i = n * 4, A = this.a.array, B = this.b.array, C = this.c.array, E = this.e.array; A[i] = a0; A[i + 1] = a1; A[i + 2] = a2; A[i + 3] = a3; B[i] = b0; B[i + 1] = b1; B[i + 2] = b2; B[i + 3] = b3; C[i] = c[0]; C[i + 1] = c[1]; C[i + 2] = c[2]; C[i + 3] = c[3] * this.globalAlpha; E[n * 2] = w; E[n * 2 + 1] = t; this.n = n + 1;
  }
  save() { this.stack.push([this.tx, this.ty, this.co, this.si]); } restore() { const s = this.stack.pop(); if (s) [this.tx, this.ty, this.co, this.si] = s; }
  translate(x, y) { this.tx += x * this.co - y * this.si; this.ty += x * this.si + y * this.co; } rotate(a) { const c = Math.cos(a), s = Math.sin(a), co = this.co; this.co = co * c - this.si * s; this.si = this.si * c + co * s; }
  X(x, y) { return this.tx + x * this.co - y * this.si; } Y(x, y) { return this.ty + x * this.si + y * this.co; }
  beginPath() { this.path.length = 0; this.sub = null; }
  moveTo(x, y) { this.path.push(this.sub = [this.X(x, y), this.Y(x, y)]); } lineTo(x, y) { if (!this.sub) return this.moveTo(x, y); this.sub.push(this.X(x, y), this.Y(x, y)); }
  closePath() { const s = this.sub; if (s) s.push(s[0], s[1]); } rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); this.sub = null; }
  arc(x, y, r, a0, a1) { const o = { arc: true, x: this.X(x, y), y: this.Y(x, y), r, a: a0 + Math.atan2(this.si, this.co), s: Math.min(Math.abs(a1 - a0), TAU) }; this.path.push(o); this.sub = null; }
  ellipse(x, y, rx, ry) { for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU; this[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rx, y + Math.sin(a) * ry); } }
  stroke() { const c = rgba(this.strokeStyle), w = this.lineWidth / 2; for (const s of this.path) { if (s.arc && s.r > 26) { const n = Math.max(1, Math.ceil(s.s / .34)), h = s.s / n / 2; for (let i = 0; i < n; i++) { const t = s.a + h * (2 * i + 1); this.put(ARC, w, c, s.x, s.y, s.r, 0, Math.cos(t), Math.sin(t), h, Math.tan(h)); } } else if (s.arc) this.put(RING, w, c, s.x, s.y, s.r, 0, s.a, s.s); else for (let i = 0; i + 3 < s.length; i += 2) this.put(LINE, w, c, s[i], s[i + 1], s[i + 2], s[i + 3]); } }
  fill() { const c = rgba(this.fillStyle); for (const s of this.path) { if (s.arc) this.put(DISC, 0, c, s.x, s.y, s.r, 0); else for (let i = 2; i + 3 < s.length; i += 2) this.put(TRI, 0, c, s[0], s[1], s[i], s[i + 1], s[i + 2], s[i + 3]); } }
  fillRect(x, y, w, h) { this.put(BOX, 0, rgba(this.fillStyle), x, y, x + w, y + h); } strokeRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.stroke(); }
  /** A tint that grows from distance r0 to r1 around the middle. */
  rim(style, x, y, r0, r1, w, h) { this.put(GLOW, 0, rgba(style), 0, 0, w, h, x, y, r0, r1); }
  /** All printable letters of one size, painted once. */
  face() {
    let f = this.fonts.get(this.font); if (f) return f; const d = this.u.uD.value, m = /(\d+)\s+([\d.]+)px\s+(.*)/.exec(this.font), px = Math.max(6, Math.round(m[2] * d)), g = this.px; g.font = `${m[1]} ${px}px ${m[3]}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const adv = g.measureText('M').width, cw = Math.ceil(adv) + PAD * 2, ch = Math.ceil(px * 1.35) + PAD, per = Math.floor(1024 / cw), rows = Math.ceil(95 / per); if (this.y + rows * ch > 1024) this.wipe();
    g.fillStyle = '#fff'; const y0 = this.y, base = Math.round(px * 1.02); for (let i = 0; i < 95; i++) g.fillText(String.fromCharCode(32 + i), (i % per) * cw + PAD, y0 + Math.floor(i / per) * ch + base); this.y += rows * ch; this.tex.needsUpdate = true; f = { adv: adv / d, cw, ch, per, y0, base, d }; this.fonts.set(this.font, f); return f;
  }
  fillText(s, x, y) {
    s = String(s); const f = this.face(), c = rgba(this.fillStyle), d = f.d, w = s.length * f.adv; if (this.textAlign === 'center') x -= w / 2; else if (this.textAlign === 'right') x -= w; y = Math.round(y * d) / d;
    for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i) - 32; if (k <= 0 || k > 94) continue; const X = (Math.round((x + i * f.adv) * d) - PAD) / d, Y = y - f.base / d, u = (k % f.per) * f.cw, v = f.y0 + Math.floor(k / f.per) * f.ch; this.put(GLYPH, 0, c, X, Y, X + f.cw / d, Y + f.ch / d, u / 1024, v / 1024, (u + f.cw) / 1024, (v + f.ch) / 1024); }
  }
  render(r) {
    const n = this.n; if (!n) return; if (this.dirty) { for (const [a, k] of [[this.a, 4], [this.b, 4], [this.c, 4], [this.e, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; } this.dirty = false; } this.g.instanceCount = n; const auto = r.autoClear; r.autoClear = false; r.render(this.scene, this.cam); r.autoClear = auto;
  }
}
