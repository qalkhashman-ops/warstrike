# The satellite picture again, at 7.5 m per texel, painted in strips so that it fits in memory. Same recipe as stage3.py.
# Land cover: woods, farmland, meadow, heath, rock, scree and snow, seen as a 15 m/texel satellite photo, plus baked light.
import numpy as np, cv2, json, pickle, time, gc, os, numba as nb
from gen_height import fbm, grid, SIZE, shade
from gen2 import ss, near
from scipy import ndimage as ndi
t0=time.time(); log=lambda *a:print(round(time.time()-t0),*a,flush=True)
F=np.load('stage2.npz'); L=json.load(open('layout.json')); roads,rivers,nl=pickle.load(open('roads.pkl','rb')); h=F['h']; cd=F['cd']; sdf=F['sdf']; flat=F['flat']; area=F['area']; n=2048; dx=SIZE/n; X,Z=grid(n); sun=np.array(L['sun']); SITES=L['sites']; rng=np.random.default_rng(5)
I=lambda v:np.clip(np.round((np.asarray(v)/SIZE+.5)*(n-1)).astype(int),0,n-1)
gy,gx=np.gradient(h,dx); S=np.hypot(gx,gy); Sm=cv2.GaussianBlur(S,(0,0),1.6); north=np.clip(-gy/np.maximum(S,.05)*-1,-1,1); nz=[fbm(n,c,6,160+i) for i,c in enumerate((9,40,150,520))]
near_s=np.full((n,n),1e9,np.float32)
for s in SITES: near_s=np.minimum(near_s,np.hypot(X-s['x'],Z-s['z'])-s['r']*dict(city=.88,base=.86,plant=.9)[s['type']])
near_s+=nz[1]*170+nz[2]*70
# ---- farmland: strips and blocks in regions that each have their own direction
fields=np.clip(1-ss(.055,.10,Sm),0,1)*(1-ss(520,760,h+nz[1]*90))*ss(60,200,cd)*ss(-60,90,near_s); fields*=ss(-.75,-.2,nz[0]+nz[1]*.35); farm=fields>.5
def patches(N):
    XX,ZZ=grid(N); wx,wz=XX+cv2.resize(fbm(1024,30,3,201)*150,(N,N)),ZZ+cv2.resize(fbm(1024,30,3,202)*150,(N,N)); r=np.random.default_rng(9); P=np.stack(np.meshgrid(np.arange(13),np.arange(13)),-1).reshape(-1,2); P=(P+.5+r.uniform(-.42,.42,P.shape))/13*SIZE-SIZE/2; from scipy.spatial import cKDTree; _,rg=cKDTree(P).query(np.stack([wx.ravel(),wz.ravel()],1).astype(np.float32),workers=-1); rg=rg.reshape(N,N); ang=r.uniform(0,3.14,len(P))[rg].astype(np.float32); c,s=np.cos(ang),np.sin(ang); u,v=wx*c+wz*s,-wx*s+wz*c
    U=u/430; i=np.floor(U).astype(np.int32); hs=lambda a,b,k:np.modf(np.abs(np.sin(a*12.9898+b*78.233+rg*3.71+k)*43758.5453))[0].astype(np.float32); V=(v+hs(i,0,1)*600)/(150+260*hs(i,0,2)); j=np.floor(V).astype(np.int32); e=np.minimum(np.minimum(U-i,1-U+i)*430,np.minimum(V-j,1-V+j)*280); return hs(i,j,5),hs(i,j,9),e.astype(np.float32),u.astype(np.float32),v.astype(np.float32),hs(i,j,13)
