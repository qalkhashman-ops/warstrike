# Measures the inside of every jet's exhausts from its model: how much room there is around the middle line at each depth, and how deep the back wall lies.
# The game builds the hot end of the engine (petals, flame holder, turbine) to fit exactly inside. Run: python3 tools/bore.py
import sys,re,os,json; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'jets'))
from glbio import *
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')+'/'; YAW={'-z':0,'+z':np.pi,'+x':np.pi/2,'-x':-np.pi/2}
def tris(j,B):
    T=[];nz={}
    def go(i,M,name):
        n=j['nodes'][i]; M=M@mat(n); nm=n.get('name',''); k=nm if nm.startswith('noz') else name
        if k and k.startswith('noz') and nm.startswith('noz'): nz[nm]=(M[:3,3],n.get('extras',{}))
        if nm=='lod1': return
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                P=acc(j,B,p['attributes']['POSITION']); I=acc(j,B,p['indices']).astype(int).reshape(-1,3); P=(M@np.c_[P,np.ones(len(P))].T).T[:,:3]; T.append((P[I],k or 'body',j['materials'][p['material']]['name']))
        for c in n.get('children',[]): go(c,M,k)
    for r in j['scenes'][0]['nodes']: go(r,np.eye(4),None)
    return T,nz
def cast(t,o,d):
    e1=t[:,1]-t[:,0]; e2=t[:,2]-t[:,0]; h=np.cross(d,e2); a=(e1*h).sum(1); ok=abs(a)>1e-12; f=np.where(ok,1/np.where(ok,a,1),0); s=o-t[:,0]; u=f*(s*h).sum(1); q=np.cross(s,e1); v=f*(q@d); k=f*(e2*q).sum(1); m=ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)&(k>1e-4); return k[m].min() if m.any() else 99

N=24; out={}
for id in 'f22 ngf su57 su35 f15ex f18 f35 j20 typhoon b1b j36 sr72 a10 ucav'.split():
    src=open(R+f'js/aircraft/{id}.js').read(); L=float(re.search(r'length: ([\d.]+)',src)[1]); fw=re.search(r"forward: '(..)'",src)[1]; file=re.search(r"file: '(\w+)'",src)[1]; ex=re.search(r'exits: (\[\[.*?\]\])',src)
    j,B=load(R+f'models/{file}.glb'); T,nz=tris(j,B); th=YAW[fw]; Y=np.array([[np.cos(th),0,np.sin(th)],[0,1,0],[-np.sin(th),0,np.cos(th)]]); A=np.concatenate([t.reshape(-1,3)@Y.T for t,_,_ in T]); lo,hi=A.min(0),A.max(0); k=L/(hi[2]-lo[2]); mid=(lo+hi)/2; fix=lambda P:(P-[mid[0],0,mid[2]])*k; t=fix(A).reshape(-1,3,3)
    E=[(None,list(map(float,e))) for e in eval(ex[1])] if ex else [(n,fix((Y@np.array(u['exit']))[None])[0].tolist()) for n,(_,u) in nz.items()]; out[id]=[]
    for name,e in E:
        e=np.array(e); near=t[(abs(t[:,:,2].mean(1)-e[2])<5)&(abs(t[:,:,0].mean(1)-e[0])<2.5)]; back=np.median([cast(near,e+[x*.12,y*.1,.3],np.array([0,0,-1.]))-.3 for x,y in ((1,.3),(-1,.3),(.3,1),(-.3,-1),(0,0))]); rings=[]
        for d in [0,.05,.1,.15,.2,.3,.4,.5,.65,.8,.95,1.1,1.3,1.5,1.7,1.9,2.1,2.3]:
            if d>back-.06: break
            r=np.array([cast(near,e-[0,0,d],np.array([np.cos(a),np.sin(a),0])) for a in np.arange(N)/N*2*np.pi]); med=np.median(np.stack([np.roll(r,i) for i in (-2,-1,0,1,2)]),0); r=np.minimum(r,med*1.12)
            if r.max()>1.15: 
                if rings: break
                continue
            rings.append([d]+[round(float(x),3) for x in r])
        out[id].append({'name':name,'x':float(e[0]),'back':round(float(back),2),'rings':rings}); print(id,name,'back',round(float(back),2),'from',rings[0][0] if rings else None,'to',rings[-1][0] if rings else None,'rings',len(rings))

BOX={'f22','ngf','j36','sr72','ucav'}; AT={'f22':.15,'ngf':.2,'sr72':.05,'j36':.1,'ucav':.05,'a10':.15}; lines=[]
for id,l in out.items():
    if l[0]['name']: l=sorted(l,key=lambda n:n['x'])
    o=[]
    for n in l:
        g=min(n['rings'],key=lambda r:abs(r[0]-AT.get(id,.08))); a=np.arange(N)/N*2*np.pi; P=np.c_[np.cos(a),np.sin(a)]*np.array(g[1:])[:,None]; c=(P.min(0)+P.max(0))/2; h=(P.max(0)-P.min(0))/2; deep=max(min(n['back']-g[0],2.1),1.3) if id!='a10' else .7
        o.append('{ at: %g, c: [%.3f, %.3f], r: [%.3f, %.3f], deep: %.2f, rim: [%s] }'%(g[0],*c,*h,deep,', '.join('%.3f'%v for v in ((P-c)/h).ravel())))
    lines.append(f"  {id}: {{ box: {int(id in BOX)}, n: [\n    "+',\n    '.join(o)+' ] },')
open(R+'js/aircraft/bores.js','w').write('''/* Written by tools/bore.py from the models: the opening of every exhaust, in metres from the exhaust's end point.
 * at: how far inside the rim the opening closes all round, c: its middle, r: half width and half height, deep: how far to the turbine, rim: its outline. box: a flat nozzle instead of a round one. */
export const BORES = {
'''+'\n'.join(lines)+'\n};\n')
