"""Landing gear for Roblox, step 1 of 2: runs the web game's own generator for every jet and keeps the shapes (roblox/models/gear.json.gz).
Needs a browser, so it is run by hand when a jet's airframe or gear changes. Step 2 (gear.py) runs on every publish."""
import base64, gzip, http.server, json, os, sys, threading, re
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..')); HERE = os.path.dirname(os.path.abspath(__file__)); got = {}; fin = threading.Event()
src = open(ROOT + '/js/entities/gear.js').read()
def sub(a, b, n=1):
    global src; assert src.count(a) >= 1, a; src = src.replace(a, b, n)
sub("import { clamp, smooth } from '../core/state.js';", "const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };")
sub("import { lit } from '../core/shadows.js';", "const lit = m => m; export const palette = []; const slot = m => { const s = m.join(); let i = palette.findIndex(p => p.join() === s); if (i < 0) i = palette.push([...m]) - 1; return i; };")
sub("this.S = []; this.I = []; this.shade = null;", "this.S = []; this.K = []; this.I = []; this.shade = null;")
sub("this.S.push(mat[3], mat[4]);", "this.S.push(mat[3], mat[4]); this.K.push(slot(mat), k);")
sub("g.setAttribute('aS',", "g.setAttribute('uvK', new THREE.Float32BufferAttribute(this.K, 2)); g.setAttribute('aS',")
src += "\nexport { shapes, leg, wheel, M };\n"
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a): super().__init__(*a, directory=ROOT)
    def log_message(s, *a): pass
    def do_GET(s):
        b = src.encode() if s.path == '/gear-patched.js' else open(HERE + '/page.html', 'rb').read() if s.path.startswith('/page') else None
        if b is None: return super().do_GET()
        s.send_response(200); s.send_header('Content-Type', 'text/javascript' if 'patched' in s.path else 'text/html'); s.end_headers(); s.wfile.write(b)
    def do_POST(s):
        o = json.loads(s.rfile.read(int(s.headers['Content-Length']))); s.send_response(200); s.end_headers()
        if s.path == '/done': got['palette'] = o; fin.set()
        else: got[o['id']] = o; print(o['id'], [(len(l['leg']['I']) // 3, len(l['wheel']['I']) // 3, len(l['at']), sum(len(d['inside']['I']) // 3 for d in l['doors']), sum(len(d['skin']['I']) // 3 for d in l['doors'])) for l in o['legs']], flush=True)
if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    ids = [i for i in json.load(open(ROOT + '/roblox/src/shared/Meta.json'))['jets'] if i != 'f22']; srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']); g = b.new_page(); g.on('console', lambda m: print('page:', m.text)); g.on('pageerror', lambda e: print('ERR', e)); g.goto(f'http://127.0.0.1:{srv.server_port}/page?ids=' + json.dumps(ids)); g.wait_for_function("document.title=='done'", timeout=600000); b.close()
    json.dump(got, gzip.open(ROOT + '/roblox/models/gear.json.gz', 'wt', 9)); print(os.path.getsize(ROOT + '/roblox/models/gear.json.gz') >> 10, 'KB', len(got['palette']), 'materials')
