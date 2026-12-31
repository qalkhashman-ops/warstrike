import sys; sys.path.insert(0,'/home/claude/world'); sys.path.insert(0,'/home/claude/bake')
import numpy as np, cv2, json, base64
from collections import defaultdict
from f15a import load
from scipy import ndimage as ndi
j,o=load(); S=19.43/1089.5; ZC=(688.6-400.9)/2; Y0=2.2
B=o[0]; G=o[1]; T3='/home/claude/test/'
def conv(m): P=m['P']*S; return np.c_[-P[:,0],P[:,1]-Y0,-(P[:,2]-ZC*S)],np.c_[-m['N'][:,0],m['N'][:,1],-m['N'][:,2]]
P,N=conv(B); U=B['U'].copy(); I=B['I']; J=np.array(B['j'])
part=[]; c=P[I].mean(1); jt=J[I[:,0]]; keep=np.ones(len(I),bool); cls=np.array(['skin']*len(I),dtype=object); prt=np.array(['body']*len(I),dtype=object)
for a,b in (('L elevator','elevL'),('R elevator','elevR'),('L flap','flapL'),('R flap','flapR'),('L aileron','ailL'),('R aileron','ailR'),('L Tail','rudL'),('R tail','rudR')): prt[[a in q for q in jt]]=b
lid=np.array([('lid' in q.lower()) for q in jt]); keep&=~lid; cls[[('Cockpit' in q) for q in jt]]='dark'; cls[[('BrakeRod' in q) for q in jt]]='dark'
z=c[:,2]; rn=np.hypot(np.abs(c[:,0])-.62,c[:,1]+.1); zn=P[:,2].max(); print('z range',P[:,2].min(),zn,'y',P[:,1].min(),P[:,1].max(),'x',P[:,0].max())
for sd,n in ((-1,'nozL'),(1,'nozR')): k=(z>6.95)&(rn<.60)&(np.sign(c[:,0])==sd)&(prt=='body'); cls[k]='metal'; prt[k]=n; print(n,k.sum())
import pickle; tex=[cv2.imread(T3+f'f15tex{k}.img')[...,:3] for k in range(3)]
# ---------- smooth the low-poly surface: PN triangles, straight wherever an edge is meant to be sharp
key=lambda p:tuple(np.round(p*2000).astype(int)); ids={}; pid=np.array([ids.setdefault(key(p),len(ids)) for p in P])
E=defaultdict(list)
for t,(tri) in enumerate(I):
    if not keep[t]: continue
    for a in range(3): i0,i1=tri[a],tri[(a+1)%3]; k=(min(pid[i0],pid[i1]),max(pid[i0],pid[i1])); E[k].append((t,)+((i0,i1) if pid[i0]<pid[i1] else (i1,i0)))
smooth={}
for k,l in E.items(): smooth[k]=len(l)==2 and np.dot(N[l[0][1]],N[l[1][1]])>.985 and np.dot(N[l[0][2]],N[l[1][2]])>.985 and prt[l[0][0]]==prt[l[1][0]]
def pn(I_,n):
    VP,VN,VU,VI,map_=[],[],[],[],{}
    lat=[(a,b) for a in range(n+1) for b in range(n+1-a)]; idx={q:i for i,q in enumerate(lat)}; tri=[]
    for a in range(n):
        for b in range(n-a):
            tri.append((idx[a,b],idx[a+1,b],idx[a,b+1])); 
            if a+b<n-1: tri.append((idx[a+1,b],idx[a+1,b+1],idx[a,b+1]))
    uv=np.array([((n-a-b)/n,a/n,b/n) for a,b in lat])
    for t in I_:
        v=I[t]; p=P[v]; m=N[v]; e=[smooth[(min(pid[v[a]],pid[v[(a+1)%3]]),max(pid[v[a]],pid[v[(a+1)%3]]))] for a in range(3)]
        def cp(i,k,s): d=p[k]-p[i]; return (2*p[i]+p[k]-(np.dot(d,m[i])*m[i] if s else 0))/3
        b210,b120=cp(0,1,e[0]),cp(1,0,e[0]); b021,b012=cp(1,2,e[1]),cp(2,1,e[1]); b102,b201=cp(2,0,e[2]),cp(0,2,e[2]); Ee=(b210+b120+b021+b012+b102+b201)/6; V=p.mean(0); b111=Ee+(Ee-V)/2
        w,u,v_=uv[:,0:1],uv[:,1:2],uv[:,2:3]; q=p[0]*w**3+p[1]*u**3+p[2]*v_**3+3*(b210*w*w*u+b120*w*u*u+b201*w*w*v_+b021*u*u*v_+b102*w*v_*v_+b012*u*v_*v_)+6*b111*w*u*v_
        nn=uv@m; nn/=np.linalg.norm(nn,axis=1,keepdims=True); uu=uv@U[v]; r=[]
        for k in range(len(q)):
            kk=(key(q[k]),tuple(np.round(nn[k]*60).astype(int)),tuple(np.round(uu[k]*8192).astype(int)))
            if kk not in map_: map_[kk]=len(VP); VP.append(q[k]); VN.append(nn[k]); VU.append(uu[k])
            r.append(map_[kk])
        for a,b,c_ in tri:
            if len({r[a],r[b],r[c_]})==3: VI.append((r[a],r[b],r[c_]))
    return [np.array(VP),np.array(VN),np.array(VU),np.array(VI)]
