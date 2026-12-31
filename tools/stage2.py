import numpy as np, cv2, json, heapq, numba as nb, time, pickle
from gen_height import fbm, grid, SIZE, route, shade, fill
from gen2 import ss, curve, near
from sites import *
from scipy import ndimage as ndi
t0=time.time(); f=np.load('stage1.npz'); h=f['h'].astype(np.float32); d=f['d']; fj=f['fj']; hard=f['hard']; n=2048; dx=SIZE/n; X,Z=grid(n); rng=np.random.default_rng(12)
log=lambda *a:print(round(time.time()-t0),*a,flush=True)
sun=np.array(SUN,float); sun/=np.linalg.norm(sun); I=lambda v:np.clip(np.round((np.asarray(v)/SIZE+.5)*(n-1)).astype(int),0,n-1)
# ---- coast: coves, cliffs, stacks and islands
cn=fbm(n,26,5,31)*430+fbm(n,90,4,32)*110; dd=np.minimum(d,fj*1.0); cd=dd+np.where(fj<d,.35,1)*cn*np.exp(-(dd/2600)**2)
isl=np.full((n,n),-1e9,np.float32)
for (x,z,a,b,r) in ((-23500,-4500,1500,800,.5),(-25800,8800,900,1500,-.3),(-21800,13800,520,420,0),(-20900,-10800,600,360,.8),(-27000,-15500,1300,700,.2),(-22300,2200,420,300,0),(-24200,19500,800,600,.6)):
    u=(X-x)*np.cos(r)+(Z-z)*np.sin(r); v=-(X-x)*np.sin(r)+(Z-z)*np.cos(r); isl=np.maximum(isl,(1-np.sqrt((u/a)**2+(v/b)**2))*min(a,b)+cn*.55)
cd=np.maximum(cd,isl); land=cd>0
cliff=np.clip(ss(-.35,.5,fbm(n,9,3,34))+(fj<2500)*1.0+(isl>-300)*.8,0,1); ch=(26+48*np.clip(fbm(n,30,4,35)*.5+.6,0,1.6))*cliff
fw=(fj<4000)*np.clip(1.1+fbm(n,22,4,36)*.55,.25,2.2)*230                                              # fjord walls go straight into the water
h=np.where(land,np.where(cd<2200,np.minimum(h,np.where(cd<2200,cd*.012+ss(0,2200,cd)*h,h)),h),h); h=np.where(land&(isl>0),np.clip(isl,0,700)*.10,h)
h=np.where(land,np.maximum(h,ch*ss(4,75,cd)*(1-ss(500,2600,cd)*.85)+cn*.004),h); h=np.where(land&(fj<4000),np.maximum(h,np.minimum(fw,cd*1.35)),h)
depth=-(1.5+ss(0,700,-cd)*14+ss(500,3200,-cd)*110)-ss(0,220,-cd)*(cliff*9); st=np.zeros((n,n),np.float32); cand=np.argwhere((cd<-60)&(cd>-420)&(cliff>.75)&(fj>-150))
for i,j in cand[rng.choice(len(cand),70)]:
    r=rng.uniform(26,62); y0,y1,x0,x1=max(0,i-6),i+7,max(0,j-6),j+7; D=np.hypot(X[y0:y1,x0:x1]-X[i,j],Z[y0:y1,x0:x1]-Z[i,j]); st[y0:y1,x0:x1]=np.maximum(st[y0:y1,x0:x1],rng.uniform(24,85)*np.clip(1.25-(D/r)**2,0,1)**.5)
