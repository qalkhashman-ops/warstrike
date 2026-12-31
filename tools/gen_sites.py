# Cities, air bases, plants, villages and farms: street plans, ground maps with baked shadows, building and tree lists for the game.
import numpy as np, cv2, json, struct, os
from gen_height import fbm, SIZE
from sites import SITES
L=json.load(open('layout.json')); F=np.load('stage2.npz'); H=F['h']; SDF=F['sdf']; G3=np.load('stage3.npz'); WOOD=G3['wood']; FARM=G3['farm']; sat=np.load('sat8.npy',mmap_mode='r'); n=2048
sun=np.array(L['sun']); hz=np.hypot(sun[0],sun[2]); SH=(-sun[0]/hz/(sun[1]/hz),-sun[2]/hz/(sun[1]/hz))   # shadow offset per metre of height
def samp(a,x,z):
    fx=np.clip((x/SIZE+.5)*(n-1),0,n-1.001); fz=np.clip((z/SIZE+.5)*(n-1),0,n-1.001); i,j=int(fz),int(fx); u,v=fx-j,fz-i; return a[i,j]*(1-u)*(1-v)+a[i,j+1]*u*(1-v)+a[i+1,j]*(1-u)*v+a[i+1,j+1]*u*v
AQ=2048; ATL=np.zeros((4*AQ,4*AQ,4),np.uint8); STR=np.zeros((2048,2048,4),np.uint8); STR[...,0]=255; LAMPS=[]; PATHS=[]; B=[]; T=[]; TR=[]; GR=[dict(x=s['x'],z=s['z'],r=s['S']*.62) for s in SITES]
# building types: 0 villa 1 midrise 2 glass box 3 stone/pier tower 4 octagon 5 round 6 metal hall 7 tank 8 earth bunker 9 plain concrete 10 stack 11 mast 12 house with a pitched roof 13 barn 14 bridge 15 tapered tower 16 lit sign 17 container 18 stadium 19 roof clutter
AS=(96,96,95); PV=(150,147,140); GRASS=(96,112,58); LAWN=(84,106,50)
class Map:
    def __init__(s,site,res):
        s.s=site; s.res=res; s.S=site['S']; s.a=site['ang']; s.ca,s.sa=np.cos(s.a),np.sin(s.a); x0,z0=site['x']-s.S/2,site['z']-s.S/2; N=sat.shape[0]
        M=np.float32([[s.S/res/SIZE*N,0,(x0/SIZE+.5)*(N-1)],[0,s.S/res/SIZE*N,(z0/SIZE+.5)*(N-1)]]); s.im=cv2.warpAffine(np.asarray(sat),M,(res,res),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP).astype(np.float32)
        g=fbm(res,220,5,site['seed'])[...,None]; g2=fbm(res,40,4,site['seed']+1)[...,None]; s.im*=1+g*.05+g2*.03; s.im=np.clip(s.im,0,255).astype(np.uint8); s.sh=np.full((res,res),255,np.uint8); s.rng=np.random.default_rng(site['seed']); s.count=0; s.roofs=[]; s.g=SITES.index(site); s.trees=[]; s.rd=[]; s.lamps=[]; s.lots=[]; p=s.rng.uniform(0,6.28,4); s.wp=(150.,760.,p[0],55.,330.,p[1],150.,820.,p[2],50.,300.,p[3]) if site['type']=='city' else None
    def bend(s,u,v):
        if s.wp is None: return u,v,0.
        a,l,p,a2,l2,p2,b,m,q,b2,m2,q2=s.wp; u2=u+a*np.sin(v/l+p)+a2*np.sin(v/l2+p2); v2=v+b*np.sin(u/m+q)+b2*np.sin(u/m2+q2); return u2,v2,np.arctan(b/m*np.cos(u/m+q)+b2/m2*np.cos(u/m2+q2))
    def w(s,u,v): u,v,_=s.bend(u,v); return s.s['x']+u*s.ca-v*s.sa, s.s['z']+u*s.sa+v*s.ca
    def px(s,u,v): x,z=s.w(np.asarray(u,float),np.asarray(v,float)); return (x-s.s['x']+s.S/2)/s.S*s.res,(z-s.s['z']+s.S/2)/s.S*s.res
    def rect(s,u,v,w,d,rot=0): c,q=np.cos(rot),np.sin(rot); a=np.array([(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]); return u+a[:,0]*c-a[:,1]*q, v+a[:,0]*q+a[:,1]*c
    def poly(s,u,v,col,img=None,al=1.0):
        X,Y=s.px(u,v); p=np.stack([X*16,Y*16],1).round().astype(np.int32); t=s.im if img is None else img
        if al<1:
            x0,y0=np.maximum(p.min(0)//16-1,0); x1,y1=p.max(0)//16+2; o=t[y0:y1,x0:x1].copy()
            if not o.size: return
            cv2.fillConvexPoly(t,p,col,cv2.LINE_AA,4); t[y0:y1,x0:x1]=o*(1-al)+t[y0:y1,x0:x1]*al
        else: cv2.fillConvexPoly(t,p,col,cv2.LINE_AA,4)
    def fill(s,u,v,w,d,col,rot=0,al=1.0): s.poly(*s.rect(u,v,w,d,rot),col,None,al)
    def road(s,p,w,col=AS,mark=True,edge=(138,136,122),trees=0,lamp=True):
        P=np.array(p,float); l_=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(P,axis=0).T))]); k_=np.linspace(0,l_[-1],max(2,int(l_[-1]/22)+1)) if s.wp else l_; UU,VV=np.interp(k_,l_,P[:,0]),np.interp(k_,l_,P[:,1]); s.rd.append((UU,VV,w,lamp)); X,Y=s.px(UU,VV); q=[np.stack([X*16,Y*16],1).round().astype(np.int32)]; k=s.res/s.S
        cv2.polylines(s.im,q,False,edge,max(1,round((w+5)*k)),cv2.LINE_AA,4); cv2.polylines(s.im,q,False,col,max(1,round(w*k)),cv2.LINE_AA,4)
        if trees:
            for a,b in zip(P[:-1],P[1:]):
                l=np.hypot(*(b-a)); t=(b-a)/max(l,1)
                for e in np.arange(12,l-10,trees):
                    for sd in(-1,1):
                        if s.rng.random()<.62: s.tree(*(a+t*e+np.array([-t[1],t[0]])*sd*(w/2+4)),s.rng.uniform(7,12),1)
    def ok(s,u,v): x,z=s.w(u,v); return samp(SDF,x,z)>24 and samp(H,x,z)>1.5
    def tree(s,u,v,h,k): s.trees.append((u,v,h,k))
    def build(s,u,v,w,d,h,t,rot=0,tint=None,roof=True,base=0.0):
        if not s.ok(u,v): return False
        x,z=s.w(u,v); r=s.rng; tint=tint if tint is not None else r.integers(16); B.append((s.g,x-s.s['x'],z-s.s['z'],w,d,h,s.a+rot+float(s.bend(u,v)[2]),t,int(tint),base)); s.count+=1
        U,V=s.rect(u,v,w,d,rot); X,Y=s.px(U,V); k=s.res/s.S; hh=h*(1.3 if t in(12,13) else 1); ox,oy=SH[0]*(hh+base)*k,SH[1]*(hh+base)*k; b0=(SH[0]*base*k,SH[1]*base*k); pts=np.concatenate([np.stack([X+b0[0],Y+b0[1]],1),np.stack([X+ox,Y+oy],1)]).astype(np.float32); hull=cv2.convexHull(pts)[:,0]; cv2.fillConvexPoly(s.sh,(hull*16).round().astype(np.int32),0,cv2.LINE_AA,4)
        if roof: s.roofs.append((U,V,[(126,70,52),(96,92,90),(112,78,62),(82,80,82)][int(tint)%4] if t in(12,13) else [(140,138,132),(120,120,118),(156,152,144),(108,110,110)][int(tint)%4]))
        return True
    def street(s):
        # signed distance to the nearest street's centre line, its half width, distance to the nearest crossing, and the light of the lamps
        from scipy.spatial import cKDTree
        x,y,k=s.s['cell']; q=512*k; px=s.S/q; P=[];
        for i,(U,V,w,l) in enumerate(s.rd):
            if w<5: continue
            X,Z=s.w(U,V); d=np.concatenate([[0],np.cumsum(np.hypot(np.diff(X),np.diff(Z)))]); n_=max(2,int(d[-1]/2)+1); t=np.linspace(0,d[-1],n_); a,b=np.interp(t,d,X),np.interp(t,d,Z); ta,tb=np.gradient(a),np.gradient(b); m_=np.hypot(ta,tb)+1e-6; P.append(np.stack([a-s.s['x'],b-s.s['z'],ta/m_,tb/m_,np.full(n_,w/2),np.full(n_,i)],1))
            if l and w>=9:                                    # lamps
                gap=34 if w>=20 else 30; e=np.arange(gap*.5,d[-1],gap); sd=np.where(np.arange(len(e))%2,1,-1)
                for z_ in ((1,-1) if w>=20 else (0,)):
                    a_,b_=np.interp(e,t,a),np.interp(e,t,b); u_,v_=np.interp(e,t,ta/m_),np.interp(e,t,tb/m_); g_=(z_ if z_ else sd)*(w/2+1.2); s.lamps+= [(float(p),float(r_),8.5 if w>=20 else 6.5,0 if (i*7)%5 else 1) for p,r_ in zip(a_-s.s['x']-v_*g_,b_-s.s['z']+u_*g_)]
            if w>=9 and d[-1]>160: PATHS.append((np.stack([a,b],1),w,s.g))
        g=(np.arange(q)+.5)*px-s.S/2; gx,gz=np.meshgrid(g,g); D=np.full(q*q,99.); HWd=np.zeros(q*q); IX=np.full(q*q,99.)
        if P:
            P=np.concatenate(P); T_=cKDTree(P[:,:2]); dd,ii=T_.query(np.stack([gx.ravel(),gz.ravel()],1),distance_upper_bound=60); ok=ii<len(P); e=P[np.minimum(ii,len(P)-1)]; sg=(gx.ravel()-e[:,0])*-e[:,3]+(gz.ravel()-e[:,1])*e[:,2]; D=np.where(ok,np.where(sg<0,-dd,dd),99.); HWd=np.where(ok&(dd<e[:,4]+14),e[:,4],0) # the line halfway between two streets must not pass for a third one
            pr=T_.query_pairs(3.0,output_type='ndarray'); pr=pr[(P[pr[:,0],5]!=P[pr[:,1],5])&(np.abs(P[pr[:,0],2]*P[pr[:,1],2]+P[pr[:,0],3]*P[pr[:,1],3])<.8)]
            if len(pr): c=P[pr[:,0],:2]; dx,_=cKDTree(c).query(np.stack([gx.ravel(),gz.ravel()],1),distance_upper_bound=70); IX=np.minimum(dx,99)
        L_=np.zeros((q,q),np.float32)
        for (a,b,h,t) in s.lamps:
            i,j=int((b+s.S/2)/px),int((a+s.S/2)/px)
            if 0<=i<q and 0<=j<q: L_[i,j]+={0:1.,1:1.,5:2.2}.get(t,.25)
        for (u,v,w,d,c) in s.lots:                            # lit forecourts, shops and squares
            U,V=s.rect(u,v,w,d); X,Z=s.w(U,V); t=np.zeros((q,q),np.float32); cv2.fillConvexPoly(t,np.stack([(X-s.s['x']+s.S/2)/px*16,(Z-s.s['z']+s.S/2)/px*16],1).round().astype(np.int32),float(c),cv2.LINE_AA,4); L_+=t*.02
        L_=cv2.GaussianBlur(L_,(0,0),11/px)*2*np.pi*(11/px)**2*.62+cv2.GaussianBlur(L_,(0,0),46/px)*2*np.pi*(46/px)**2*.045
        S_=np.dstack([np.clip(D/26*127.5+127.5,0,255).reshape(q,q),np.clip(HWd*8,0,255).reshape(q,q),np.clip(IX*4,0,255).reshape(q,q),np.clip(L_*150,0,255)]); STR[y*512:(y+k)*512,x*512:(x+k)*512]=S_.astype(np.uint8); LAMPS.extend((s.g,a,b,h,t) for a,b,h,t in s.lamps)
    def finish(s):
        for U,V,c in s.roofs: s.poly(U,V,c); s.poly(U,V,255,s.sh)
        k=s.res/s.S; tm=np.zeros_like(s.sh)
        for U,V,_ in s.roofs: s.poly(U,V,255,tm)
        for (u,v,h,kd) in s.trees:
            if not s.ok(u,v): continue
            X,Y=s.px(u,v); X,Y=float(X),float(Y)
            if not(3<X<s.res-3 and 3<Y<s.res-3) or tm[int(Y),int(X)]>90: continue
            R=max(.8,h*.27*k);  cv2.ellipse(s.sh,(int((X+SH[0]*h*.5*k)*16),int((Y+SH[1]*h*.5*k)*16)),(int(h*.62/ (sun[1]/hz)*.5*k*16+R*8),int(R*16)),np.degrees(np.arctan2(SH[1],SH[0])),0,360,70,-1,cv2.LINE_AA,4); cv2.circle(s.im,(int(X*16),int(Y*16)),int(R*.9*16),(58,76,38),-1,cv2.LINE_AA,4); x,z=s.w(u,v); TR.append((s.g,x-s.s['x'],z-s.s['z'],h,kd))
        s.street(); x,y,k=s.s['cell']; q=AQ; e=ATL[y*q:(y+k)*q,x*q:(x+k)*q]; a=np.clip(s.im,0,255).astype(np.uint8); e[...,:3]=cv2.resize(a,(k*q,k*q),interpolation=cv2.INTER_AREA); sh=cv2.GaussianBlur(s.sh,(0,0),1.3); e[...,3]=cv2.resize(sh,(k*q,k*q),interpolation=cv2.INTER_AREA); print(s.s['id'],'buildings',s.count,'trees',len(s.trees),flush=True)
