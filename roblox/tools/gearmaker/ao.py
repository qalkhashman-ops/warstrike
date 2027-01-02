"""Bakes the soft shadows of every jet into roblox/models/ao/<jet>.png (laid out like its paint). Needs a browser, so it is run by hand when a jet's shape changes."""
import http.server, json, os, threading
import numpy as np
from PIL import Image
from scipy import ndimage as nd
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..')); HERE = os.path.dirname(os.path.abspath(__file__)); OUT = ROOT + '/roblox/models/ao'; N = 1024
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a): super().__init__(*a, directory=ROOT)
    def log_message(s, *a): pass
    def do_GET(s):
        if not s.path.startswith('/page'): return super().do_GET()
        s.send_response(200); s.send_header('Content-Type', 'text/html'); s.end_headers(); s.wfile.write(open(HERE + '/ao.html', 'rb').read())
    def do_POST(s):
        b = np.frombuffer(s.rfile.read(int(s.headers['Content-Length'])), np.uint8).reshape(N, N, 2); a, m = b[..., 0].astype(float), b[..., 1] > 0 # row 0 of the target is v = 0, the top of a glTF picture
        i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); a = a[i[0], i[1]]; a = nd.median_filter(a, 3); a = nd.gaussian_filter(a, .7); Image.fromarray(a.astype(np.uint8)).save(f'{OUT}/{s.path[4:]}.png', optimize=True); print(s.path[4:], 'covered %.0f%%' % (m.mean() * 100), 'mean %.2f' % (a[m].mean() / 255), flush=True); s.send_response(200); s.end_headers()
if __name__ == '__main__':
    import sys
    from playwright.sync_api import sync_playwright
    ids = [i for i in json.load(open(ROOT + '/roblox/src/shared/Meta.json'))['jets'] if i != 'f22']; jets = [[i, f'/models/{i}.glb'] for i in ids] + [['f22', '/roblox/models/F22_Raptor.glb']]; jets = [j for j in jets if not sys.argv[1:] or j[0] in sys.argv[1:]]; srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); g = b.new_page(); g.on('console', lambda m: None if 'GPU stall' in m.text else print('page:', m.text[:200])); g.on('pageerror', lambda e: print('ERR', e)); g.goto(f'http://127.0.0.1:{srv.server_port}/page?jets=' + json.dumps(jets)); g.wait_for_function("document.title=='done'", timeout=580000); b.close()