h=np.where(land,np.maximum(h,.4),depth); h=np.where((st>3),np.maximum(h,st),h).astype(np.float32); cd=np.where(st>3,np.maximum(cd,20),cd).astype(np.float32)
h=np.where((cd>0)&(cd<46),np.minimum(h,.35+ss(24,46,cd)*np.clip(h,0,9)),h).astype(np.float32)             # a narrow shelf at the waterline, so the shore is drawn smoothly and not along grid triangles
# ---- broken, layered rock on the steep ground
sl=cv2.GaussianBlur(np.hypot(*np.gradient(h,dx)),(0,0),1.8); crag=ss(.42,1.05,sl)*(h>12)*ss(46,80,cd); rb=1-np.abs(np.tanh(fbm(n,420,4,91)*1.1)); rb2=1-np.abs(np.tanh(fbm(n,190,4,92))); h+=crag*((rb-.55)*32+(rb2-.55)*46); q=(h+fbm(n,20,4,93)*30)/95; fr=q-np.floor(q); h+=crag*(np.where(fr<.6,fr*.35,.21+(fr-.6)/.4*.79)-fr)*95*.45
# ---- level the sites, a few metres proud of the plain so streams go round them
flat=np.zeros((n,n),np.float32)
for s in SITES:
    r=np.hypot(X-s['x'],Z-s['z'])+fbm(n,60,3,s['seed'])*90; core=(r<s['r'])&(h>0); z0=float(np.clip(np.median(h[core]),9,None))+4; s['h']=round(z0,2); k=1-ss(s['r']*(1.0 if s['type']!='city' else .92)+60,s['r']*1.6+700,r)
    if s['type']=='city': k=np.where(h<=0,0,k*ss(0,260,cd))
    h=h*(1-k)+z0*k; flat=np.maximum(flat,k)
pads=[]
for (x,z) in PADS:
    i,j=int(I(z)),int(I(x)); win=h[i-26:i+27,j-26:j+27]; sw=cv2.GaussianBlur(np.hypot(*np.gradient(win,dx)),(0,0),4)+.3*(win<2); a,b=np.unravel_index(np.argmin(sw[6:-6,6:-6]),sw[6:-6,6:-6].shape); i+=a+6-26; j+=b+6-26; x=(j/(n-1)-.5)*SIZE; z=(i/(n-1)-.5)*SIZE
    r=np.hypot(X-x,Z-z); z0=float(np.median(h[r<200]))+3; k=1-ss(190,620,r); h=h*(1-k)+z0*k; pads.append(dict(x=round(float(x),1),z=round(float(z),1),h=round(float(z0),2)))
h=h.astype(np.float32); log('pads')
# ---- streams: route the finished relief, follow every channel that drains enough land
siteR=lambda x,z,m=1.:min(np.hypot(x-s['x'],z-s['z'])-s['r']*m for s in SITES); padR=lambda x,z:min(np.hypot(x-p['x'],z-p['z']) for p in pads)
base=(h<=0); base[:,-2:]|=(np.abs(Z[:,-2:]-13200)<900)|(np.abs(Z[:,-2:]+19500)<700)|(np.abs(Z[:,-2:]-1500)<500); hf=h.astype(np.float64); rq,_=curve(RIVER); Dr,_=near(X,Z,rq); hf-=(Dr<200)*ss(200,0,Dr)*0; fill(hf,base); rec,dist,st_,A=route(hf,base,dx)
# lakes: dam a stream where its valley floods well
N_=n*n
@nb.njit
def mark(rec,st_,m):
    for q in range(st_.size):
        k=st_[q]
        if rec[k]!=k and m[rec[k]]: m[k]=True
    return m
def up_(p): m=np.zeros(N_,bool); m[p]=True; return mark(rec,st_,m)
Ag=A.reshape(n,n); water=np.full((n,n),1e9,np.float32); wlev=np.zeros((n,n),np.float32); wdep=np.zeros((n,n),np.float32); lakes=[]; best=[]
cands=np.argwhere((Ag>6e6)&(Ag<9e8)&(h>8)&(X>-12500)); cands=cands[rng.choice(len(cands),min(520,len(cands)),replace=False)]
for i,j in cands:
    x,z=X[i,j],Z[i,j]
    if siteR(x,z,1.25)<500 or padR(x,z)<900 or Dr[i,j]<900 or abs(z)>29000 or x>29500: continue
    m=up_(i*n+j).reshape(n,n)
    for dh in (14,24,36,50):
        r=m&(hf<hf[i,j]+dh); lb,k=ndi.label(r); r=lb==lb[i,j]; a=r.sum()*dx*dx/1e6
        if a>1.1 and a<11: 
            yy,xx=np.nonzero(r); bad=min(np.hypot(xx.mean()-I(s['x']),yy.mean()-I(s['z']))*dx-s['r']*1.2-np.sqrt(a)*600 for s in SITES)
            if bad>0: best.append((min(a,7)/(8+dh)*(1.6 if h[i,j]>250 else 1),i,j,dh,a))
