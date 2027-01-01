# J-36: drops the landing gear, closes the wells, smooths the normals, lays out one mirrored half of the jet on a texture and paints it
import sys; sys.argv=['x','none','none']; exec(open('/home/claude/bake/b2.py').read().split("if __name__")[0]); exec(open('/home/claude/bake/cut.py').read().split("if __name__")[0]); import cv2; T_,U_=T,U
from cc import comps
R=pickle.load(open('out/j36.raw.pkl','rb')); m=R['body|skin']; L=comps(m); T=m['P'][m['I']]; n=L.max()+1
lo=np.full((n,3),1e9); hi=np.full((n,3),-1e9); [np.minimum.at(lo[:,k],L,T[...,k].min(1)) for k in range(3)]; [np.maximum.at(hi[:,k],L,T[...,k].max(1)) for k in range(3)]; ax0=np.where(lo[:,0]>0,lo[:,0],np.where(hi[:,0]<0,-hi[:,0],0)); ax1=np.maximum(-lo[:,0],hi[:,0])
gear=lo[:,1]<-.86
side=(ax0>2.0)&(ax1<3.95)&(lo[:,2]>-.45)&(hi[:,2]<4.1)                      # main wheel wells, their doors and door teeth
nose=(ax1<.66)&(lo[:,2]>-7.0)&(hi[:,2]<-4.1)&(hi[:,1]<.0)                    # nose wheel well
keep=~(gear|side|nose)[L]; print('kept',keep.sum(),'of',len(keep)); T=T[keep].astype(np.float64); L=L[keep]
# patches over the wells
def strip(sec,z0,z1,nz=6):
    o=[]; zs=np.linspace(z0,z1,nz+1)
    for a,b in zip(sec[:-1],sec[1:]):
        for p,q in zip(zs[:-1],zs[1:]): A,B,C,D_=(*a,p),(*b,p),(*b,q),(*a,q); o+=[[A,B,C],[A,C,D_]]
    return np.array(o,float)
S_=[(1.95,-.722),(2.44,-.722),(2.52,-.66),(3.06,.50),(3.12,.60)]; P_=strip(S_,-.02,3.20); P_=P_[:,::1]; f=np.cross(P_[:,1]-P_[:,0],P_[:,2]-P_[:,0]); P_[f[:,1]>0]=P_[f[:,1]>0][:,::-1]; Q_=P_*np.array([-1,1,1]); Q_=Q_[:,::-1]; N_s=strip([(-.62,-.715),(.62,-.715)],-6.7,-4.1); f=np.cross(N_s[:,1]-N_s[:,0],N_s[:,2]-N_s[:,0]); N_s[f[:,1]>0]=N_s[f[:,1]>0][:,::-1]
T=np.concatenate([T,P_,Q_,N_s]); L=np.r_[L,np.full(len(P_)*2+len(N_s),-1)]
# smooth normals, creased at 38 degrees
K=np.round(T.reshape(-1,3)/2e-3).astype(np.int64); _,w=np.unique(K,axis=0,return_inverse=True); w=w.ravel(); f=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); ar=np.linalg.norm(f,axis=1); good=ar>1e-9; fn=f/(ar[:,None]+1e-12); o=np.argsort(w,kind='stable'); st=np.r_[0,np.flatnonzero(np.diff(w[o]))+1,len(w)]; NN=np.zeros((len(w),3)); cs=np.cos(np.radians(38))
for a,b in zip(st[:-1],st[1:]):
    c=o[a:b]; t=c//3; G=fn[t]; D2=G@G.T>cs; NN[c]=(D2[...,None]*(G*ar[t][:,None])[None]).sum(1)
NN/=np.linalg.norm(NN,axis=1,keepdims=True)+1e-12; NN=NN.reshape(-1,3,3); T,NN,fn,L=T[good],NN[good],fn[good],L[good]; c=T.mean(1)
# ------------------------------------------------------------------ layout
SU=.965/23; SV=1/28.3; uz=lambda z:(z+11.5)*SU+.0175; ROW={'top':.15,'bot':12.75,'side':25.3}; TOPY=2.1
def uv(kind,P):
    if kind=='side': return np.stack([uz(P[...,2]),(ROW['side']+TOPY-P[...,1])*SV],-1)
    return np.stack([uz(P[...,2]),(ROW[kind]+np.abs(P[...,0]))*SV],-1)