from city import city_
def city(site): city_(site,Map,globals())
def base(site):
    m=Map(site,AQ*site['cell'][2]); r=m.rng; site['ang']=m.a=1.52 if site['id']=='saqr' else .62; m.ca,m.sa=np.cos(m.a),np.sin(m.a); C=(146,144,138); K=(74,74,75); TX=(98,97,95)
    m.fill(0,60,4000,980,(100,116,60),0,.45); m.fill(0,-260,3700,64,K); m.fill(0,-20,3500,24,TX)
    for u in(-1700,-900,0,900,1700): m.fill(u,-140,24,260,TX)
    m.fill(-150,150,1500,250,C); m.fill(1150,140,620,220,C)
    for q in np.arange(-880,600,60.): m.fill(q,150,1.8,250,(124,122,116),0,.8)
    for q in np.arange(40,270,60.): m.fill(-150,q,1500,1.8,(124,122,116),0,.8)
    for i in range(9): m.build(-820+i*165,318,74,62,19,6,0,3)
    for q,(cu,cv_) in enumerate(((-1650,260),(-1650,520),(1750,300),(1750,560))):
        m.road([(cu-260,cv_-70),(cu+260,cv_-70)],18,TX,False)
        for i in range(5): m.fill(cu-220+i*110,cv_-25,30,70,C); m.build(cu-220+i*110,cv_+18,30,40,11,8,0,2)
    m.build(520,360,16,16,38,9,0,2); m.build(520,360,22,22,7,4,0,5,False,38); m.build(980,330,90,46,12,1); m.build(1130,340,60,40,9,1)
    for i in range(4):
        for j in range(5): m.build(700+j*72,470+i*52,50,14,7,0)
    for i in range(6): m.build(-1000+(i%3)*62,520+(i//3)*62,42,42,14,7,0,2)
    for i in range(10): m.build(1300+(i%5)*90,740+(i//5)*90,26,34,7,8,0,2)
    for i in range(14): m.build(-600+i*78,560,52,22,r.uniform(5,9),9 if i%3 else 12)
    m.road([(-2150,420),(2150,420)],10,TX,False); m.road([(-600,640),(500,640),(1300,680)],9,TX,False,trees=20); m.road([(0,420),(40,640),(-30,900),(60,1300),(-60,1800),(40,2450)],10,TX,False,trees=24)
    pr=[(-2150,-520),(2150,-520),(2200,900),(900,1060),(-900,1040),(-2200,900),(-2150,-520)]; m.road(pr,6,(128,126,104),False)
    for a,b in zip(pr[1:],pr[2:]):                                                      # tree belts outside the wire
        a,b=np.array(a,float),np.array(b,float); l=np.hypot(*(b-a)); t=(b-a)/l; nn=np.array([-t[1],t[0]])
        for e in np.arange(0,l,9):
            if r.random()<.75+.5*np.sin(e/170+a[0]): q=a+t*e-nn*r.uniform(24,95)*(1 if np.dot(-nn,a+t*l/2)>0 else -1); m.tree(*q,r.uniform(9,17),int(r.random()<.4))
    for _ in range(420): u,v=r.uniform(-1100,1300),r.uniform(430,1000); m.tree(u,v,r.uniform(7,13),int(r.random()<.6)) if fbmv(u,v,site['seed'])>.1 else None
    def lt(u,v,h,t): x,z=m.w(u,v); m.lamps.append((float(x-site['x']),float(z-site['z']),h,t))
    for u in np.arange(-1840,1841,40.): lt(u,-226,.6,2); lt(u,-294,.6,2)
    for q in np.arange(-290,-228,6.): lt(-1862,q,.6,4); lt(1862,q,.6,6)
    for k in range(1,16): lt(-1862-k*30,-260,1.2,2); lt(1862+k*30,-260,1.2,2)
    for u in np.arange(-1740,1741,38.): lt(u,-6,.5,7); lt(u,-34,.5,7)
    for u in np.arange(-900,1500,95.): lt(u,36,16.,5); lt(u,284,16.,5)
    lt(520,360,50.,3); m.lots.append((-150,150,1500,250,.7)); m.lots.append((1150,140,620,220,.7))
    m.finish()
_nz={}
def fbmv(u,v,s): 
    if s not in _nz: _nz[s]=fbm(256,14,4,s+50)
    return _nz[s][int(np.clip((v/5200+.5)*255,0,255)),int(np.clip((u/5200+.5)*255,0,255))]
def plant(site):
    m=Map(site,AQ); r=m.rng; C=(140,139,134); A=(88,88,87); sid=SITES.index(site)
    yy,xx=np.mgrid[0:AQ,0:AQ].astype(np.float32); q=np.hypot(xx-AQ/2,yy-AQ/2)/AQ*site['S']/930+fbm(AQ,8,4,site['seed']+3)*.13; k=np.clip((1-q)/.22,0,1)[...,None]*.5; m.im=np.ascontiguousarray((m.im*(1-k)+np.array((126,124,108))*k).astype(np.uint8)); m.fill(0,0,1560,1080,(130,128,116),0,.45)
    def tgt(kind,u,v,w,d,h,t,tint=3): 
        if m.build(u,v,w,d,h,t,0,tint): x,z=m.w(u,v); T.append(dict(site=site['id'],kind=kind,x=round(float(x),1),z=round(float(z),1),w=w,d=d,h=h,rot=round(float(m.a),4),b=len(B)-1))
    for u in(-780,-260,260,780): m.road([(u,-540),(u,540)],14,A,False)
    for v in(-540,-180,180,540): m.road([(-780,v),(780,v)],14,A,False)
    m.fill(-520,-360,480,320,C); tgt('factory',-600,-390,170,220,26,6); tgt('factory',-410,-390,130,200,21,6); m.build(-505,-300,18,18,34,7,0,1); [m.build(-505+q*34,-245,9,9,r.uniform(52,74),10,0,1) for q in range(3)]
    m.fill(0,-360,480,320,C); tgt('factory',-90,-370,190,150,24,6); tgt('powerplant',130,-370,120,90,30,9,2); [m.build(80+q*50,-270,10,10,78,10,0,1) for q in range(3)]
    for i in range(4): tgt('warehouse',300+i*125+55,-420,92,150,14,6,i)
    for i in range(3): m.build(360+i*125,-260,70,70,9,9)
    for i in range(8): 
        u,v=-690+(i%4)*110,-60+(i//4)*120; m.build(u,v,56,56,18,7,0,2); m.fill(u,v,84,84,(126,120,102),0,.35)
    x,z=m.w(-525,0); T.append(dict(site=site['id'],kind='fuel farm',x=round(float(x),1),z=round(float(z),1),w=330,d=180,h=18,rot=round(float(m.a),4),b=-1))
    m.fill(0,0,440,280,C,0,.6); m.build(-120,-40,90,40,16,1); m.build(40,-60,60,34,12,1); m.build(120,60,110,46,9,9); m.build(-90,80,80,50,8,9)
    for i in range(12): 
        u,v=340+(i%4)*120,-90+(i//4)*105; m.fill(u,v,74,74,(108,118,72),0,.8)
        if i in(1,6,8,11): tgt('depot',u,v,44,52,11,8,3)
        else: m.build(u,v,44,52,11,8,0,3)
    for i in range(2): tgt('bunker',-600+i*220,390,86,64,9,8,1)
    tgt('command bunker',-40,380,110,80,13,8,0)
    for i in range(3): tgt('warehouse',330+i*170,390,120,150,13,6,i+1)
    m.road([(-900,-650),(900,-650),(900,650),(-900,650),(-900,-650)],6,(126,124,102),False); m.road([(-900,0),(-1300,0)],12,A,False)
    for _ in range(1500):
        a=r.uniform(0,6.28); q=r.uniform(1.0,1.42); u,v=np.cos(a)*960*q,np.sin(a)*760*q
        if max(abs(u)/930,abs(v)/690)>1 and np.hypot(u,v)<1240 and fbmv(u*2,v*2,site['seed'])>-.15: m.tree(u,v,r.uniform(9,18),int(r.random()<.35))
    for _ in range(160): m.tree(r.choice([-260,260])+r.uniform(8,16)*r.choice([-1,1]),r.uniform(-520,520),r.uniform(6,9),1)
    for _ in range(46):
        u,v=r.uniform(-760,760),r.uniform(-520,520); x,z=m.w(u,v); m.lamps.append((float(x-site['x']),float(z-site['z']),14.,5))
    m.finish()
for s in SITES: dict(city=city,base=base,plant=plant)[s['type']](s)
# ---- villages and lone farms stand on the open map; the game takes their height from the terrain
r=np.random.default_rng(77); wild=0; PA=[]
def put(g,x,z,w,d,h,t,rot,tn=None):
    global wild
    if samp(SDF,x,z)<22 or samp(H,x,z)<2 or np.hypot(samp(H,x+15,z)-samp(H,x-15,z),samp(H,x,z+15)-samp(H,x,z-15))/30>.24: return False
    B.append((g,x-GR[g]['x'],z-GR[g]['z'],w,d,h,rot,t,int(r.integers(16) if tn is None else tn),0.)); wild+=1; return True
def tr(g,x,z,h,k):
    if samp(SDF,x,z)>8 and samp(H,x,z)>1.5: TR.append((g,x-GR[g]['x'],z-GR[g]['z'],h,k))
for v in L['villages']:
    g=len(GR); GR.append(dict(x=v['x'],z=v['z'],r=v['r']+120)); occ=[]
    for ln in range(int(r.integers(4,7))):
        a=v['ang']+(ln*1.57 if ln<4 else r.uniform(0,6.28))+r.normal(0,.12); p=np.array([v['x'],v['z']]) if ln<4 else np.array([v['x'],v['z']])+np.array([np.cos(a+1.4),np.sin(a+1.4)])*v['r']*.45; path=[p.copy()]; l=0
        while l<v['r']*r.uniform(.8,1.1): a+=r.normal(0,.10); p=p+np.array([np.cos(a),np.sin(a)])*21; l+=21; path.append(p.copy()); [(_h:=p+np.array([-np.sin(a),np.cos(a)])*sd*r.uniform(13,19),(occ.append(_h),put(g,_h[0],_h[1],r.uniform(8,11),r.uniform(10,16),float(r.choice([3.4,5.6,6])),12,a+(1.571 if r.random()<.5 else 0))) if r.random()<.72*(1-.45*l/v['r']) and all(np.hypot(*(_h-o))>17 for o in occ) else None,[tr(g,_h[0]+r.uniform(-22,22),_h[1]+r.uniform(-22,22),r.uniform(6,14),int(r.random()<.8)) for _ in range(3)]) for sd in(-1,1)]
        PA.append(np.array(path))
    c=np.array([v['x'],v['z']])+r.uniform(-30,30,2); put(g,c[0],c[1],10,24,9,12,v['ang'],1); put(g,c[0]+np.cos(v['ang']+1.571)*16,c[1]+np.sin(v['ang']+1.571)*16,6.5,6.5,22,12,v['ang'],3)
nchunk=10; cs=SIZE/nchunk; ch={}
for _ in range(9000):
    x,z=r.uniform(-28500,28500,2)
    if samp(FARM,x,z)<.6 or len(ch)>150 and False: continue
    if r.random()>.22 or min(np.hypot(x-s['x'],z-s['z'])-s['r'] for s in SITES)<200: continue
    k=(int((x+SIZE/2)//cs),int((z+SIZE/2)//cs))
    if k not in ch: ch[k]=len(GR); GR.append(dict(x=round(-SIZE/2+(k[0]+.5)*cs,1),z=round(-SIZE/2+(k[1]+.5)*cs,1),r=round(cs*.75,1)))
    g=ch[k]; a=r.uniform(0,3.14); c,s=np.cos(a),np.sin(a)
    if put(g,x,z,9,14,5.8,12,a): put(g,x+c*26,z+s*26,13,28,6,13,a+1.571); r.random()<.6 and put(g,x+c*8-s*30,z+s*8+c*30,12,22,5,13,a); [tr(g,x+r.uniform(-48,48),z+r.uniform(-48,48),r.uniform(8,16),int(r.random()<.75)) for _ in range(9)]
for b in L['bridges']:
    g=min(range(len(GR)),key=lambda i:max(abs(GR[i]['x']-b['x']),abs(GR[i]['z']-b['z']))); 
    if max(abs(GR[g]['x']-b['x']),abs(GR[g]['z']-b['z']))>3200: g=len(GR); GR.append(dict(x=b['x'],z=b['z'],r=400))
    B.append((g,b['x']-GR[g]['x'],b['z']-GR[g]['z'],b['len'],13,2.2,b['rot'],14,0,b['y']))
print('wild buildings',wild,'groups',len(GR),'all trees',len(TR)); assert len(GR)<255
# lanes of the villages go into the satellite picture
sat=np.load('sat8.npy'); N=len(sat); o=np.zeros((N,N),np.uint8); cv2.polylines(o,[np.stack([(p[:,0]/SIZE+.5)*(N-1)*16,(p[:,1]/SIZE+.5)*(N-1)*16],1).astype(np.int32) for p in PA],False,255,N//4096,cv2.LINE_AA,4); ii=np.nonzero(o); a_=(o[ii]/255.)[:,None]*.75; sat[ii]=sat[ii]*(1-a_)+np.array((126,122,112))*a_; np.save('sat2.npy',sat); del o,ii
S2=[dict(id=s['id'],name=s['name'],type=s['type'],team=s['team'],x=s['x'],z=s['z'],r=s['r'],h=next(q for q in L['sites'] if q['id']==s['id'])['h'],S=s['S'],cell=list(s['cell']),ang=round(float(s['ang']),4)) for s in SITES]
# how far up each building the shadow of its neighbours reaches, as a fraction of its height
A_=np.array([[q[0],q[1],q[2],q[3],q[4],q[5],q[9] if q[7]!=14 else 0] for q in B],float); ab=A_[:,0]; tn=sun[1]/hz; ab=np.where(np.array([q[7] in(16,19) for q in B]),-1,ab); dirx,dirz=sun[0]/hz,sun[2]/hz; FR=np.zeros(len(B))
for sid in np.unique(ab[ab>=0]):
    k=np.where(ab==sid)[0]; q=A_[k]; tall=q[(q[:,5]+q[:,6])>5.]
    if not len(tall): continue
    for n0 in range(0,len(k),400):
        rr=q[n0:n0+400]; dx=tall[None,:,1]-rr[:,None,1]; dz=tall[None,:,2]-rr[:,None,2]; al=dx*dirx+dz*dirz; la=np.abs(-dx*dirz+dz*dirx); hw=(tall[:,3]+tall[:,4])[None]*.28+(rr[:,3]+rr[:,4])[:,None]*.10; top=(tall[:,5]+tall[:,6])[None]-np.maximum(al-(tall[:,3]+tall[:,4])[None]*.25,0)*tn; ok_=(al>3)&(la<hw); top=np.where(ok_,top,0).max(1); FR[k[n0:n0+400]]=np.clip((top-rr[:,6])/np.maximum(rr[:,5],1),0,1)
b=bytearray(struct.pack('<I',len(B)))
for i_,q in enumerate(B): b+=struct.pack('<BBBBhhhhhhH',q[0],q[7],q[8],int(FR[i_]*255),int(q[1]*10),int(q[2]*10),int(q[3]*10),int(q[4]*10),int(q[5]*10),int(((q[6]+3.14159)%6.28318-3.14159)*5000),int(q[9]*10))
open('buildings.bin','wb').write(b)
TR.sort(key=lambda q:q[0]); b=bytearray(struct.pack('<I',len(TR)))
for q in TR: b+=struct.pack('<BBhh',q[0],min(255,int(q[3]*10))//2*2+int(q[4]),int(q[1]*10),int(q[2]*10))
open('trees.bin','wb').write(b)
for g in GR: g['x']=round(g['x'],1); g['z']=round(g['z'],1); g['r']=round(g['r'])
b=bytearray(struct.pack('<I',len(LAMPS)))
for g,a,c,h,t in LAMPS: b+=struct.pack('<BBhhH',g,t,int(a*10),int(c*10),int(h*10))
open('lamps.bin','wb').write(b); K_=64
import pickle
RD=pickle.load(open('roads.pkl','rb')) if os.path.exists('roads.pkl') else []; json_roads=L['roads']
for q in json_roads:                                          # the roads between the towns
    p=np.array(q['p'] if isinstance(q,dict) else q,float)[:,:2]; d=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(p,axis=0).T))]); 
    for a in np.arange(0,max(d[-1]-300,1),3700.):
        t=np.linspace(a,min(a+3700,d[-1]),400); PATHS.append((np.stack([np.interp(t,d,p[:,0]),np.interp(t,d,p[:,1])],1),11,255))
b=bytearray(struct.pack('<I',len(PATHS)))
for p,w,g in PATHS:
    d=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(p,axis=0).T))]); t=np.linspace(0,d[-1],K_); b+=struct.pack('<BBHf',g,int(w),0,d[-1]); b+=np.stack([np.interp(t,d,p[:,0]),np.interp(t,d,p[:,1])],1).astype('<f4').tobytes()
open('paths.bin','wb').write(b); np.save('street.npy',STR); print(len(LAMPS),'lamps',len(PATHS),'paths')
json.dump(dict(size=SIZE,sun=[round(v,5) for v in L['sun']],sites=S2,groups=GR,pads=L['pads'],targets=T,roads=L['roads']),open('world.json','w'),separators=(',',':')); np.save('atlas.npy',ATL); print(len(B),'buildings',len(T),'targets',len(TR),'trees')
v=ATL[:2*AQ,:2*AQ,:3].astype(np.float32)*(.38+.62*ATL[:2*AQ,:2*AQ,3:]/255.); cv2.imwrite('v4.png',cv2.resize(v[...,::-1],(1400,1400),interpolation=cv2.INTER_AREA)); cv2.imwrite('v4b.png',v[1500:2500,1500:2900,::-1]); cv2.imwrite('v4c.png',cv2.resize(STR[:1024,:1024,[3,0,2]],(900,900)))