best.sort(reverse=True)
for sc,i,j,dh,a in best:
    if len(lakes)>=9: break
    if any(np.hypot(i-q[0],j-q[1])*dx<6500 for q in lakes): continue
    L=hf[i,j]+dh; m=up_(i*n+j).reshape(n,n); r=m&(hf<L); lb,k=ndi.label(r); r=lb==lb[i,j]
    if min(np.hypot(X[r]-s['x'],Z[r]-s['z']).min()-s['r']*1.12 for s in SITES)<0 or min(np.hypot(X[r]-p['x'],Z[r]-p['z']).min() for p in pads)<700: continue
    lakes.append((i,j)); D0=np.hypot(X-X[i,j],Z-Z[i,j]); dn=~m; h=np.where(dn&(D0<900),np.maximum(h,L+6+cn*.01-np.clip(D0-90,0,None)*.10),h)
    m=ndi.binary_dilation(m,iterations=12); lb,k=ndi.label(m&(h<L)); r=(lb==lb[r][0])&m&(D0<6000)
    near_=ndi.binary_dilation(r,iterations=5); g=np.hypot(*np.gradient(h,dx)); sd=np.where(near_,np.clip((h-L)/np.maximum(g,.03),-90,90),1e9); sd=np.where(near_&~m,np.maximum(sd,cv2.distanceTransform((~r).astype(np.uint8),cv2.DIST_L2,5)*dx-15),sd).astype(np.float32); sd=np.where(near_,cv2.GaussianBlur(np.clip(sd,-90,90),(0,0),1.1),sd)
    dp=np.clip(L-h,0,60); wa=sd<0; water=np.minimum(water,sd); wlev=np.where(near_&(sd<60),L,wlev); wdep=np.where(wa,np.maximum(dp,1),wdep); h=np.where(wa,L,np.where(near_,np.maximum(h,L+.7),h)).astype(np.float32); print('lake',round(X[i,j]),round(Z[i,j]),'level',round(L),'km2',round(a,1))
log('lakes',len(lakes))
hf=h.astype(np.float64); fill(hf,base); rec,dist,st_,A=route(hf,base,dx); Ag=A.reshape(n,n); T=8.5e6; ch_=(Ag>T)&(h>0); head=ch_.ravel().copy(); idx=np.nonzero(ch_)[0]*n+np.nonzero(ch_)[1]; head[rec[idx[rec[idx]!=idx]]]=False; heads=np.nonzero(head)[0]; heads=heads[np.argsort(-dist[heads]*0-hf.ravel()[heads])]; seen=np.zeros(N_,bool); rivers=[]
for k in heads:
    p=[k]; seen[k]=True
    while True:
        r=rec[p[-1]]
        if r==p[-1]: break
        p.append(r)
        if seen[r] or h.ravel()[r]<=0: break
        seen[r]=True
    if len(p)<14: continue
    p=np.array(p); q=np.stack([X.ravel()[p],Z.ravel()[p]],1).astype(float); w=np.clip(17*(A[p]/1e7)**.42,15,120); s_=min(4.,len(p)/8); qs=np.stack([ndi.gaussian_filter1d(q[:,c],s_,mode='nearest') for c in(0,1)],1); qs[0]=q[0]; qs[-1]=q[-1]; rivers.append((qs,w,hf.ravel()[p].copy(),False))
