import numpy as np, cv2, json, heapq, numba as nb, time
from gen_height import fbm, grid, SIZE, route, shade
from sites import *
from scipy import ndimage as ndi
t0=time.time(); f=np.load('stage1.npz'); h=f['h'].astype(np.float32); area=f['area']; sed=f['sed']; d=f['d']; dunes=f['dunes']; n=2048; dx=SIZE/n; X,Z=grid(n)
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
sun=np.array(SUN,float); sun/=np.linalg.norm(sun)
# ---- soften the artificial eastern rim
edge=ss(27500,30200,X); h=h*(1-edge)+cv2.GaussianBlur(np.minimum(h,900),(0,0),40)*edge
# ---- coast: bays, sandbars, reef shelf and deep water
cn=fbm(n,26,5,31)*520+fbm(n,90,4,32)*120; cd=d+cn*np.exp(-(d/2600)**2); land=cd>0
beach=np.where(land,np.minimum(h,cd*.012+np.clip(cd-250,0,None)*.05),0); h=np.where(land,np.where(cd<2200,np.minimum(h,beach+ss(0,2200,cd)*h),h),h)
reef=fbm(n,48,5,33); depth=-(1.2+ss(0,1500,-cd)*9+ss(1300,4200,-cd)*150)+np.clip(reef-.25,0,1.2)*9*ss(150,700,-cd)*(1-ss(2300,4200,-cd)); depth=np.minimum(depth,-.6)
isl=np.exp(-(((X+20500)/900)**2+((Z+3500)/520)**2))*1.6+np.exp(-(((X+22300)/600)**2+((Z-9800)/900)**2))*1.5+np.exp(-(((X+19800)/420)**2+((Z-16500)/380)**2))*1.35+reef*.16
depth=np.where(isl>1,np.minimum((isl-1)*30,14),np.maximum(depth,np.where(isl>.45,-(1-isl)*22-.6,-999))); h=np.where(land,np.maximum(h,.25),depth).astype(np.float32)
# ---- dunes: wind-aligned ridges with a steep lee side
w1=fbm(n,10,4,41)*300; w2=fbm(n,24,4,42)*90; ph=(X*.83+Z*.56+w1+w2)/560.0; fr=ph-np.floor(ph); prof=np.where(fr<.72,(fr/.72)**1.35,((1-fr)/.28)**.8); amp=np.clip(.55+fbm(n,22,4,43)*.5,.05,1.5)
ph2=(X*.7+Z*.72+w2*1.4)/150.0; fr2=ph2-np.floor(ph2); p2=np.where(fr2<.7,fr2/.7,(1-fr2)/.3); dn=dunes*ss(.15,.7,dunes); h+=dn*(prof*amp*58+p2*7*(.4+prof)); coastdune=ss(250,900,cd)*(1-ss(2500,4200,cd))*np.clip(fbm(n,9,3,44),0,1); h+=coastdune*prof*7
# ---- crags: broken ribs and ledges on the steep ground
sl=cv2.GaussianBlur(np.hypot(*np.gradient(h,dx)),(0,0),2.2); crag=ss(.22,.75,sl)*(h>25); rb=1-np.abs(np.tanh(fbm(n,420,4,91)*1.1)); rb2=1-np.abs(np.tanh(fbm(n,190,4,92)*1.0)); h+=crag*((rb-.55)*30+(rb2-.55)*44)
# ---- level the sites
flat=np.zeros((n,n),np.float32); info=[]
for s in SITES:
    r=np.hypot(X-s['x'],Z-s['z']); core=(r<s['r'])&(h>0); z0=float(np.clip(np.median(h[core]),7,None)); s['h']=round(z0,2); k=1-ss(s['r']+60,s['r']*1.75+500,r)
    if s['type']=='city': k=np.where(h<=0,0,k*ss(0,350,cd))
    h=h*(1-k)+z0*k; flat=np.maximum(flat,k)