SW={'dark':(.03,.225),'edge':(.11,.225)}; EX=(.03,.25,.26,.055)                  # exhaust: u0, v0, size in u and v
x,y,z=np.abs(c[:,0]),c[:,1],c[:,2]; up=fn[:,1]
deck=(z>5.0)&(x<2.5)&(((up>.25)&(y<.55))|((up<-.15)&(y>.55)))|((z>6)&(x<2.55)&(np.abs(up)<.5)&(y>-.1)&(y<.8)&((c[:,0]*fn[:,0])<0)&(x>1.9))
duct=((z>-2.75)&(z<2.5)&(x<1.05)&(y<1.65)&(fn[:,2]<-.25)&(y>.95)&(z<-1.2))|((z>-4.6)&(z<0)&(x>2.1)&(x<3.2)&(fn[:,2]<-.55))
OUT={}
def add(k,sel,U):
    o=OUT.setdefault(k,dict(P=[],N=[],U=[])); o['P'].append(T[sel]); o['N'].append(NN[sel]); o['U'].append(U)
add('body|metal',deck,np.stack([EX[0]+(T[deck][...,2]-5)/6.6*EX[2],EX[1]+np.abs(T[deck][...,0])/2.6*EX[3]],-1)); add('body|dark',duct,np.full((duct.sum(),3,2),0.)+np.array(SW['dark'])+.006)
rest=~(deck|duct); kind=np.where(np.abs(up)>.45,np.where(up>0,0,1),2); TRI=[]
for q,nm in enumerate(('top','bot','side')): s=rest&(kind==q); U=uv(nm,T[s]); add('body|skin',s,U); TRI.append(U)
g=R['body|glass']; gP=g['P'][g['I']]; gN=g['N'][g['I']]; OUT['body|glass']=dict(P=[gP],N=[gN],U=[np.full((len(gP),3,2),.34)])
M={k:dict(P=np.concatenate(o['P']).reshape(-1,3).astype(np.float32),N=np.concatenate(o['N']).reshape(-1,3).astype(np.float32),U=np.concatenate(o['U']).reshape(-1,2).astype(np.float32)) for k,o in OUT.items()}
for m in M.values(): m['I']=np.arange(len(m['P'])).reshape(-1,3)
# ------------------------------------------------------------------ paint
N=4096; K=np.zeros((N,N),np.uint8)
for q,U in enumerate(TRI):
    for u in U: p=np.round((u*N-.5)*16).astype(np.int32); cv2.fillConvexPoly(K,p,q+1,cv2.LINE_8,4); cv2.polylines(K,[p],True,q+1,1,cv2.LINE_8,4)
c3=lambda r,g,b:np.array([b,g,r],np.float32); al=np.zeros((N,N,3),np.float32); al[:]=c3(92,97,103)
def noise(sx,sy,seed,oct=3):
    o=np.zeros((N,N),np.float32); a=1.; q=0
    for i in range(oct): r=np.random.default_rng(seed+i).random((max(2,int(sy*2**i)),max(2,int(sx*2**i)))).astype(np.float32); o+=a*cv2.resize(r,(N,N),interpolation=cv2.INTER_CUBIC); q+=a; a*=.55
    return o/q
ln8=np.zeros((N,N),np.uint8); rv=np.zeros((N,N),np.float32); tone=np.ones((N,N),np.float32)
def px(kind,pts): return np.array([(uz(z),(ROW[kind]+(TOPY-v if kind=='side' else v))*SV) for z,v in pts])
def seam(kind,pts,w=2,rivet=True):
    q=px(kind,pts); cv2.polylines(ln8,[np.round((q*N-.5)*16).astype(np.int32)],False,255,w,cv2.LINE_AA,4)
    if rivet:
        for a,b in zip(q[:-1],q[1:]):
            L_=np.hypot(*(b-a))*N
            if L_<30: continue
            t=(b-a)*N/L_; n_=np.array([-t[1],t[0]])*7
            for s in np.arange(6,L_-5,9.):
                for sd in (-1,1): p=a*N+t*s+n_*sd; X,Y=int(p[0]),int(p[1]); rv[max(0,Y):Y+2,max(0,X):X+2]=1
def saw(z,v0,v1,t=.30,d=.13): n_=max(1,int(round(abs(v1-v0)/t))); vs=np.linspace(v0,v1,2*n_+1); return [(z+(d if i%2 else 0),v) for i,v in enumerate(vs)]
def door(kind,z0,z1,v0,v1,t=.30,d=.12,shade=None):
    a=saw(z0,v0,v1,t,-d); b=saw(z1,v0,v1,t,d); q=a+b[::-1]+[a[0]]; seam(kind,q)
    if shade: cv2.fillPoly(tone,[np.round(px(kind,a+b[::-1])*N).astype(np.int32)],shade)