q,m_=curve(RIVER,30); w=40+100*ss(0,14000,m_); lv=np.array([h[int(I(z)),int(I(x))] for x,z in q]); rivers.append((q,w,lv,True)); log('rivers',len(rivers)); keep=[]
for q,w,lv,main in sorted(rivers,key=lambda r:(r[3],-r[1].max())):
    s=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(q,axis=0).T))]); 
    if s[-1]<400: continue
    u=np.arange(0,s[-1],15.); q=np.stack([np.interp(u,s,q[:,0]),np.interp(u,s,q[:,1])],1); w=np.interp(u,s,w); lv=np.interp(u,s,lv)
    mw=ndi.gaussian_filter1d(rng.standard_normal(len(u)),14,mode='nearest'); mw=mw/(mw.std()+1e-6)*np.clip(w*.55,8,40)*ss(0,300,u)*ss(0,300,u[-1]-u); t=np.gradient(q,axis=0); t/=np.linalg.norm(t,axis=1)[:,None]+1e-9
    if not main: q=q+np.stack([-t[:,1],t[:,0]],1)*mw[:,None]                                                       # meanders
    here=h[I(q[:,1]),I(q[:,0])]; lv=np.minimum(np.minimum.accumulate(np.minimum(lv,here+2)),here+3); lv=ndi.gaussian_filter1d(np.minimum.accumulate(lv),6,mode='nearest'); lv=np.maximum(np.minimum.accumulate(lv)-(4.5 if main else 1.2),.0); keep.append((q,w,lv,main))
    x0,x1,y0,y1=int(I(q[:,0].min()-900)),int(I(q[:,0].max()+900))+1,int(I(q[:,1].min()-900)),int(I(q[:,1].max()+900))+1; S_=np.s_[y0:y1,x0:x1]; D,i=near(X[S_],Z[S_],q); W=w[i]; L=lv[i]; e=D-W*.5; hh=h[S_]; inlake=water[S_]<0; city=(flat[S_]>.6)
    fp=np.where(city,1e9,L+1.0+np.clip(e,0,None)*.03+(np.clip(e,0,None)/(70+W*2.6))**2.1*34); hh=np.where(inlake,hh,np.minimum(hh,fp)); hh=np.where((e<110)&~inlake,np.maximum(hh,L+np.clip(e/20,0,1)*1.4),hh); wa=(e<0)&~inlake; hh=np.where(wa&(hh>-1),np.maximum(L,0),hh); h[S_]=np.where(hf[S_]*0+(cd[S_]>-30),hh,h[S_]); sd=np.where(inlake,water[S_],np.minimum(water[S_],np.where(e<120,e,1e9))); water[S_]=np.where(cd[S_]>-40,sd,water[S_]); wdep[S_]=np.where(wa,np.maximum(wdep[S_],np.clip(-e*.09+.5,.4,6)),wdep[S_])