kind,k2,edge,_,_,k3=patches(n)
# ---- woods
wood=ss(.10,.24,Sm)*.95+ss(.25,1.1,nz[1]+nz[2]*.45)*.9; wood=np.maximum(wood,ss(.86,.93,k3)*farm); wood*=1-farm*(k3<.86); river=ss(8,30,sdf)*(1-ss(45,110+nz[2]*60,sdf))*(cd>250)*ss(-.6,.4,nz[2]); hedge=farm*(edge<17)*ss(.45,.6,k2); wood=np.maximum(wood,river*.9); nohedge=wood.copy(); wood=np.clip(np.maximum(wood,cv2.GaussianBlur(hedge,(0,0),.6)*1.1),0,1)
tl=1480+nz[1]*170+nz[2]*80; wood*=1-ss(tl-120,tl+90,h); wood*=1-ss(.95,1.35,S); wood*=ss(6,40,sdf)*ss(40,220,cd+nz[2]*60); wood*=1-.8*ss(.9,1.5,nz[2]+nz[1]*.4)*(Sm>.1)                                                                                            # clearings
wood*=ss(-40,120,near_s); rm=np.zeros((n,n),np.uint8)
for k,r in enumerate(roads): cv2.polylines(rm,[np.stack([(r[:,0]/SIZE+.5)*(n-1)*16,(r[:,1]/SIZE+.5)*(n-1)*16],1).round().astype(np.int32)],False,255,1,cv2.LINE_AA,4)
wood*=1-cv2.GaussianBlur(rm.astype(np.float32)/255,(0,0),.7)*1.4; wood=np.clip(wood,0,1)
for v in L['villages']: r=np.hypot(X-v['x'],Z-v['z']); wood*=1-.93*ss(v['r']*1.15,v['r']*.75,r); fields*=1-ss(v['r']*1.1,v['r']*.8,r)
for p in L['pads']: r=np.hypot(X-p['x'],Z-p['z']); wood*=ss(230,420,r+nz[3]*40)
wood=np.clip(wood,0,1).astype(np.float32); woodc=np.minimum(wood,np.where(nohedge<.3,nohedge,1)).astype(np.float32); con=np.clip(ss(300,900,h+nz[1]*170)+ss(.4,1.1,nz[0])*.6,0,1).astype(np.float32); log('woods',float((wood>.5).mean()))
# ---- light: hard sun with a soft edge, plus sky occlusion. Wood edges throw their own shadow.
@nb.njit(parallel=True,fastmath=True)
def sunvis(h,dx,sx,sz,ty):
    n=h.shape[0]; o=np.ones((n,n),np.float32)
    for i in nb.prange(n):
        for j in range(n):
            z0=h[i,j]+1.0; v=1.0; t=1.2
            while t<380:
                x=j+sx*t;y=i+sz*t
                if x<0 or y<0 or x>=n-1 or y>=n-1: break
                a=int(y);b=int(x);u=x-b;w=y-a; q=h[a,b]*(1-u)*(1-w)+h[a,b+1]*u*(1-w)+h[a+1,b]*(1-u)*w+h[a+1,b+1]*u*w
                r=(z0+t*dx*ty-q)/(t*dx*.022+4.0)
                if r<v: v=r
                if v<=-1: break
                if z0+t*dx*ty>2800: break
                t*=1.012; t+=.35
            o[i,j]=max(0.,min(1.,v*.5+.5))
    return o
hz=np.hypot(sun[0],sun[2]); hl=np.maximum(h,0).astype(np.float32); vis=sunvis(hl,dx,sun[0]/hz,sun[2]/hz,sun[1]/hz); vis=cv2.GaussianBlur(vis,(0,0),.7); M=np.float32([[1,0,sun[0]/hz*1.1],[0,1,sun[2]/hz*1.1]]); ws=cv2.warpAffine(wood,M,(n,n),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP); vis*=1-.72*ss(.35,.8,ws)*(1-ss(.25,.7,wood))
ao=np.ones((n,n),np.float32)
for s_,k in ((3,26),(9,75),(27,210),(70,520)): ao*=np.clip(1-np.clip(cv2.GaussianBlur(hl,(0,0),s_)-hl,0,None)/k,.45,1)**.75
0 and np.savez('stage3.npz',vis=vis.astype(np.float32),ao=ao,wood=wood,con=con,farm=fields.astype(np.float32)); log('light')

