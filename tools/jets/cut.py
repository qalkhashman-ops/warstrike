# Cuts control surfaces out of one-piece wings, closes the cut faces and the wheel wells. Then hands over to b2.put.
import sys; sys.path.insert(0,'/home/claude/bake'); import numpy as np, pickle
def split(m,planes,caps):
    """Convex region = all n.p<=d. Returns inside, outside. caps: indexes of planes whose cut faces are closed."""
    P,N,U,I=m['P'],m['N'],m['U'],m['I']; side=np.stack([P@n-d for n,d in planes],1); lo=side[I].min(1); cand=(lo<0).all(1); ins,out=[],[]; segs={c:[] for c in caps}
    for t in I[~cand]: pass
    for t in I[cand]:
        poly=[(P[i].astype(float),N[i].astype(float),U[i].astype(float)) for i in t]
        for pi,(n,d) in enumerate(planes):
            s=[v[0]@n-d for v in poly]; a,b,cr=[],[],[]
            for k in range(len(poly)):
                p,q=poly[k],poly[(k+1)%len(poly)]; sp,sq=s[k],s[(k+1)%len(poly)]
                (a if sp<=1e-7 else b).append(p)
                if (sp<=1e-7)!=(sq<=1e-7): w=sp/(sp-sq); x=tuple(p[j]+(q[j]-p[j])*w for j in range(3)); a.append(x); b.append(x); cr.append(x)
            if len(b)>=3: out.append(b)
            if len(cr)==2 and pi in segs: segs[pi].append((pi,cr))
            poly=a
            if len(poly)<3: break
        if len(poly)>=3: ins.append(poly)
    # a cut face counts only where it borders the final region
    def pack(polys,base=None):
        p,n,u,i=[],[],[],[]
        if base is not None: keep=np.unique(base); mp=np.full(len(P),-1); mp[keep]=np.arange(len(keep)); p=[*P[keep]]; n=[*N[keep]]; u=[*U[keep]]; i=[*mp[base]]
        for q in polys:
            o=len(p)
            for v in q: p.append(v[0]); n.append(v[1]/(np.linalg.norm(v[1])+1e-9)); u.append(v[2])
            for k in range(1,len(q)-1): i.append([o,o+k,o+k+1])
        return dict(P=np.float32(p).reshape(-1,3),N=np.float32(n).reshape(-1,3),U=np.float32(u).reshape(-1,2),I=np.int64(i).reshape(-1,3))
    A,B=pack(ins),pack(out,I[~cand])
    for c,sg in segs.items():
        n,d=planes[c]; pts=[x for _,cr in sg for x in cr if all(x[0]@n2-d2<1e-4 for q,(n2,d2) in enumerate(planes) if q!=c)]
        if len(pts)<4: continue
        X=np.array([x[0] for x in pts]); up=np.array([0,1.,0]) if abs(n[1])<.5 and np.ptp(X[:,1])<np.linalg.norm(np.ptp(X[:,[0,2]],0)) else np.array([1.,0,0]); al=np.cross(up,n); al/=np.linalg.norm(al); s=X@al; h=X@up; g=np.linspace(s.min(),s.max(),15); lo,hi=np.full(15,np.inf),np.full(15,-np.inf)
        for _,cr in sg:
            a,b=cr[0][0],cr[1][0]; sa,sb=a@al,b@al
            if not all(max(a@n2-d2,b@n2-d2)<1e-3 for q,(n2,d2) in enumerate(planes) if q!=c): continue
            for k in range(15):
                if min(sa,sb)-1e-6<=g[k]<=max(sa,sb)+1e-6: w=(g[k]-sa)/(sb-sa) if abs(sb-sa)>1e-9 else 0; y=(a+(b-a)*w)@up; lo[k]=min(lo[k],y); hi[k]=max(hi[k],y)
        ok=np.isfinite(lo); g,lo,hi=g[ok],lo[ok],hi[ok]
        if len(g)<2: continue
        o0=n*d; uv=pts[0][2]; base=lambda s_,h_: o0+al*(s_-o0@al)+up*(h_-o0@up); V=np.array([base(g[k],y) for k in range(len(g)) for y in (lo[k],hi[k])]); F=[]
        for k in range(len(g)-1): a=2*k; F+=[[a,a+1,a+2],[a+1,a+3,a+2]]
        F=np.array(F); fn=np.cross(V[F[0,1]]-V[F[0,0]],V[F[0,2]]-V[F[0,0]])
        if fn@n<0: F=F[:,::-1]
        for M_,sgn,FF in ((A,1,F),(B,-1,F[:,::-1])):
            o=len(M_['P']); M_['P']=np.r_[M_['P'],np.float32(V)]; M_['N']=np.r_[M_['N'],np.tile(np.float32(n*sgn),(len(V),1))]; M_['U']=np.r_[M_['U'],np.tile(np.float32(uv),(len(V),1))]; M_['I']=np.r_[M_['I'],FF+o]
    return A,B