pads=[]
for (x,z) in PADS:
    r=np.hypot(X-x,Z-z); i,j=int((z/SIZE+.5)*n),int((x/SIZE+.5)*n); win=h[i-22:i+23,j-22:j+23]; sl=cv2.GaussianBlur(np.hypot(*np.gradient(win,dx)),(0,0),4); a,b=np.unravel_index(np.argmin(sl[6:-6,6:-6]),sl[6:-6,6:-6].shape); i+=a+6-22; j+=b+6-22; x=(j/(n-1)-.5)*SIZE; z=(i/(n-1)-.5)*SIZE
    r=np.hypot(X-x,Z-z); z0=float(np.median(h[r<200])); k=1-ss(190,620,r); h=h*(1-k)+z0*k; pads.append(dict(x=round(float(x),1),z=round(float(z),1),h=round(float(z0),2)))
h=h.astype(np.float32); print('pads',pads,'t',round(time.time()-t0),flush=True)
# ---- roads: cheapest route over the relief
@nb.njit
def dijk(cost,s,g):
    n=cost.shape[0]; D=np.full((n,n),1e18); P=np.full(n*n,-1); q=[(0.0,s)]; D[s//n,s%n]=0
    while q:
        c,k=heapq.heappop(q)
        if k==g: break
        i=k//n;j=k%n
        if c>D[i,j]: continue
        for a in range(-1,2):
            for b in range(-1,2):
                y=i+a;x=j+b
                if 0<=y<n and 0<=x<n and (a or b):
                    e=c+(cost[y,x]+cost[i,j])*.5*(1.414 if a and b else 1.)
                    if e<D[y,x]: D[y,x]=e;P[y*n+x]=k;heapq.heappush(q,(e,y*n+x))
    r=[g]
    while r[-1]!=s: r.append(P[r[-1]])
    return r
m=512; hs=cv2.resize(h,(m,m),interpolation=cv2.INTER_AREA); sl=np.hypot(*np.gradient(hs,SIZE/m)); cost=(1+(sl*13)**2+(hs<2)*400).astype(np.float64); idx=lambda x,z:int((z/SIZE+.5)*(m-1))*m+int((x/SIZE+.5)*(m-1)); roads=[]
nodes={s['id']:(s['x'],s['z']) for s in SITES}; links=[('marsa','salim'),('marsa','saqr'),('marsa','forge'),('forge','depot'),('forge','karn'),('karn','works'),('saqr','karn')]
for a,b in links:
    p=dijk(cost,idx(*nodes[a]),idx(*nodes[b])); 
    for k in p: cost.ravel()[k]=min(cost.ravel()[k],.35)
    q=np.array([((k%m)/(m-1)-.5,(k//m)/(m-1)-.5) for k in p])*SIZE; q=ndi.gaussian_filter1d(q,3.2,axis=0,mode='nearest'); roads.append(q.astype(np.float32))
for i,(x,z) in enumerate([(p['x'],p['z']) for p in pads]):
    t=min(range(len(roads)),key=lambda r:np.hypot(*(roads[r]-(x,z)).T).min()); e=roads[t][np.argmin(np.hypot(*(roads[t]-(x,z)).T))]; p=dijk(cost,idx(x,z),idx(*e)); q=np.array([((k%m)/(m-1)-.5,(k//m)/(m-1)-.5) for k in p])*SIZE
    if len(q)>6: roads.append(ndi.gaussian_filter1d(q,2.4,axis=0,mode='nearest').astype(np.float32))
# ---- light: hard sun with a soft edge, plus sky occlusion
@nb.njit(parallel=True,fastmath=True)
def sunvis(h,dx,sx,sz,ty):
    n=h.shape[0]; o=np.ones((n,n),np.float32)
    for i in nb.prange(n):
        for j in range(n):
            z0=h[i,j]+1.0; v=1.0; t=1.2
            while t<360:
                x=j+sx*t;y=i+sz*t
                if x<0 or y<0 or x>=n-1 or y>=n-1: break
                a=int(y);b=int(x);u=x-b;w=y-a; q=h[a,b]*(1-u)*(1-w)+h[a,b+1]*u*(1-w)+h[a+1,b]*(1-u)*w+h[a+1,b+1]*u*w
                r=(z0+t*dx*ty-q)/(t*dx*.022+4.0)
                if r<v: v=r
                if v<=-1: break
                if z0+t*dx*ty>2650: break
                t*=1.012; t+=.35
            o[i,j]=max(0.,min(1.,v*.5+.5))
    return o
hz=np.hypot(sun[0],sun[2]); hl=np.maximum(h,0); vis=sunvis(hl,dx,sun[0]/hz,sun[2]/hz,sun[1]/hz); vis=cv2.GaussianBlur(vis,(0,0),.7)
ao=np.ones((n,n),np.float32)
for s_,k in ((3,20),(9,60),(27,170),(70,420)): ao*=np.clip(1-np.clip(cv2.GaussianBlur(hl,(0,0),s_)-hl,0,None)/k,.45,1)**.75
print('light',round(time.time()-t0),flush=True)
np.savez('stage2.npz',h=h,vis=vis,ao=ao,cd=cd.astype(np.float32),flat=flat,dn=dn.astype(np.float32),area=area,sed=sed)
json.dump(dict(size=SIZE,sites=SITES,pads=pads,roads=[r[::3].round().tolist() for r in roads],sun=sun.tolist()),open('layout.json','w')); import pickle; pickle.dump(roads,open('roads.pkl','wb'))
# ================= satellite colour, 4096
N=4096; up=lambda a:cv2.resize(a.astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC); H=up(h); H+=fbm(N,700,4,51)*2.2*ss(.05,.35,up(np.hypot(*np.gradient(h,dx)))); gy,gx=np.gradient(H,SIZE/N); S=np.hypot(gx,gy); CD=up(cd); A=up(area); DN=np.clip(up(dn),0,1); SED=cv2.GaussianBlur(up(sed),(0,0),2); XX,ZZ=grid(N)
curv=cv2.GaussianBlur(H,(0,0),2.2)-H; curv2=cv2.GaussianBlur(H,(0,0),9)-H; nz=[fbm(N,c,6,60+i) for i,c in enumerate((12,60,260,900))]
c=lambda *v:np.array(v,np.float32)/255; mix=lambda a,b,k:a*(1-k[...,None])+b*k[...,None]
rockA,rockB,rockC=c(104,82,68),c(142,116,94),c(78,66,62); strata=np.sin(H/17+nz[1]*2.4+nz[2]*.8)*.5+.5
rock=mix(np.broadcast_to(rockA,(N,N,3)),rockB,np.clip(.45+nz[0]*.28+(strata-.5)*.42+nz[2]*.12,0,1)); rock=mix(rock,rockC,ss(.3,1.1,nz[1]*.7+nz[0]*.6)*.75)
sandA,sandB,sandC=c(196,163,122),c(214,184,146),c(172,136,100); sand=mix(np.broadcast_to(sandA,(N,N,3)),sandB,np.clip(.5+nz[1]*.22+nz[3]*.05,0,1)); sand=mix(sand,sandC,np.clip(.25+nz[0]*.35,0,1)*.6)
col=mix(sand,rock,ss(.16,.46,S+(nz[2]*.045+nz[3]*.03)*ss(.05,.2,S))); scree=ss(.22,.4,S)*(1-ss(.5,.75,S)); col=mix(col,(sandC+rockB)/2,scree*.45)
wadi=ss(5.15,6.5,A+nz[2]*.12)*(1-ss(.18,.4,S))*(CD>200); col=mix(col,c(222,204,176),wadi*.72); col=mix(col,c(206,178,140),np.clip(SED*.05,0,.5)*(1-ss(.2,.4,S)))
harrat=ss(.55,1.0,fbm(N,7,6,71)+nz[1]*.25)*ss(9000,14000,XX)*(1-DN)*(1-ss(.5,.8,S)); col=mix(col,c(72,62,58)*(1+.12*nz[3][...,None]),harrat*.86)          # old lava fields
dun=mix(np.broadcast_to(c(205,146,92),(N,N,3)),c(226,176,122),np.clip(.5+gx*1.6+nz[2]*.12,0,1)); col=mix(col,dun,DN*ss(0,.5,DN))
veg=np.clip(ss(5.3,6.9,A)*.8+ss(.2,.9,nz[1])*.15,0,1)*(H<1500)*(1-DN)*(CD>300); spots=ss(.35,1.0,nz[3]+nz[2]*.5); col=mix(col,c(98,100,62),veg*spots*.75); high=ss(1500,2100,H)*ss(-.2,.6,nz[2])*(1-ss(.7,1.1,S)); col=mix(col,c(104,104,72),high*.5)   # juniper on the high ridges
sab=ss(.3,1.2,nz[1]+.4)*(CD>60)*(1-ss(500,1500,CD))*(H<7); col=mix(col,c(216,206,190),sab*.55)
col*=(1-np.clip(curv,-6,6)*.028-np.clip(curv2,-25,25)*.0065)[...,None]; col*=(1+nz[3]*.022+nz[2]*.018)[...,None]
# sea floor seen through clear water; the shader adds the water on top
dep=np.clip(-H,0,60); bed=mix(np.broadcast_to(c(214,206,176),(N,N,3)),c(92,98,70),ss(.1,.9,nz[2]+nz[1]*.5)*.8); col=np.where((H<0)[...,None],bed,col); col=mix(col,c(226,206,170),(ss(0,20,CD)*(1-ss(70,170,CD)))*(H>0)*.8)
im=np.clip(col,0,1).astype(np.float32); px=lambda x:(x/SIZE+.5)*(N-1); rr=np.random.default_rng(4)
# centre-pivot farms and plots
def flatok(x,z,r):
    i,j=int(px(z)),int(px(x)); q=int(r/SIZE*N)+1; w=S[i-q:i+q,j-q:j+q]; return w.size and w.max()<.07 and H[i,j]>4 and all(np.hypot(x-s['x'],z-s['z'])>s['r']+r+500 for s in SITES)
cent=[(-7600,-3500),(-9800,-9500),(-8200,20500),(17500,3500),(9200,-9800),(14500,8500),(-10800,24500),(12800,-21000)]; k=0
for cx,cz in cent:
    for a in range(-4,5):
        for b in range(-4,5):
            x=cx+a*840+rr.normal()*20; z=cz+b*840+rr.normal()*20; r=rr.choice([395,395,395,300])
            if rr.random()<.55-.04*(a*a+b*b)**.5 and flatok(x,z,r):
                g=c(*[(74,98,48),(96,112,58),(134,128,76),(158,134,92),(62,84,44)][rr.integers(5)])*rr.uniform(.85,1.12); ctr=(int(px(x)*16),int(px(z)*16)); R=int(r/SIZE*N*16); mk=np.zeros((N,N),np.uint8) if False else None
                y0,y1,x0,x1=int(px(z-r-40)),int(px(z+r+40)),int(px(x-r-40)),int(px(x+r+40)); yy,xx=np.mgrid[y0:y1,x0:x1]; ds=np.hypot(xx-px(x),yy-px(z))*SIZE/N; an=np.arctan2(yy-px(z),xx-px(x)); al=np.clip((r-ds)/14,0,1)*.9; sec=(np.sin(ds/26)*.05+(an>rr.uniform(-3,3))*.1); im[y0:y1,x0:x1]=im[y0:y1,x0:x1]*(1-al[...,None])+(g*(1+sec[...,None]))*al[...,None]; k+=1
print('farms',k)
for w,cl in ((3.0,c(182,156,124)),(1.1,c(124,113,101))):
    for i,r in enumerate(roads):
        k_=np.ones(len(r),bool)
        for q in SITES: k_&=np.hypot(r[:,0]-q['x'],r[:,1]-q['z'])>dict(city=.86,base=.62,plant=.72)[q['type']]*q['r']
        r=r[k_]
        if len(r)<2: continue
        t=w*(1 if i<len(links) else .55); rm=np.zeros((N,N),np.uint8); cv2.polylines(rm,[np.stack([px(r[:,0])*16,px(r[:,1])*16],1).astype(np.int32)],False,255,max(1,int(round(t))),cv2.LINE_AA,4); ii=np.nonzero(rm); a_=(rm[ii]/255.)[:,None].astype(np.float32); im[ii]=im[ii]*(1-a_)+cl*a_
del rock,sand,col,dun,bed,nz,XX,ZZ,curv,curv2,A,SED,DN; import gc; gc.collect(); np.clip(im,0,1,out=im); im*=255; o=im.astype(np.uint8); del im; np.save('sat.npy',o); q=cv2.resize(o,(1500,1500),interpolation=cv2.INTER_AREA).astype(np.float32); L=cv2.resize(shade(h,dx,240,19)*vis*1.7+.32*ao,(1500,1500),interpolation=cv2.INTER_AREA)[...,None]; cv2.imwrite('v2.png',(q*np.clip(L,0,1.4)).clip(0,255).astype(np.uint8)[...,::-1]); print('done',round(time.time()-t0))