# planform: leading edge runs (0,-11.5) (4.5,-1.7) (12.17,6.6), trailing edge (12.17,7.0) (2.6,10.6)
LE=lambda x:np.interp(x,[0,1.5,4.5,12.17],[-11.5,-8.0,-1.95,6.45]); TE=lambda x:np.interp(x,[2.6,12.17],[10.45,7.05])
for f_ in ('top','bot'):
    seam(f_,[(LE(x)+.62,x) for x in (1.1,1.5,3.0,4.5,7,10,11.9)]); seam(f_,[(TE(x)-.95,x) for x in (2.75,11.4)])           # edges and trailing surfaces
    for x in (2.8,5.0,7.1,9.1,11.0): seam(f_,[(TE(x)-.95,x),(TE(x),x)])
    for x in (3.5,5.9,8.4): seam(f_,[(LE(x)+.7,x),(TE(x)-1,x)],2)
    for a,b in ((3.2,10.8),(3.2,9.0)): seam(f_,[(6.2 if a==3.2 and b==10.8 else 2.9,a),(6.9 if b==10.8 else 4.0,b)],1)
    for z0,z1,a,b in ((1.0,2.6,3.9,5.0),(4.4,5.6,4.2,5.4),(5.9,7.0,6.5,7.7),(-.6,.5,3.5,4.1)): door(f_,z0,z1,a,b)
door('bot',-3.9,2.3,.10,1.10,shade=.965); door('bot',-3.3,1.3,1.35,2.15,shade=.965); door('bot',2.9,6.1,.10,.9); door('bot',-6.75,-4.2,0,.52,.26); door('bot',3.6,5.4,1.2,2.2); door('bot',6.8,8.6,.3,1.1); door('bot',6.8,8.6,1.4,2.2); door('bot',-.1,3.3,2.3,3.1,.3); door('bot',-8.9,-7.6,0,.5)
for z_ in (-9.6,-7.1,-4.05,-1.0,2.55,6.4,9.0): seam('bot',saw(z_,0,2.2 if z_>-4 else .9,.36,.12))
door('top',-1.5,.6,1.3,2.4); door('top',1.2,3.0,1.25,2.3); door('top',-4.4,-2.4,1.4,2.5); door('top',-7.0,-5.6,1.05,1.7); door('top',3.6,5.2,1.2,2.2); door('top',-.2,1.6,.1,.6); door('top',2.4,4.4,.1,.7); door('top',5.2,7.2,.1,.7); door('top',7.6,9.2,.15,.8); door('top',7.4,9.4,1.1,2.1)
for z_ in (-10.1,-9.05): seam('top',saw(z_,0,1.0,.3,.1))
for z_ in (-1.4,1.9,4.8,7.4,9.6): seam('top',saw(z_,0,2.4,.4,.14))
seam('top',[(-8.6,1.05),(-5.0,1.22),(-1.6,1.35)]); seam('top',[(-1.5,1.12),(4.8,1.15),(9.6,.92)])
seam('side',[(-10.8,.28),(-7,.36),(-4,.44)]); seam('side',[(-4,-.2),(2,-.2),(9,-.15)]); seam('side',[(-1.4,1.1),(4.8,1.1),(9.4,.75)])
for z0,z1,a,b in ((-9.4,-8.4,-.5,0),(-7.6,-6.5,-.55,0),(-3.4,-1.8,-.5,.2),(.1,3.1,-.6,.45),(4.0,5.8,-.5,.2),(6.4,7.8,-.5,.1),(.3,1.7,1.0,1.6),(3.0,4.4,1.0,1.6)): door('side',z0,z1,a,b,.3)
line=ln8.astype(np.float32)/255; solid=K>0; zz=(np.arange(N)/N-.0175)/SU-11.5; vv=np.arange(N)/N/SV
# a slightly lighter strip along the leading edge, darker radome, lighter trailing surfaces
Z,V=np.meshgrid(zz,vv); edge=np.zeros((N,N),np.float32); tr=np.zeros((N,N),np.float32)
for f_ in ('top','bot'):
    X=V-ROW[f_]; on=(X>-.1)&(X<12.4); edge=np.maximum(edge,on*(X>.9)*np.clip(1-(Z-LE(X)-.60)/.03,0,1)); tr=np.maximum(tr,on*(X>2.75)*np.clip((Z-TE(X)+.95)/.03,0,1))