rivers=keep; h=np.where((h<=0)&(cd>0)&(water>0),.4,h).astype(np.float32); log('carved')
sdf=np.minimum(np.where(np.abs(cd)<400,cd,np.sign(cd)*400),water).astype(np.float32); wdep=np.where(cd<=0,np.clip(-h,.3,60),wdep); isw=sdf<0
# ---- roads: cheapest route over the relief, bridges only where a river is narrow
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
m=768; hs=cv2.resize(h,(m,m),interpolation=cv2.INTER_AREA); sl=np.hypot(*np.gradient(hs,SIZE/m)); big=cv2.resize(((cd<=0)|ndi.binary_opening(isw,iterations=4)).astype(np.float32),(m,m),interpolation=cv2.INTER_AREA); sm_=cv2.resize(isw.astype(np.float32),(m,m),interpolation=cv2.INTER_AREA); cost=(1+(sl*15)**2+big*4000+sm_*45).astype(np.float64); idx=lambda x,z:int((z/SIZE+.5)*(m-1))*m+int((x/SIZE+.5)*(m-1)); roads=[]
nodes={s['id']:(s['x'],s['z']) for s in SITES}; links=[('marsa','salim'),('marsa','saqr'),('marsa','forge'),('forge','depot'),('forge','karn'),('karn','works'),('saqr','karn'),('salim','forge')]
def path(a,b,sg):
    p=dijk(cost,idx(*a),idx(*b))
    for k in p: cost.ravel()[k]=min(cost.ravel()[k],.35)
    q=np.array([((k%m)/(m-1)-.5,(k//m)/(m-1)-.5) for k in p])*SIZE; return ndi.gaussian_filter1d(q,sg,axis=0,mode='nearest').astype(np.float32)
for a,b in links: roads.append(path(nodes[a],nodes[b],3.6))
def spur(x,z):
    t=min(range(len(roads)),key=lambda r:np.hypot(*(roads[r]-(x,z)).T).min()); e=roads[t][np.argmin(np.hypot(*(roads[t]-(x,z)).T))]
    if idx(x,z)!=idx(*e):
        q=path((x,z),e,2.4); 
        if len(q)>5 and (cd[I(q[:,1]),I(q[:,0])]>-20).all(): roads.append(q)
for p in pads: spur(p['x'],p['z'])
# ---- villages on gentle ground near a road or a river
vil=[]; slf=cv2.GaussianBlur(np.hypot(*np.gradient(h,dx)),(0,0),6); c_=np.argwhere((slf<.075)&(h>4)&(h<650)&(flat<.02)&(sdf>150)&(sdf<390)|((slf<.06)&(h>4)&(h<500)&(flat<.02)&(sdf>150))); rng.shuffle(c_)
for i,j in c_[:60000]:
    x,z=float(X[i,j]),float(Z[i,j])
    if abs(x)>28500 or abs(z)>28500 or siteR(x,z,1)<1700 or padR(x,z)<1300 or any(np.hypot(x-v['x'],z-v['z'])<3300 for v in vil): continue
    vil.append(dict(x=round(x,1),z=round(z,1),r=float(rng.uniform(240,430)),ang=float(rng.uniform(0,3.14))))
    if len(vil)>=34: break
for v in vil: spur(v['x'],v['z'])
log('roads',len(roads),'villages',len(vil))
bridges=[]
for q in roads:
    s=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(q,axis=0).T))]); u=np.arange(0,s[-1],10.); p=np.stack([np.interp(u,s,q[:,0]),np.interp(u,s,q[:,1])],1); wv=sdf[I(p[:,1]),I(p[:,0])]<4; lb,k=ndi.label(wv)
    for c in range(1,k+1):
        e=np.nonzero(lb==c)[0]; a,b=p[max(0,e[0]-3)],p[min(len(p)-1,e[-1]+3)]; L=np.hypot(*(b-a)); mid=(a+b)/2
        if L<420 and cd[I(mid[1]),I(mid[0])]>-10 and all(np.hypot(mid[0]-o['x'],mid[1]-o['z'])>120 for o in bridges): bridges.append(dict(x=round(float(mid[0]),1),z=round(float(mid[1]),1),len=round(float(L+26),1),rot=round(float(np.arctan2(b[1]-a[1],b[0]-a[0])),4),y=round(float(max(h[I(a[1]),I(a[0])],h[I(b[1]),I(b[0])])+1.5),2)))
log('bridges',len(bridges))
np.savez('stage2.npz',h=h,cd=cd,flat=flat,area=np.log10(Ag).astype(np.float32),sdf=sdf,wdep=wdep.astype(np.float32),cliff=cliff.astype(np.float32),hard=hard)
json.dump(dict(size=SIZE,sites=SITES,pads=pads,roads=[r[::3].round().tolist() for r in roads],sun=sun.tolist(),villages=vil,bridges=bridges),open('layout.json','w')); pickle.dump((roads,rivers,len(links)),open('roads.pkl','wb'))
s=shade(h,dx,300,30); c=np.clip(h/2600,0,1)[...,None]; im=(s[...,None]*.85+.15)*((1-c)*np.array([90,150,110])+c*np.array([190,195,205])); im[isw]=(140,90,30); im=im.astype(np.uint8).copy(); P=lambda v:int((v/SIZE+.5)*n)
for r in roads: cv2.polylines(im,[np.stack([(r[:,0]/SIZE+.5)*n,(r[:,1]/SIZE+.5)*n],1).astype(np.int32)],False,(200,220,230),2)
for q in SITES: cv2.circle(im,(P(q['x']),P(q['z'])),int(q['r']/30),(0,0,255),3)
for q in vil: cv2.circle(im,(P(q['x']),P(q['z'])),11,(0,140,255),3)
for q in bridges: cv2.circle(im,(P(q['x']),P(q['z'])),5,(255,0,255),-1)
for q in pads: cv2.circle(im,(P(q['x']),P(q['z'])),9,(0,255,255),3)
cv2.imwrite('v2.png',cv2.resize(im,(1500,1500),interpolation=cv2.INTER_AREA)); log('done',h.max())