def join(a,b):
    if a is None: return b
    o=len(a['P']); return dict(P=np.r_[a['P'],b['P']],N=np.r_[a['N'],b['N']],U=np.r_[a['U'],b['U']],I=np.r_[a['I'],b['I']+o])
v3=lambda *a:np.array(a,float)
def carve(M,name,planes,caps,src='body|skin',cls='skin'):
    for sd,sf in ((1,'R'),(-1,'L')):
        pl=[(n*v3(sd,1,1),d) for n,d in planes]; A,B=split(M[src],pl,caps)
        if len(A['I'])==0: print('  empty',name,sf); continue
        M[src]=B; k=f'{name}{sf}|{cls}'; M[k]=join(M.get(k),A); print('  ',k,len(A['I']),A['P'].min(0).round(2),A['P'].max(0).round(2))
def flap(x0,z0,x1,z1,y0,y1):   # hinge from inner to outer end; the part behind it moves
    h=v3(z1-z0,0,-(x1-x0)); h/=np.linalg.norm(h); return [(h,h@v3(x0,0,z0)),(v3(-1,0,0),-x0),(v3(1,0,0),x1),(v3(0,1,0),y1),(v3(0,-1,0),-y0)],[0,1,2]
def rudder(y0,z0,y1,z1,x0,x1):
    h=v3(0,z1-z0,-(y1-y0)); h/=np.linalg.norm(h); return [(h,h@v3(0,y0,z0)),(v3(0,-1,0),-y0),(v3(0,1,0),y1),(v3(1,0,0),x1),(v3(-1,0,0),-x0)],[0,1,2]
def box(x0,x1,y0,y1,z0,z1): return [(v3(-1,0,0),-x0),(v3(1,0,0),x1),(v3(0,-1,0),-y0),(v3(0,1,0),y1),(v3(0,0,-1),-z0),(v3(0,0,1),z1)],[]
def under(m,x,z,ylo=-9):
    P,I=m['P'],m['I']; a,b,c=P[I[:,0]],P[I[:,1]],P[I[:,2]]; d=(b[:,0]-a[:,0])*(c[:,2]-a[:,2])-(c[:,0]-a[:,0])*(b[:,2]-a[:,2]); d=np.where(abs(d)<1e-9,1e9,d); w1=((x-a[:,0])*(c[:,2]-a[:,2])-(c[:,0]-a[:,0])*(z-a[:,2]))/d; w2=((b[:,0]-a[:,0])*(z-a[:,2])-(x-a[:,0])*(b[:,2]-a[:,2]))/d; h=a[:,1]+w1*(b[:,1]-a[:,1])+w2*(c[:,1]-a[:,1]); k=(w1>=0)&(w2>=0)&(w1+w2<=1)&(h>ylo)&(d<1e8); return h[k].min() if k.any() else np.nan
def patch(m,x0,z0,z1,uv,nx=7,nz=8,lift=.006,ylo=-9,flat=None):   # closes an open wheel well by continuing the belly across it
    xs=np.linspace(-x0,x0,nx); zs=np.linspace(z0,z1,nz); prof=lambda z:np.array([under(m,x,z,ylo) for x in xs]); A,B=prof(z0-.12),prof(z1+.12); lin=lambda q:q[0]+(q[-1]-q[0])*np.linspace(0,1,nx); fill=lambda q:np.where(np.isfinite(q),q,np.nanmean(q)); A,B=fill(A),fill(B); sa,sb=A-lin(A),B-lin(B); V=[]
    for z in zs:
        t=(z-z0)/(z1-z0); e=np.array([under(m,-x0-.03,z,ylo),under(m,x0+.03,z,ylo)]); base=A*(1-t)+B*t; l=lin(np.where(np.isfinite(e),e,[base[0],base[-1]])); V+=[[x,y+lift,z] for x,y in zip(xs,l+sa*(1-t)+sb*t)]
    V=np.float32(V); F=[]
    if flat is not None: V[:,1]=flat
    for j in range(nz-1):
        for i in range(nx-1): a=j*nx+i; F+=[[a,a+1,a+nx],[a+1,a+nx+1,a+nx]]
    F=np.array(F); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); 
    if fn[:,1].mean()>0: F=F[:,::-1]; fn=-fn
    N=np.zeros_like(V); [np.add.at(N,F[:,k],fn) for k in range(3)]; N/=np.linalg.norm(N,axis=1,keepdims=True); U=np.float32([uv(*v) for v in V]); print('   patch',V.min(0).round(2),V.max(0).round(2)); return dict(P=V,N=N,U=U,I=F.astype(np.int64))
