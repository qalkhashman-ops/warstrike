# stage 1: python3 b2.py get <id>   -> out/<id>.raw.pkl  (visible triangles by part and class, metres, nose -Z)
# stage 2: python3 b2.py put <id>   -> out/<id>.full.json, .lite.json from out/<id>.cut.pkl
import sys; A=sys.argv; exec(open('/home/claude/bake/bake.py').read().split('ids=')[0]); import numpy as np,pickle
F={'f15ex':'f-15ex_eagle_ii_with_aim-9m_and_aim-120c','f18':'31260ff7-boeing_fa-18f_super_hornet_-_free','typhoon':'9dc6a573-eurofighter_typhoon_-_fighter_jet_-_free','su35':'1149e2c6-sukhoi_su-35_-_fighter_jet_-_free','f117':'lockheed_f-117_-_nighthawk','b1b':'rockwell_b-1b_lancer','j20':'f30a4fd1-chengdu_j-20_fighter','j36':'5eed4eff-j36_j-36_j_36_v2_chengdu_aircraft_corporation','ngf':'fictional_6th_gen_fighter','sr72':'517ebf3c-lockheed_martin_sr72_darkstar__topgun_maverick'}
def page():
    pw=sync_playwright().start(); b=pw.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--js-flags=--max-old-space-size=8000']); pg=b.new_page(); pg.set_default_timeout(900000); pg.on('pageerror',lambda e:print('ERR',str(e)[:500])); pg.on('console',lambda m:print('LOG',m.text[:300]) if m.type=='error' else None); pg.route('**/*',route); pg.goto('http://game.test/bake2.html'); pg.wait_for_function('window.ready'); return pw,b,pg
D=lambda s,t:np.frombuffer(base64.b64decode(s),t).copy(); E=lambda a,t:base64.b64encode(np.ascontiguousarray(a,t).tobytes()).decode()
def get(id):
    pw,b,pg=page(); print(id,pg.evaluate("a=>collect(...a)",[id,'/up/'+F[id]+'.glb'])); print('seen',pg.evaluate("()=>seen()"),flush=True); print(pg.evaluate("()=>split()")); g=pg.evaluate("()=>give()")
    M={k:dict(P=D(v['p'],np.float32).reshape(-1,3),N=D(v['n'],np.float32).reshape(-1,3),U=D(v['u'],np.float32).reshape(-1,2),I=D(v['i'],np.uint32).reshape(-1,3).astype(np.int64)) for k,v in g.items()}; pickle.dump(M,open(f'out/{id}.raw.pkl','wb')); b.close(); pw.stop()
def put(id,M,over):
    pw,b,pg=page(); pg.evaluate("a=>take(...a)",[id,{k:dict(p=E(m['P'],np.float32),n=E(m['N'],np.float32),u=E(m['U'],np.float32),i=E(m['I'],np.uint32)) for k,m in M.items()}])
    for nm,s in (('full',1),('lite',.4)):
        o=pg.evaluate("a=>build(...a)",[s,over]); json.dump(o,open(f'out/{id}.{nm}.json','w')); print(nm,[(x['part'],x['cls'],x['ic']//3) for x in o],flush=True)
    b.close(); pw.stop()
if __name__=='__main__':
    for id in A[2].split(','):
        if A[1]=='get': get(id)