al*=(1-.20*edge+.045*tr)[...,None]; rad=np.clip((-9.05-Z)/.04,0,1); al*=(1-.14*rad)[...,None]
streak=noise(24,300,11); big_=noise(9,16,21); mid=noise(70,120,31); fine=noise(420,640,41,2); w=(1+(big_-.5)*.15)*(1+(mid-.5)*.10)*(1+(fine-.5)*.05); g_=np.clip((streak-.56)/.2,0,1)*np.clip((big_-.42)/.25,0,1); w*=1-.09*g_
w*=1-.10*np.clip(cv2.GaussianBlur(line,(0,0),5)*2.2,0,1); hot=np.clip((Z-7.5)/2.5,0,1)*(((V-ROW['top'])<2.6)&(V<12.7)|(np.abs(V-ROW['bot']-1.2)<1.4)); w*=1-.16*hot*np.clip((mid-.35)*2.4,0,1)
al*=(w*tone)[...,None]; al*=(1-.27*line*solid-.13*rv*solid*(line<.2))[...,None]
def disc(kind,z_,v_,r_,col):   # low-visibility markings, one half of the jet, so nothing that reads left to right
    p=px(kind,[(z_,v_)])[0]*N; cv2.ellipse(al,(int(p[0]),int(p[1])),(int(r_*SU*N),int(r_*SV*N)),0,0,360,[float(q) for q in col],2,cv2.LINE_AA)
r2=np.random.default_rng(9)
for _ in range(260):
    kind=('top','bot','side')[r2.integers(3)]; z_=r2.uniform(-9,9.5); v_=r2.uniform(0,9) if kind!='side' else r2.uniform(-.6,1.2); p=px(kind,[(z_,v_)])[0]*N; X,Y=int(p[0]),int(p[1]); a,b=r2.integers(6,20),r2.integers(3,6)
    if Y>4 and Y+b+2<N and (K[Y-2:Y+b+2,X-2:X+a+2]>0).all(): al[Y:Y+b,X:X+a]=al[Y:Y+b,X:X+a]*.5+np.array(((158,162,162),(60,66,140),(160,166,166))[r2.integers(3)],np.float32)*.5
sw=np.zeros((N,N),bool)
def box(u0,v0,u1,v1): return np.s_[int(v0*N):int(v1*N),int(u0*N):int(u1*N)]
b_=box(SW['dark'][0]-.006,SW['dark'][1]-.006,SW['dark'][0]+.05,SW['dark'][1]+.02); al[b_]=c3(24,26,28); sw[b_]=1
e_=box(EX[0]-.006,EX[1]-.004,EX[0]+EX[2]+.006,EX[1]+EX[3]+.006); hh,ww=al[e_].shape[:2]; lon=np.linspace(0,1,ww)[None,:]; q=c3(104,97,90)*(1+.30*(noise(60,160,51)[:hh,:ww]-.5))[...,None]; q*=(.45+.55*np.clip((lon-.15)/.5,0,1))[...,None]; rib=((np.linspace(0,1,hh)*14)%1)[:,None]; q*=(1-.35*(np.abs(rib-.5)>.45))[...,None]
for s_ in (.35,.55,.72,.84,.93): q[:,int(s_*ww):int(s_*ww)+5]*=.6
q*=np.stack([1+.10*lon-.05,1+0*lon,1.06-.10*lon],-1); al[e_]=q; sw[e_]=1
from scipy import ndimage as ndi
i=ndi.distance_transform_edt(~(solid|sw),return_distances=False,return_indices=True); al=al[i[0],i[1]]
h=-line+rv*.25; h=cv2.GaussianBlur(np.where(solid,h,0).astype(np.float32),(0,0),.9); gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3); gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3); wob=cv2.GaussianBlur(noise(60,90,61),(0,0),3); wx,wy=cv2.Sobel(wob,cv2.CV_32F,1,0,ksize=5)*3,cv2.Sobel(wob,cv2.CV_32F,0,1,ksize=5)*3
nr=np.dstack([np.full((N,N),250,np.float32),np.clip(128+gy*26+wy,30,226),np.clip(128-gx*26-wx,30,226)]); ro=142+(mid-.5)*46+(fine-.5)*22-20*g_+18*edge; me=np.full((N,N),14,np.float32); ro[e_]=120; me[e_]=170; orm=np.dstack([me,np.clip(ro,60,230),np.full((N,N),255,np.float32)])
for nm,im in (('albedo',al),('normal',nr),('orm',orm)): cv2.imwrite(f'out/j36.{nm}.png',np.clip(im,0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,3])
# ------------------------------------------------------------------ control surfaces along the trailing edge
if 'nocut' not in sys.argv:
    try: carve(M,'flap',*flap(2.9,TE(2.9)-.95,7.1,TE(7.1)-.95,-.5,.7)); carve(M,'ail',*flap(7.1,TE(7.1)-.95,11.0,TE(11.0)-.95,-.5,.7))
    except Exception as e: print('carve',e)
pickle.dump(M,open('out/j36.cut.pkl','wb')); print({k:len(m['I']) for k,m in M.items()})
T,U=T_,U_; put('j36',M,{'budget':{'skin':34000,'dark':1500,'glass':900,'metal':2500}})