def cutall(id):
    M=pickle.load(open(f'out/{id}.raw.pkl','rb')); over={}; print(id)
    if id=='typhoon':
        carve(M,'flap',*flap(1.36,4.28,3.15,4.42,-.75,.12)); carve(M,'ail',*flap(3.15,4.42,5.06,4.57,-.85,.12)); carve(M,'noz',*box(.13,1.1,-.75,.47,6.28,7.2),cls='metal')
        carve(M,'rud',*rudder(.7,5.80,3.03,7.42,-.2,.0001)) if 'rud|skin' not in M else None
    if id=='su35':
        f=flap(2.2,3.80,5.28,4.94,-.2,.8); f[0].append((v3(0,0,1),5.9)); carve(M,'flap',*f); carve(M,'rud',*rudder(.66,6.24,2.56,6.84,1.95,2.4)); carve(M,'noz',*box(.55,1.86,-1,.6,7.56,9.3),cls='metal')
        for s in 'LR': M[f'noz{s}|metal']=join(M.get(f'noz{s}|metal'),M.pop(f'noz{s}|skin'))
    if id=='f117':
        d=v3(3.4,0,3.75); d/=np.linalg.norm(d); n=v3(-d[2],0,d[0])
        for nm,a,b in (('flap',5.05,7.2),('ail',7.2,9.25)): carve(M,nm,[(-n,-(n@v3(2.5,0,3.95)-.72)),(-d,-a),(d,b),(n,n@v3(2.5,0,3.95)+.12)],[0,1,2])
    if id=='b1b':
        S=M['body|skin']; uv=lambda z0:(lambda x,y,z:((8+8*(.15+(x+2.6)*.045))/16,(8*(.06+(z-z0)*.045))/16)); a=patch(S,2.58,.80,6.18,uv(.8),flat=-.494)
        zz=[-17.98,-17.85,-16.5,-15.64,-14.58,-14.0,-13.95]; xe=np.interp(np.linspace(-17.98,-13.95,12),zz,[.53,.54,.60,.65,.63,.66,.66]); ye=np.interp(np.linspace(-17.98,-13.95,12),zz,[-.19,-.19,-.21,-.22,-.26,-.26,-.26]); b=patch(S,.66,-17.98,-13.95,uv(-18),nz=12,flat=0); P=b['P'].reshape(12,7,3); t=np.linspace(-1,1,7)
        P[:,:,0]=t*xe[:,None]; P[:,:,1]=ye[:,None]-.115*(1-t**2)**.85+.004; b['P']=P.reshape(-1,3).astype(np.float32); f=np.cross(b['P'][b['I'][:,1]]-b['P'][b['I'][:,0]],b['P'][b['I'][:,2]]-b['P'][b['I'][:,0]]); n=np.zeros_like(b['P']); [np.add.at(n,b['I'][:,k],f) for k in range(3)]; b['N']=n/np.linalg.norm(n,axis=1,keepdims=True); c=patch(S,1.3,-9.75,-9.15,uv(-10),nz=2,flat=-.36); M['body|skin']=join(join(join(S,a),b),c)
        over['hinge']={'wingL':dict(pivot=[-3.95,-.1,1.0],axis=[0,1,0]),'wingR':dict(pivot=[3.95,-.1,1.0],axis=[0,1,0])}
    pickle.dump(M,open(f'out/{id}.cut.pkl','wb')); return M,over
if __name__=='__main__':
    ids=sys.argv[1].split(','); R={i:cutall(i) for i in ids}
    if len(sys.argv)>2:
        sys.argv=['b2.py','none','none']; src=open('/home/claude/bake/b2.py').read().split("if __name__")[0]; exec(src)
        for i in ids: put(i,*R[i])
