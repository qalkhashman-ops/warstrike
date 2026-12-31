# Cities, air bases and weapons plants: street plans, ground maps with baked shadows, and a building list the game instantiates.
import numpy as np, cv2, json, struct
from gen_height import fbm, SIZE
from sites import *
L=json.load(open('layout.json')); F=np.load('stage2.npz'); H=F['h']; CD=F['cd']; sat=np.load('sat.npy',mmap_mode='r'); n=2048
sun=np.array(L['sun']); hz=np.hypot(sun[0],sun[2]); SH=(-sun[0]/hz/(sun[1]/hz),-sun[2]/hz/(sun[1]/hz))   # shadow offset per metre of height
def samp(a,x,z): i=int(np.clip((z/SIZE+.5)*(a.shape[0]-1),0,a.shape[0]-1)); j=int(np.clip((x/SIZE+.5)*(a.shape[0]-1),0,a.shape[0]-1)); return a[i,j]
ATL=np.zeros((4096,4096,4),np.uint8); B=[]; T=[]
# building types: 0 villa 1 midrise 2 glass box 3 stone/pier tower 4 octagon 5 round 6 metal hall 7 tank 8 earth bunker 9 plain concrete 10 stack 11 mast
class Map:
    def __init__(s,site,res):
        s.s=site; s.res=res; s.S=site['S']; s.a=site['ang']; s.ca,s.sa=np.cos(s.a),np.sin(s.a); x0,z0=site['x']-s.S/2,site['z']-s.S/2; N=sat.shape[0]
        M=np.float32([[s.S/res/SIZE*N,0,(x0/SIZE+.5)*(N-1)],[0,s.S/res/SIZE*N,(z0/SIZE+.5)*(N-1)]]); s.im=cv2.warpAffine(np.asarray(sat),M,(res,res),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP).astype(np.float32)
        g=fbm(res,220,5,site['seed'])[...,None]; g2=fbm(res,40,4,site['seed']+1)[...,None]; s.im*=1+g*.03+g2*.03; s.im=np.clip(s.im,0,255).astype(np.uint8); s.sh=np.full((res,res),255,np.uint8); s.rng=np.random.default_rng(site['seed']); s.count=0; s.roofs=[]
    def w(s,u,v): return s.s['x']+u*s.ca-v*s.sa, s.s['z']+u*s.sa+v*s.ca
    def px(s,u,v): x,z=s.w(np.asarray(u,float),np.asarray(v,float)); return (x-s.s['x']+s.S/2)/s.S*s.res,(z-s.s['z']+s.S/2)/s.S*s.res
    def rect(s,u,v,w,d,rot=0): c,q=np.cos(rot),np.sin(rot); a=np.array([(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]); return u+a[:,0]*c-a[:,1]*q, v+a[:,0]*q+a[:,1]*c
    def poly(s,u,v,col,img=None,al=1.0):
        X,Y=s.px(u,v); p=np.stack([X*16,Y*16],1).round().astype(np.int32); t=s.im if img is None else img
        if al<1:
            x0,y0=np.maximum(p.min(0)//16-1,0); x1,y1=p.max(0)//16+2; o=t[y0:y1,x0:x1].copy(); cv2.fillConvexPoly(t,p,col,cv2.LINE_AA,4); t[y0:y1,x0:x1]=o*(1-al)+t[y0:y1,x0:x1]*al
        else: cv2.fillConvexPoly(t,p,col,cv2.LINE_AA,4)
    def fill(s,u,v,w,d,col,rot=0,al=1.0): s.poly(*s.rect(u,v,w,d,rot),col,None,al)
    def road(s,p,w,col=(104,97,89),mark=True,edge=(166,150,129)):
        P=np.array(p,float); X,Y=s.px(P[:,0],P[:,1]); q=[np.stack([X*16,Y*16],1).round().astype(np.int32)]; k=s.res/s.S
        cv2.polylines(s.im,q,False,edge,max(1,round((w+5)*k)),cv2.LINE_AA,4); cv2.polylines(s.im,q,False,col,max(1,round(w*k)),cv2.LINE_AA,4)
        if mark and w>=26: cv2.polylines(s.im,q,False,(140,129,112),max(1,round(3.5*k)),cv2.LINE_AA,4)
    def ok(s,u,v): x,z=s.w(u,v); return samp(CD,x,z)>70 and samp(H,x,z)>1.5
    def build(s,u,v,w,d,h,t,rot=0,tint=None,roof=True,base=0.0):
        if not s.ok(u,v): return False
        x,z=s.w(u,v); r=s.rng; tint=tint if tint is not None else r.integers(16); B.append((SITES.index(s.s),x-s.s['x'],z-s.s['z'],w,d,h,s.a+rot,t,int(tint),base)); s.count+=1
        U,V=s.rect(u,v,w,d,rot); X,Y=s.px(U,V); k=s.res/s.S; ox,oy=SH[0]*(h+base)*k,SH[1]*(h+base)*k; b0=(SH[0]*base*k,SH[1]*base*k); pts=np.concatenate([np.stack([X+b0[0],Y+b0[1]],1),np.stack([X+ox,Y+oy],1)]).astype(np.float32); hull=cv2.convexHull(pts)[:,0]; cv2.fillConvexPoly(s.sh,(hull*16).round().astype(np.int32),0,cv2.LINE_AA,4)
        if roof: s.roofs.append((U,V,[(206,196,180),(190,180,166),(214,208,198),(176,166,154)][int(tint)%4] if t in(0,1,9) else (120,122,126)))
        return True
    def finish(s):
        for U,V,c in s.roofs: s.poly(U,V,c); s.poly(U,V,255,s.sh)
        x,y,k=s.s['cell']; q=1024; e=ATL[y*q:(y+k)*q,x*q:(x+k)*q]; a=np.clip(s.im,0,255).astype(np.uint8); e[...,:3]=cv2.resize(a,(k*q,k*q),interpolation=cv2.INTER_AREA); sh=cv2.GaussianBlur(s.sh,(0,0),.8); e[...,3]=cv2.resize(sh,(k*q,k*q),interpolation=cv2.INTER_AREA); print(s.s['id'],'buildings',s.count,flush=True)
def city(site):
    m=Map(site,2048); r=m.rng; R=site['r']; nz=fbm(256,5,4,site['seed']+5); noise=lambda u,v:nz[int(np.clip((v/5200+.5)*255,0,255)),int(np.clip((u/5200+.5)*255,0,255))]
    us=[-2350]; 
    while us[-1]<2200: us.append(us[-1]+r.uniform(440,620))
    vs=[-2350]
    while vs[-1]<2200: vs.append(vs[-1]+r.uniform(420,600))
    hw=min(range(len(vs)),key=lambda i:abs(vs[i]-150)); cb=r.uniform(-300,300); big=[]
    yy,xx=np.mgrid[0:2048,0:2048].astype(np.float32); dd=np.hypot(xx-1024,yy-1024)/2048*site['S']/R+fbm(2048,9,5,site['seed']+9)*.13; dust=np.clip((1.22-dd)/.34,0,1)[...,None]*.62; m.im=m.im*(1-dust)+np.array((192,174,149),np.float32)*(1+fbm(2048,60,4,site['seed']+8)[...,None]*.035)*dust; m.im=np.ascontiguousarray(np.clip(m.im,0,255).astype(np.uint8))
    for i in range(len(us)-1):
        for j in range(len(vs)-1):
            u0,u1=us[i]+20,us[i+1]-20; v0,v1=vs[j]+(34 if j==hw else 20),vs[j+1]-(34 if j+1==hw else 20); cu,cv_=(u0+u1)/2,(v0+v1)/2; dist=np.hypot(cu,cv_)
            if dist>R*(1.0+.16*np.clip(noise(cu,cv_),-1.2,1.2)) or not (m.ok(cu,cv_) or m.ok(cu+150,cv_) or m.ok(cu,cv_+150)): continue
            core=np.exp(-((cv_-vs[hw])/520)**2)*np.exp(-((cu-cb)/1050)**2); k=noise(cu,cv_); m.fill(cu,cv_,u1-u0,v1-v0,(188,170,146),0,.40); empty=core<.12 and k<-1.25; big.append((i,j)) if not empty else None
            if core<.2 and k>1.1:                                                             # park
                m.fill(cu,cv_,u1-u0-20,v1-v0-20,(122,122,84),0,.72); 
                for _ in range(60): a,b=r.uniform(u0,u1),r.uniform(v0,v1); X,Y=m.px(a,b); cv2.circle(m.im,(int(X),int(Y)),int(r.integers(2,5)),(70,80,50),-1,cv2.LINE_AA)
                m.road([(u0,cv_),(cu,cv_+40),(u1,cv_)],6,(196,184,162),False); continue
            if core<.12 and k<-1.25: continue                                                    # empty sand lot
            zone='tower' if core>.42 else 'mid' if core>.13 or k>.45 else 'villa'
            if zone=='villa' and r.random()<.10: zone='mall'
            if zone=='mall':
                m.fill(cu,cv_,u1-u0-14,v1-v0-14,(104,100,96)); w,d=(u1-u0)*.52,(v1-v0)*.4; m.build(cu,cv_-30,w,d,16,9,0,2); m.build(cu+w*.1,cv_-30,w*.4,d*.5,8,2,0,3,True,16)
                for q in np.arange(v0+20,v1-20,17.): 
                    if abs(q-(cv_-30))>d/2+12: m.fill(cu,q,(u1-u0)*.86,5,(128,122,116),0,.7)
                continue
            nu=max(1,round((u1-u0)/(170 if zone=='tower' else 150 if zone=='mid' else 128))); nv=max(1,round((v1-v0)/(150 if zone=='tower' else 120 if zone=='mid' else 74))); du,dv=(u1-u0)/nu,(v1-v0)/nv
            for a in range(1,nu): m.road([(u0+a*du,v0),(u0+a*du,v1)],11,(122,113,102),False)
            for b in range(1,nv): m.road([(u0,v0+b*dv),(u1,v0+b*dv)],11,(122,113,102),False)
            for a in range(nu):
                for b in range(nv):
                    bu,bv=u0+(a+.5)*du,v0+(b+.5)*dv; W,D=du-15,dv-15
                    if zone!='tower' and r.random()<np.clip((np.hypot(bu,bv)/R-.72)*1.9+noise(bu*1.7,bv*1.7)*.12,0,.9): continue
                    if zone=='tower':
                        if r.random()<.14: m.fill(bu,bv,W,D,(104,100,96)); [m.fill(bu,bv+q,W*.9,4.5,(130,124,118),0,.7) for q in np.arange(-D/2+8,D/2-6,15)]; continue
                        m.fill(bu,bv,W,D,(176,168,156),0,.9); H_=45+250*core**1.6*r.uniform(.35,1.15)+r.uniform(0,45); w,d=r.uniform(32,52),r.uniform(30,48); t=int(r.choice([2,2,2,3,3,4,5])); tn=int(r.integers(16)); ph=r.uniform(9,20)
                        m.build(bu,bv,W*r.uniform(.7,.92),D*r.uniform(.68,.9),ph,9,0,tn); q=r.random()
                        if q<.45 or t>3: m.build(bu,bv,w,d if t<4 else w,H_,t,0,tn); m.build(bu,bv,w*.6,(d if t<4 else w)*.6,r.uniform(5,14),9,0,tn,False,H_)
                        elif q<.75: m.build(bu,bv,w,d,H_*.62,t,0,tn); m.build(bu,bv,w*.74,d*.74,H_,t,0,tn,False)
                        else: m.build(bu-W*.2,bv,w*.62,d,H_,t,0,tn); m.build(bu+W*.2,bv+4,w*.62,d*.9,H_*r.uniform(.6,.95),t,0,tn)
                        for _ in range(3): m.build(bu+r.uniform(-.2,.2)*w,bv+r.uniform(-.2,.2)*d,r.uniform(4,9),r.uniform(4,9),r.uniform(3,5),9,0,1,False,ph)
                    elif zone=='mid':
                        if r.random()<.12: m.fill(bu,bv,W,D,(104,100,96)); continue
                        k2=r.integers(1,4); 
                        for q in range(k2): h=r.uniform(12,34)+core*60; w=W/k2*r.uniform(.6,.86); m.build(bu-W/2+(q+.5)*W/k2,bv+r.uniform(-4,4),w,D*r.uniform(.5,.82),h,1,0); m.build(bu-W/2+(q+.5)*W/k2,bv,w*.3,D*.22,3.4,9,0,1,False,h)
                    else:
                        c=max(2,int(W//21)); 
                        for q in range(c):
                            for e in(-1,1):
                                pu,pv=bu-W/2+(q+.5)*W/c,bv+e*D*.25; yard=[(178,162,138),(166,150,128),(150,144,120),(120,122,84)][int(r.choice(4,p=[.4,.3,.18,.12]))]; m.fill(pu,pv,W/c-1.5,D/2-1.5,yard,0,.75)
                                if r.random()<.9: 
                                    w,d,h=r.uniform(10,14.5),r.uniform(10,14.5),r.choice([4.2,7.6,7.8,8.2,11.2]); 
                                    if m.build(pu+r.uniform(-1.5,1.5),pv+r.uniform(-2,2),w,d,h,0,0) and r.random()<.75: m.build(pu+r.uniform(-3,3),pv+r.uniform(-3,3),4,3.4,2.6,9,0,2,False,h)
                                    if r.random()<.05: m.fill(pu+W/c*.3,pv,5,8,(70,142,150))
    for i,u in enumerate(us):
        for j in range(len(vs)-1):
            if (i,j) in big or (i-1,j) in big: m.road([(u,vs[j]),(u,vs[j+1])],26)
    for j,v in enumerate(vs):
        for i in range(len(us)-1):
            if (i,j) in big or (i,j-1) in big: m.road([(us[i],v),(us[i+1],v)],52 if j==hw else 26)
    m.road([(-2600,vs[hw]),(2600,vs[hw])],52); m.finish()
def base(site):
    m=Map(site,2048 if site['cell'][2]==2 else 1024); r=m.rng; site['ang']=m.a=1.52 if site['id']=='saqr' else .62; m.ca,m.sa=np.cos(m.a),np.sin(m.a); C=(150,142,130); K=(72,70,69)
    m.fill(0,0,4300,1500,(186,164,134),0,.35); m.fill(0,-260,3700,64,K); m.fill(0,-20,3500,24,(96,93,89))
    for u in(-1700,-900,0,900,1700): m.fill(u,-140,24,260,(96,93,89))
    m.fill(-150,150,1500,250,C); m.fill(1150,140,620,220,C)
    for q in np.arange(-880,600,60.): m.fill(q,150,1.8,250,(128,120,110),0,.8)
    for q in np.arange(40,270,60.): m.fill(-150,q,1500,1.8,(128,120,110),0,.8)
    for i in range(9): m.build(-820+i*165,318,74,62,19,6,0,3)
    for q,(cu,cv_) in enumerate(((-1650,260),(-1650,520),(1750,300),(1750,560))):
        m.road([(cu-260,cv_-70),(cu+260,cv_-70)],18,(96,93,89),False)
        for i in range(5): m.fill(cu-220+i*110,cv_-25,30,70,C); m.build(cu-220+i*110,cv_+18,30,40,11,8,0,2)
    m.build(520,360,16,16,38,9,0,2); m.build(520,360,22,22,7,4,0,5,False,38); m.build(980,330,90,46,12,1); m.build(1130,340,60,40,9,1)
    for i in range(4):
        for j in range(5): m.build(700+j*72,470+i*52,50,14,7,0)
    for i in range(6): m.build(-1000+(i%3)*62,520+(i//3)*62,42,42,14,7,0,2)
    for i in range(10): m.build(1300+(i%5)*90,740+(i//5)*90,26,34,7,8,0,2)
    for i in range(14): m.build(-600+i*78,560,52,22,r.uniform(5,9),9)
    m.road([(-2150,420),(2150,420)],10,(96,93,89),False); m.road([(-2150,-560),(2150,-560),(2150,900),(-2150,900),(-2150,-560)],7,(150,132,108),False); m.finish()
def plant(site):
    m=Map(site,1024); r=m.rng; C=(148,140,128); A=(84,81,78); sid=SITES.index(site)
    m.fill(0,0,1800,1300,(180,158,128),0,.45); m.fill(0,0,1560,1080,(168,152,130),0,.5)
    def tgt(kind,u,v,w,d,h,t,tint=3): 
        if m.build(u,v,w,d,h,t,0,tint): x,z=m.w(u,v); T.append(dict(site=site['id'],kind=kind,x=round(float(x),1),z=round(float(z),1),w=w,d=d,h=h,rot=round(float(m.a),4),b=len(B)-1))
    for u in(-780,-260,260,780): m.road([(u,-540),(u,540)],14,A,False)
    for v in(-540,-180,180,540): m.road([(-780,v),(780,v)],14,A,False)
    m.fill(-520,-360,480,320,C); tgt('factory',-600,-390,170,220,26,6); tgt('factory',-410,-390,130,200,21,6); m.build(-505,-300,18,18,34,7,0,1); [m.build(-505+q*34,-245,9,9,r.uniform(52,74),10,0,1) for q in range(3)]
    m.fill(0,-360,480,320,C); tgt('factory',-90,-370,190,150,24,6); tgt('powerplant',130,-370,120,90,30,9,2); [m.build(80+q*50,-270,10,10,78,10,0,1) for q in range(3)]
    for i in range(4): tgt('warehouse',300+i*125+55,-420,92,150,14,6,i)
    for i in range(3): m.build(360+i*125,-260,70,70,9,9)
    for i in range(8): 
        u,v=-690+(i%4)*110,-60+(i//4)*120; m.build(u,v,56,56,18,7,0,2); m.fill(u,v,84,84,(150,134,112),0,.35)
    x,z=m.w(-525,0); T.append(dict(site=site['id'],kind='fuel farm',x=round(float(x),1),z=round(float(z),1),w=330,d=180,h=18,rot=round(float(m.a),4),b=-1))
    m.fill(0,0,440,280,C,0,.6); m.build(-120,-40,90,40,16,1); m.build(40,-60,60,34,12,1); m.build(120,60,110,46,9,9); m.build(-90,80,80,50,8,9)
    for i in range(12): 
        u,v=340+(i%4)*120,-90+(i//4)*105; m.fill(u,v,74,74,(172,146,112),0,.9)
        if i in(1,6,8,11): tgt('depot',u,v,44,52,11,8,3)
        else: m.build(u,v,44,52,11,8,0,3)
    for i in range(2): tgt('bunker',-600+i*220,390,86,64,9,8,1)
    tgt('command bunker',-40,380,110,80,13,8,0)
    for i in range(3): tgt('warehouse',330+i*170,390,120,150,13,6,i+1)
    m.road([(-900,-650),(900,-650),(900,650),(-900,650),(-900,-650)],6,(150,130,104),False); m.road([(-900,0),(-1300,0)],12,A,False); m.finish()
for s in SITES: dict(city=city,base=base,plant=plant)[s['type']](s)
S2=[dict(id=s['id'],name=s['name'],type=s['type'],team=s['team'],x=s['x'],z=s['z'],r=s['r'],h=next(q for q in L['sites'] if q['id']==s['id'])['h'],S=s['S'],cell=list(s['cell']),ang=round(float(s['ang']),4)) for s in SITES]
# SUNH: how far up each building the shadow of its neighbours reaches, as a fraction of its height
A_=np.array([[q[0],q[1],q[2],q[3],q[4],q[5],q[9]] for q in B],float); ab=np.array([q for q in A_[:,0]]); tn=sun[1]/hz; dirx,dirz=sun[0]/hz,sun[2]/hz; FR=np.zeros(len(B))
for sid in np.unique(ab):
    k=np.where(ab==sid)[0]; q=A_[k]; tall=q[(q[:,5]+q[:,6])>5.]; 
    for n0 in range(0,len(k),400):
        r=q[n0:n0+400]; dx=tall[None,:,1]-r[:,None,1]; dz=tall[None,:,2]-r[:,None,2]; al=dx*dirx+dz*dirz; la=np.abs(-dx*dirz+dz*dirx); hw=(tall[:,3]+tall[:,4])[None]*.28+(r[:,3]+r[:,4])[:,None]*.10; top=(tall[:,5]+tall[:,6])[None]-np.maximum(al-(tall[:,3]+tall[:,4])[None]*.25,0)*tn; ok_=(al>3)&(la<hw); top=np.where(ok_,top,0).max(1); FR[k[n0:n0+400]]=np.clip((top-r[:,6])/np.maximum(r[:,5],1),0,1)
print('buildings partly in shade',(FR>.05).mean().round(2))
b=bytearray(struct.pack('<I',len(B)))
for i_,q in enumerate(B): b+=struct.pack('<BBBBhhhhhhH',q[0],q[7],q[8],int(FR[i_]*255),int(q[1]*10),int(q[2]*10),int(q[3]*10),int(q[4]*10),int(q[5]*10),int(q[6]*5000),int(q[9]*10))
open('buildings.bin','wb').write(b); json.dump(dict(size=SIZE,sun=[round(v,5) for v in L['sun']],sites=S2,pads=L['pads'],targets=T,roads=L['roads']),open('world.json','w'),separators=(',',':')); np.save('atlas.npy',ATL); print(len(B),'buildings',len(T),'targets',len(b)//1024,'KB')
v=ATL[...,:3].astype(np.float32)*(.38+.62*ATL[...,3:]/255.); cv2.imwrite('v3.png',cv2.resize(v[...,::-1],(1600,1600),interpolation=cv2.INTER_AREA)); cv2.imwrite('v3b.png',v[500:1300,300:1500,::-1])