# ---------- added parts: conformal tanks, second crew station, weapons, wheel-well doors
def grid(Q,uvrect):   # Q[a,b,3] quad grid -> mesh with smooth normals
    a,b=Q.shape[:2]; du=np.gradient(Q,axis=0); dv=np.gradient(Q,axis=1); n=np.cross(du,dv); n/=np.linalg.norm(n,axis=2,keepdims=True)+1e-9; u0,v0,u1,v1=uvrect; uu=np.stack(np.meshgrid(np.linspace(v0,v1,a),np.linspace(u0,u1,b),indexing='ij')[::-1],-1); i=np.arange(a*b).reshape(a,b); f=np.concatenate([np.stack([i[:-1,:-1],i[1:,:-1],i[:-1,1:]],-1).reshape(-1,3),np.stack([i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,3)]); return [Q.reshape(-1,3),n.reshape(-1,3),uu.reshape(-1,2),f]
def rev(prof,rect,m=16,cx=(0,0,0),flat=1.): t=np.linspace(0,2*np.pi,m+1); return grid(np.array([[(np.cos(a)*r+cx[0],np.sin(a)*r*flat+cx[1],z_+cx[2]) for a in t] for z_,r in prof]),rect)
def box(cx,s,rect):
    V=[];Nn=[];F=[];Uu=[]
    for ax in range(3):
        for sg in(-1,1):
            u=np.eye(3)[(ax+1)%3];v=np.eye(3)[(ax+2)%3];n=np.eye(3)[ax]*sg; q=[n+(-u-v),n+(u-v),n+(u+v),n+(-u+v)]; k=len(V); V+=[np.array(cx)+a*np.array(s)/2 for a in q]; Nn+=[n]*4; Uu+=[((rect[0]+rect[2])/2,(rect[1]+rect[3])/2)]*4; F+=[(k,k+1,k+2),(k,k+2,k+3)] if sg>0 else [(k,k+2,k+1),(k,k+3,k+2)]
    return [np.array(V,float),np.array(Nn,float),np.array(Uu,float),np.array(F)]
def merge(l): out=[[],[],[],[]]; k=0; [ (out[0].append(a[0]),out[1].append(a[1]),out[2].append(a[2]),out[3].append(a[3]+sum(len(q) for q in out[0][:-1]))) for a in l]; return [np.concatenate(q) for q in out]
def mirror(m): return [m[0]*[-1,1,1],m[1]*[-1,1,1],m[2],m[3][:,::-1]]
def fixn(m):  # make winding agree with normals
    f=np.cross(m[0][m[3][:,1]]-m[0][m[3][:,0]],m[0][m[3][:,2]]-m[0][m[3][:,0]]); w=(f*m[1][m[3]].mean(1)).sum(1)<0; m[3][w]=m[3][w][:,::-1]; return m
A4=lambda x,y,w,h:(x,y,x+w,y+h)      # free atlas space is added on the right: final atlas is 5/4 wide -> everything rescaled below
R_CFT=[A4(1.01,.01,.23,.48),A4(1.01,.51,.23,.48)]; R_WHITE=(1.245,.02,1.248,.05); R_DARKG=(1.245,.10,1.248,.13); R_HELM=(1.245,.18,1.248,.21); R_GREEN=(1.245,.26,1.248,.29); R_SKIN=(1.245,.34,1.248,.37)
def cft(rect):
    Q=[]; zz=np.linspace(-2.75,5.3,34)
    for z_ in zz:
        t=(z_+2.75)/8.05; f=np.clip(t/.20,0,1); f=np.sin(f*np.pi/2)**.95; g=np.clip((1-t)/.30,0,1); g=np.sin(g*np.pi/2)**.85; w=.60*f*g+.03; hh=(.03+.57*f)*(.45+.55*g); yc=-.13-.10*(1-g)-.10*(1-f); xi=1.36-.10*(1-g)+.05*f; r=[]
        for a in np.linspace(np.pi/2+.9,-np.pi/2-.9,19): e=2.6; ca,sa=np.cos(a),np.sin(a); r.append((xi+w*np.sign(ca)*abs(ca)**(2/e)*(1 if ca>0 else .35/max(w,.35)),yc+hh*np.sign(sa)*abs(sa)**(2/e)*(1 if sa>0 else 1.05),z_))
        Q.append(r)
    return fixn(grid(np.array(Q)[:, ::1],rect))
wells=[]; cR=cft(R_CFT[0]); cL=mirror(cft(R_CFT[1]))
def missile(x,y,z_,L=3.66,r=.09,tint=R_WHITE):
    q=[(0,.004),(.06,.03),(.18,.062),(.34,.084),(.5,1*r),(L-.02,r),(L,.05)]; m=[rev([(a+z_-L/2,b) for a,b in q],tint,10,(x,y,0))]
    for zf,sp,ch in (((.17*L,.085,.17),(.94*L,.11,.26)) if r<.07 else ((.42*L,.13,.36),(.94*L,.12,.26))):
        for a in (.785,2.356,3.927,5.498): ca,sa=np.cos(a),np.sin(a); z1=z_-L/2+zf; tri=np.array([(x+ca*r,y+sa*r,z1-ch/2),(x+ca*(r+sp),y+sa*(r+sp),z1+ch*.1),(x+ca*(r+sp),y+sa*(r+sp),z1+ch*.32),(x+ca*r,y+sa*r,z1+ch/2)]); nn=np.array([-sa,ca,0]); mm=((tint[0]+tint[2])/2,(tint[1]+tint[3])/2); m+=[[tri,np.tile(nn*sg,(4,1)),np.tile(mm,(4,1)),np.array([(0,1,2),(0,2,3)] if sg>0 else [(0,2,1),(0,3,2)])] for sg in(1,-1)]
    return m
st=[]; WY=.02
for sd in(-1,1):
    for dx,L_,r_ in ((-.42,3.3,.058),(.42,4.05,.078)): x=sd*(3.05+dx); st+=missile(x,-.42,.55,L_,r_); st+=[box((x-np.sign(dx)*.0,-.42+r_+.05,.55),(.07,.09,2.2),R_DARKG)]
    for q in range(3): st+=[rev([(-1.55+a+q*2.35,b) for a,b in ((0,.01),(.25,.1),(.6,.165),(1.35,.165),(1.75,.09),(2.0,.09))],R_GREEN,12,(sd*1.72,-.98,0)),box((sd*1.72,-.80,-.5+q*2.35),(.1,.2,.7),R_DARKG)]; [st.append(box((sd*1.72,-.98,.27+q*2.35),s_,R_DARKG)) for s_ in((.5,.02,.24),(.02,.5,.24))]
st+=[rev([(-3.2+a,b) for a,b in ((0,.05),(.12,.15),(.35,.19),(1.9,.19),(2.3,.1))],R_DARKG,14,(-.95,-1.05,0))]            # targeting pod on the left intake
store=fixn(merge([fixn(m) for m in st]))
# crew: two seats, helmets with dark visors
zs=-5.05; crew=[]
gp=conv(G)[0]; print('canopy',gp.min(0).round(2),gp.max(0).round(2))
np.savez('f15dbg.npz',P=P,c=c)
crewz=((-4.78,.70),(-3.34,.70))
for z_,y in crewz:
    crew+=[box((0,y-.12,z_+.30),(.42,.75,.12),R_DARKG),box((0,y+.33,z_+.30),(.30,.16,.2),R_DARKG),rev([(-.15,.01),(-.12,.085),(-.04,.135),(.05,.145),(.12,.11),(.16,.02)],R_HELM,12,(0,y+.24,z_+.06),1.08),box((0,y+.21,z_-.075),(.17,.1,.05),R_DARKG),box((0,y-.08,z_+.08),(.44,.34,.28),R_GREEN),box((0,y-.30,z_-.42),(.5,.12,.2),R_DARKG)]
crew=merge([fixn(m) for m in crew])
def door(x0,x1,z0,z1,yb,crown,rect,n=9):
    Q=np.array([[(x0+(x1-x0)*a,yb+crown*(abs(2*a-1)**2.2),z0+(z1-z0)*b) for a in np.linspace(0,1,n)] for b in np.linspace(0,1,8)]); m=grid(Q,rect); m[1]*=np.where(m[1][:,1:2]>0,-1,1); return m
R_D=[A4(1.01,.985,.05,.012),A4(1.07,.985,.05,.012)]
# flat doors over the open wheel wells
lp=P[np.unique(I[lid])]; doors=[]
for sel in (np.abs(lp[:,0])<.45,lp[:,0]>.45,lp[:,0]<-.45):
    q=lp[sel]; 
    if len(q): lo,hi=q.min(0),q.max(0); print('well',lo.round(2),hi.round(2)); doors.append((lo,hi))
json.dump([[a.tolist(),b.tolist()] for a,b in doors],open('wells.json','w'))
SX=1.25
R_D=[(1.02,.985,1.08,.998),(1.10,.985,1.16,.998)]
wells=[fixn(door(-.36,.36,-6.0,-3.15,-.845,.10,(1.243,.34,1.248,.37))),fixn(door(.42,1.32,.45,2.35,-1.07,.05,(1.243,.34,1.248,.37))),fixn(door(-1.32,-.42,.45,2.35,-1.07,.05,(1.243,.34,1.248,.37)))]
def fin(m): return [m[0],m[1],np.c_[m[2][:,0]/SX,m[2][:,1]],m[3]]
def b64(a): return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
def hinge(p,V):
    X=V[:,0];Y=V[:,1];Zz=V[:,2]; mm=lambda a:(a.min()+a.max())/2; s=1 if (X.min()+X.max())/2>0 else -1; xi=X.min() if s>0 else X.max(); w=X.max()-X.min()
    if p.startswith('elev'): r=V[np.abs(X-xi)<w*.15]; return dict(pivot=[xi,mm(r[:,1]),mm(r[:,2])],axis=[1,0,0])
    if p[:4]=='flap' or p[:3]=='ail': f=lambda r:r[r[:,2].argmin()]; a=f(V[np.abs(X-X.min())<w*.12]); b=f(V[np.abs(X-X.max())<w*.12]); v=b-a; return dict(pivot=a.tolist(),axis=(v/np.linalg.norm(v)).tolist())
    if p.startswith('rud'): h=Y.max()-Y.min(); f=lambda r:r[r[:,2].argmin()]; a=f(V[np.abs(Y-Y.min())<h*.12]); b=f(V[np.abs(Y-Y.max())<h*.12]); v=b-a; return dict(pivot=a.tolist(),axis=(v/np.linalg.norm(v)).tolist())
    if p.startswith('noz'): return dict(pivot=[mm(X),mm(Y),Zz.min()],axis=[1,0,0],exit=[mm(X),mm(Y),Zz.max()],size=[w,Y.max()-Y.min()])
    return dict(pivot=[0,0,0],axis=[1,0,0])
def pack(p,c_,m,h):
    V=(m[0]-np.array(h['pivot'])).astype(np.float32); n=np.zeros((len(V),4),np.int8); nn=m[1]/(np.linalg.norm(m[1],axis=1,keepdims=True)+1e-9); n[:,:3]=np.round(nn*127); u=np.round(np.clip(m[2],0,1)*65535).astype(np.uint16); wide=len(V)>65535; return dict(part=p,cls=c_,h={k:[float(q) for q in v] for k,v in h.items()},vc=len(V),ic=int(m[3].size),wide=wide,p=b64(V),n=b64(n),u=b64(u),i=b64(m[3].reshape(-1).astype(np.uint32 if wide else np.uint16)))
Gp,Gn=conv(G)
for ver,n in (('full',3),('lite',2)):
    out=[]; by=defaultdict(list)
    for p in np.unique(prt.astype(str)):
        for c_ in ('skin','dark','metal'):
            k=np.where(keep&(prt==p)&(cls==c_))[0]
            if len(k): by[p].append((c_,fin(pn(k,n if c_!='dark' else max(1,n-1)))))
    by['body'].append(('skin',fin(merge([cR,cL]+wells)))); by['body'].append(('store',fin(store))); by['body'].append(('dark',fin(crew)))
    by['body'].append(('glass',[Gp,Gn,G['U']%1.0,G['I']]))
    for p,l in by.items():
        h=hinge(p,np.concatenate([m[0] for _,m in l]))
        for q in ('skin','dark','metal','store','glass'):
            g=[m for c_,m in l if c_==q]
            if g: out.append(pack(p,q,merge(g),h))
    k=np.where(keep&(cls!='dark'))[0]; l1=fin(pn(k,1)); s_=fin(merge([cR,cL])); s_=[s_[0],s_[1],s_[2],s_[3][::1]]; out.append(pack('lod1','skin',merge([l1]),dict(pivot=[0,0,0],axis=[1,0,0]))); json.dump(out,open(f'out/f15sa.{ver}.json','w')); print(ver,[(q['part'],q['cls'],q['ic']//3,q['vc']) for q in out],sum(q['ic'] for q in out if q['part']!='lod1')//3)
pickle.dump(dict(P=P,N=N,U=U,I=I,keep=keep,cls=cls,prt=prt,cR=cR,cL=cL,wells=doors),open('f15mesh.pkl','wb'))