N=8192; NS=8; MG=48; PAL=None
def region(a):  # rows R0..R1 of the picture scaled up from a smaller map
    a=np.asarray(a,np.float32); q=a.shape[0]/N; M=np.float32([[q,0,.5*q-.5],[0,q,(R0+.5)*q-.5]]); return cv2.warpAffine(a,M,(N,NR),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
up=region
def fbmT(scale,oct,seed,gain=.5):
    r=np.random.default_rng(seed); out=np.zeros((NR,N),np.float32); a=1; tot=0; c=scale
    for o in range(oct):
        m=int(np.ceil(c))+4; g=r.standard_normal((m,m)).astype(np.float32); off=r.random(2)*1.0; M=np.float32([[c/N,0,1+off[0]],[0,c/N,1+off[1]+R0*c/N]]); out+=cv2.warpAffine(g,M,(N,NR),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT)*a; tot+=a*a; a*=gain; c*=2
        if c>N/2: break
    return out/np.sqrt(tot)
WA,WB=fbm(1024,30,3,201)*150,fbm(1024,30,3,202)*150
def patchesT():
    from scipy.spatial import cKDTree
    a=(np.arange(N,dtype=np.float32)/(N-1)-.5)*SIZE; XX,ZZ=np.meshgrid(a,(np.arange(R0,R1,dtype=np.float32)/(N-1)-.5)*SIZE); wx,wz=XX+region(WA),ZZ+region(WB); r=np.random.default_rng(9); P=np.stack(np.meshgrid(np.arange(13),np.arange(13)),-1).reshape(-1,2); P=(P+.5+r.uniform(-.42,.42,P.shape))/13*SIZE-SIZE/2; _,rg=cKDTree(P).query(np.stack([wx.ravel(),wz.ravel()],1).astype(np.float32),workers=-1); rg=rg.reshape(NR,N).astype(np.float32); ang=r.uniform(0,3.14,len(P)).astype(np.float32)[rg.astype(int)]; c,s=np.cos(ang),np.sin(ang); u,v=wx*c+wz*s,-wx*s+wz*c
    U=u/430; i=np.floor(U).astype(np.int32); hs=lambda a,b,k:np.modf(np.abs(np.sin((a*12.9898+b*78.233+rg*3.71+k).astype(np.float64))*43758.5453))[0].astype(np.float32); V=(v+hs(i,0,1)*600)/(150+260*hs(i,0,2)); j=np.floor(V).astype(np.int32); e=np.minimum(np.minimum(U-i,1-U+i)*430,np.minimum(V-j,1-V+j)*280); return hs(i,j,5),hs(i,j,9),e.astype(np.float32),u.astype(np.float32),v.astype(np.float32),hs(i,j,13)
OUT=np.lib.format.open_memmap('sat.tmp.npy',mode='w+',dtype=np.uint8,shape=(N,N,3))
def strip():
    global nA
    c=lambda *v:np.array(v,np.float32)/255; mix=lambda a,b,k:a+(b-a)*k[...,None]; f4=lambda q,s:fbmT(q,6,s)
    H=up(h); nA,nB,nC,nD=f4(12,60),f4(60,61),f4(260,62),f4(900,63); H2=H+f4(700,51)*3.0*ss(.3,.8,up(S)); gy,gx=np.gradient(H2,SIZE/N); S4=np.hypot(gx,gy); del H2
    kind,k2,edge,u,v,k3=patchesT()
    base_=mix(np.broadcast_to(c(92,112,52),(NR,N,3)).astype(np.float32),c(120,128,64),np.clip(.42+nB*.30+nC*.12,0,1)); base_=mix(base_,c(150,142,86),ss(.35,1.3,nA+nB*.5)*.55); base_=mix(base_,c(74,98,44),ss(.2,1.2,-nB+nC*.4)*.6)                 # meadow, dry grass, lush hollows
    FA=up(fields); pal=np.array([(86,112,46),(104,126,58),(74,100,42),(126,138,66),(160,150,92),(134,112,80),(112,92,66),(92,122,54)],np.float32)/255; ki=np.minimum((kind*8).astype(np.int32),7); fc=pal[ki]; stripe=np.where(k2>.5,u,v); fc=fc*(1+(np.sin(stripe/(5.5+5*k3)*1.0)*.05+np.sin(stripe/17)*.035)[...,None]*1.4)*(1+nC*.05+nB*.05)[...,None]; fc=mix(fc,c(134,120,84),ss(9,3,edge)*.55); col=mix(base_,fc,ss(.4,.6,FA+nC*.06)); del fc,base_,u,v,stripe; gc.collect(); log('fields')
    alp=ss(1250,1750,H+nB*150+nC*70); col=mix(col,c(112,110,74),alp*.8); col=mix(col,c(126,118,100),ss(1750,2250,H+nB*160)*.75)
    strata=np.sin((H+nB*26)/15)*.5+.5; strata2=np.sin((H+nA*40)/47)*.5+.5; rock=mix(np.broadcast_to(c(104,99,92),(NR,N,3)).astype(np.float32),c(148,140,126),np.clip(.4+nB*.25+(strata-.5)*.55+nC*.14,0,1)); rock=mix(rock,c(74,70,68),ss(.35,1.1,nC*.7+nA*.5+(strata2-.5)*.7)*.7); rock=mix(rock,c(128,106,84),ss(.4,1.3,nA+nC*.3)*.45); rock=mix(rock,c(84,96,48),ss(.25,.9,nC+nD*.5)*(1-ss(1300,1800,H))*(1-ss(1.3,2.0,S4))*.75)   # green ledges
    rk=ss(.62,.98,S4+(nC*.10+nD*.06)*ss(.2,.6,S4)); rk=np.maximum(rk,ss(1500,2300,H)*ss(.35,.65,S4)); col=mix(col,rock,rk); scree=ss(.42,.60,S4)*(1-ss(.75,.98,S4))*ss(700,1500,H+nB*200); col=mix(col,c(134,128,116),scree*.6); del rock,strata,strata2; gc.collect()
    W4=up(woodc); hd=ss(9,4,edge+nD*2.2)*ss(.4,.6,FA+nC*.06)*ss(.42,.55,k2+nC*.05); C4=up(con); lum=(nD*.10+nC*.05); wc=mix(np.broadcast_to(c(52,72,32),(NR,N,3)).astype(np.float32),c(70,88,38),np.clip(.5+nB*.4,0,1)); wc=mix(wc,c(34,54,32),C4); wc*=(1+lum*1.3)[...,None]; col=mix(col,wc,np.maximum(ss(.30,.62,W4+nD*.09+nC*.05),hd*.8)); del wc; 0
    snow=ss(1850,2350,H+nB*190+nC*90-S4*430+np.clip(-gy,-1,1)*-160); col=mix(col,c(236,240,246),snow*.96)
    SD=up(sdf); CD=up(cd); CL=up(F['cliff']); beach=ss(0,12,CD)*(1-ss(30,95,CD+nC*22))*(1-CL*.93)*(S4<.35); col=mix(col,c(196,184,152),beach*.85); bank=(SD>0)*(1-ss(6,34,SD+nC*8))*(CD>60); col=mix(col,c(134,122,92),bank*.6); sr=(CD>0)*(1-ss(10,70,CD+nC*20))*CL; col=mix(col,c(84,80,76),sr*.7)
    curv=cv2.GaussianBlur(H,(0,0),2.2)-H; curv2=cv2.GaussianBlur(H,(0,0),9)-H; col*=(1-np.clip(curv,-6,6)*.022-np.clip(curv2,-25,25)*.0055)[...,None]; col*=(1+nD*.025+nC*.02)[...,None]; del curv,curv2
    bed=mix(np.broadcast_to(c(198,192,158),(NR,N,3)).astype(np.float32),c(78,92,66),ss(-.1,.8,nC+nB*.5)*.85); fresh=CD>60; bed*=(1-.45*ss(4,30,-H))[...,None]; bed=np.where(fresh[...,None],bed*c(150,150,120)*1.25,bed); col=np.where((SD<0)[...,None],bed,col); del bed; gc.collect()
    return np.clip(col,0,1)
for k in range(NS):
    a,b=k*N//NS,(k+1)*N//NS; R0,R1=max(0,a-MG),min(N,b+MG); NR=R1-R0; q=strip(); OUT[a:b]=(q[a-R0:a-R0+b-a]*255).astype(np.uint8); del q; gc.collect(); log('strip',k)
sat8=np.array(OUT); del OUT; os.remove('sat.tmp.npy'); SD=None
px=lambda x:(np.asarray(x)/SIZE+.5)*(N-1); c=lambda *v:np.array(v,np.float32)
# roads, with a pale verge
SDb=cv2.resize(sdf,(N,N),interpolation=cv2.INTER_LINEAR)>-6
for wd,cl in ((5.0,c(146,138,112)),(2.4,c(98,97,96))):
    for i,r in enumerate(roads):
        k_=np.ones(len(r),bool)
        for q in SITES: k_&=np.hypot(r[:,0]-q['x'],r[:,1]-q['z'])>dict(city=.80,base=.62,plant=.72)[q['type']]*q['r']
        lb,m_=ndi.label(k_)
        for e in range(1,m_+1):
            s=r[lb==e]
            if len(s)<2: continue
            P=np.stack([px(s[:,0]),px(s[:,1])],1); lo=np.maximum(P.min(0).astype(int)-8,0); hi=P.max(0).astype(int)+9; rm=np.zeros((hi[1]-lo[1],hi[0]-lo[0]),np.uint8); cv2.polylines(rm,[((P-lo)*16).round().astype(np.int32)],False,255,max(1,int(round(wd*(1 if i<nl else .6)))),cv2.LINE_AA,4); w_=sat8[lo[1]:hi[1],lo[0]:hi[0]]; rm=rm[:w_.shape[0],:w_.shape[1]]; ii=np.nonzero((rm>0)&SDb[lo[1]:hi[1],lo[0]:hi[0]]); a_=(rm[ii]/255.)[:,None].astype(np.float32)*(1 if i<nl else .8); w_[ii]=(w_[ii]*(1-a_)+cl*a_).astype(np.uint8)
np.save('sat8.npy',sat8); log('done'); cv2.imwrite('v8.png',sat8[3300:4300,1700:3100,::-1])
