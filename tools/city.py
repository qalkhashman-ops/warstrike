# One city: a street grid, a downtown of towers, streets of houses standing wall to wall, an old quarter, suburbs, industry, a stadium and a television tower.
import numpy as np, cv2
def city_(site,Map,g):
    fbm,samp,SDF,L,B,AS,PV,GRASS,LAWN,AQ=[g[k] for k in('fbm','samp','SDF','L','B','AS','PV','GRASS','LAWN','AQ')]; T=L
    m=Map(site,AQ*2); r=m.rng; R=site['r']; res=m.res; kp=res/2048; nz=fbm(256,5,4,site['seed']+5); noise=lambda u,v:nz[int(np.clip((v/5200+.5)*255,0,255)),int(np.clip((u/5200+.5)*255,0,255))]
    big_=site['id']=='marsa'
    us=[-2350]
    while us[-1]<2200: us.append(us[-1]+r.uniform(400,540))
    vs=[-2350]
    while vs[-1]<2200: vs.append(vs[-1]+r.uniform(380,520))
    hw=min(range(len(vs)),key=lambda i:abs(vs[i]-150)); cb=r.uniform(-200,200); big=[]
    yy,xx=np.mgrid[0:res,0:res].astype(np.float32); dd=np.hypot(xx-res/2,yy-res/2)/res*site['S']/R+fbm(res,9,5,site['seed']+9)*.15; urb=np.clip((1.0-dd)/.28,0,1)[...,None]*.6; m.im=np.ascontiguousarray(np.clip(m.im*(1-urb)+np.array((122,122,104),np.float32)*(1+fbm(res,60,4,site['seed']+8)[...,None]*.07)*urb,0,255).astype(np.uint8)); del yy,xx,dd,urb
    def clutter(u,v,w,d,h,rot=0,n=None):                                                # plant on a flat roof
        c,q=np.cos(rot),np.sin(rot); n=n if n is not None else int(np.clip(w*d/130,2,7))
        for _ in range(n):
            a,b=r.uniform(-.36,.36)*w,r.uniform(-.36,.36)*d; x=r.random(); W_,D_,H_=(r.uniform(3,6),r.uniform(2.4,5),r.uniform(1.4,2.6)) if x<.72 else (2.6,2.6,r.uniform(2.6,4)) if x<.86 else (r.uniform(4,8),1.2,1.0); m.build(u+a*c-b*q,v+a*q+b*c,W_,D_,H_,19,rot,int(r.integers(16)),False,h)
        if r.random()<.5: m.build(u+.2*w*c,v+.2*w*q,min(6,w*.4),min(5,d*.4),3.1,9,rot,1,False,h)
    def sign(u,v,w,d,h,base,rot,tn): m.build(u,v,w,d,h,16,rot,tn,False,base)
    def yardtree(bu,bv,W,D,k,hi=13):
        for _ in range(k): m.tree(bu+r.uniform(-.5,.5)*W,bv+r.uniform(-.5,.5)*D,r.uniform(6,hi),int(r.random()<.8))
    def house(pu,pv,rot):
        w,d=r.uniform(8,11),r.uniform(10,15)
        if m.build(pu,pv,w,d,r.choice([3.4,5.6,5.8,6.2]),12,rot):
            if r.random()<.35: m.build(pu+np.cos(rot)*(w*.5+3.4),pv+np.sin(rot)*(w*.5+3.4),4.4,6.5,2.8,9,rot,1)
            if r.random()<.10: m.fill(pu+r.uniform(-8,8),pv+13,7,4,(92,170,184))
            return True
    def tower(bu,bv,W,D,core,bold=False):
        m.fill(bu,bv,W+6,D+6,PV,0,.95); H=50+300*core**1.5*r.uniform(.45,1.1)+r.uniform(0,40); H=max(H,250) if bold else H; tn=int(r.integers(16)); ph=r.uniform(11,24); pt=9 if r.random()<.3 else 2; w,d=min(r.uniform(32,46),W*.62),min(r.uniform(30,44),D*.66); q=r.random(); PW,PD=W*r.uniform(.86,.97),D*r.uniform(.84,.96)
        ou,ov=r.uniform(-.5,.5)*(PW-w)*.8,r.uniform(-.5,.5)*(PD-d)*.8; cu,cv_=bu+ou,bv+ov; m.build(bu,bv,PW,PD,ph,pt,0,tn); m.lots.append((bu,bv,PW+14,PD+14,1.0)); clutter(bu-ou,bv-ov,PW*.5,PD*.5,ph,0,4); top=H; tw=w
        if q<.24:                                                                      # setbacks, like the great towers of the thirties
            t=3 if r.random()<.75 else 2; a,b=w*1.18,d*1.18
            for f,k in ((.42,1.),(.68,.80),(.88,.60),(1.,.40)): m.build(cu,cv_,a*k,b*k,H*f,t,0,tn,k==1.)
            m.build(cu,cv_,3.4,3.4,H*.16+14,11,0,0,False,H); tw=w*.4
        elif q<.44:                                                                    # glass box with a plant floor, and a slot of another colour
            t=2; m.build(cu,cv_,w,d,H,t,0,tn); m.build(cu,cv_,w*.72,d*.72,r.uniform(5,12),9,0,tn,False,H); r.random()<.5 and m.build(cu+w*.32,cv_,w*.4,d*1.05,H*r.uniform(.6,.92),3,0,(tn+5)%16); clutter(cu,cv_,w*.9,d*.9,H,0,3)
        elif q<.58: m.build(cu,cv_,w,w,H,15,0,tn); m.build(cu,cv_,2.6,2.6,H*.12+10,11,0,0,False,H); tw=w*.6       # tapering
        elif q<.72:                                                                    # round or eight-sided
            t=4 if r.random()<.5 else 5; m.build(cu,cv_,w,w,H,t,0,tn); m.build(cu,cv_,w*.62,w*.62,r.uniform(6,16),t if r.random()<.5 else 9,0,tn,False,H)
        elif q<.86:                                                                    # twins and a bridge
            k=min(PW*.30,24); x=PW*.27; h2=H*r.uniform(.8,1.); t=int(r.choice([2,3])); m.build(bu-x,bv,k,d,H,t,0,tn); m.build(bu+x,bv,k,d,h2,t,0,tn); m.build(bu,bv,2*x-k+1,8,7,2,0,(tn+3)%16,False,h2*r.uniform(.45,.75)); clutter(bu-x,bv,k,d,H,0,3); clutter(bu+x,bv,k,d,h2,0,3); cu,cv_,tw=bu-x,bv,k
        else:                                                                          # slab in two heights
            m.build(cu-w*.22,cv_,w*.5,d*1.1,H,3,0,tn); m.build(cu+w*.25,cv_,w*.46,d*.95,H*r.uniform(.68,.9),2,0,(tn+7)%16); clutter(cu-w*.22,cv_,w*.5,d,H,0,3); tw=w*.5; cu-=w*.22
        if H>170: m.lamps.append((*[float(z) for z in np.array(m.w(cu,cv_))-[site['x'],site['z']]],top+4,3))
        for _ in range(int(r.integers(1,4)) if core>.3 else 0):                       # signs over the street
            sd=int(r.integers(4)); e=r.uniform(-.34,.34); tl=r.random()<.55; w_,h_=(3.4,r.uniform(12,min(26,H*.3))) if tl else (r.uniform(9,17),r.uniform(5,9)); base=r.uniform(6,max(8,ph*.5)) if not tl else r.uniform(5,ph)
            if sd<2: sign(bu+e*PW,bv+(1 if sd else -1)*(PD/2+.5),w_,.8,h_,min(base,max(ph-h_,3)) if not tl else base,0,int(r.integers(256)))
            else: sign(bu+(1 if sd==2 else -1)*(PW/2+.5),bv+e*PD,.8,w_,h_,min(base,max(ph-h_,3)) if not tl else base,0,int(r.integers(256)))
        if r.random()<.22: sign(cu,cv_+d*.3,tw*.7,1.,r.uniform(5,8),H*.62 if q<.24 else H,0,int(r.integers(256)))
        for e in np.arange(-W/2+4,W/2,14): m.tree(bu+e,bv+D/2+3,r.uniform(6,9),1); m.tree(bu+e,bv-D/2-3,r.uniform(6,9),1)
    def row(u0,v0,u1,v1,inn,old,hb,core):                                              # a street of houses, wall to wall. inn: which side is the courtyard
        l=np.hypot(u1-u0,v1-v0); t=np.array([u1-u0,v1-v0])/l; nn=np.array([-t[1],t[0]])*inn; rot=np.arctan2(t[1],t[0]); e=0.
        while e<l-9:
            w=min(r.uniform(12,24) if old else r.uniform(16,38),l-e); w=l-e if l-e-w<9 else w
            if r.random()>.045:
                dp=r.uniform(11,14.5); c=np.array([u0,v0])+t*(e+w/2)+nn*dp/2; tn=int(r.integers(16))
                if old: h=float(np.round(hb*r.uniform(.72,1.2)/3)*3); m.build(*c,dp,w-.1,h,12,rot+1.5708,tn); r.random()<.5 and m.build(*(c+t*w*.25),1.6,1.2,4.6,9,rot,1,False,h)
                else:
                    h=hb*r.uniform(.65,1.45); m.build(*c,w-.1,dp,h,1,rot,tn); clutter(*c,w,dp,h,rot,int(r.integers(1,4)))
                    if r.random()<.10+core*.5: q=c-nn*(dp/2+.5); sign(*q,r.uniform(5,min(12,w*.8)),.7,r.uniform(2.2,4),r.uniform(3.8,6),rot,int(r.integers(256)))
                    elif r.random()<core*.7: q=c-nn*(dp/2+1.4)+t*w*.3; sign(*q,.8,2.2,min(h*.6,r.uniform(7,13)),4.5,rot,int(r.integers(256)))
            e+=w
    done=dict(stad=False,tv=False,ind=0)
    cells=[(i,j) for i in range(len(us)-1) for j in range(len(vs)-1)]
    for i,j in cells:
        u0,u1=us[i]+17,us[i+1]-17; v0,v1=vs[j]+(30 if j==hw else 17),vs[j+1]-(30 if j+1==hw else 17); cu,cv_=(u0+u1)/2,(v0+v1)/2; dist=np.hypot(cu,cv_); W0,D0=u1-u0,v1-v0
        if dist>R*(.97+.20*np.clip(noise(cu,cv_),-1.2,1.2)) or not (m.ok(cu,cv_) or m.ok(cu+150,cv_) or m.ok(cu,cv_+150)): continue
        core=np.exp(-((cv_-vs[hw])/(560 if big_ else 430))**2)*np.exp(-((cu-cb)/(980 if big_ else 700))**2); k=noise(cu,cv_); big.append((i,j)); far=dist/R
        if core<.35 and far<.75 and (k>1.15 or (.1<core<.3 and r.random()<.10)):                                    # park
            m.fill(cu,cv_,W0-6,D0-6,LAWN,0,.85); X,Y=m.px(cu+r.uniform(-60,60),cv_); cv2.ellipse(m.im,(int(X),int(Y)),(int(24*kp),int(13*kp)),r.uniform(0,180),0,360,(62,92,96),-1,cv2.LINE_AA)
            for _ in range(300): m.tree(r.uniform(u0,u1),r.uniform(v0,v1),r.uniform(9,18),int(r.random()<.75))
            m.road([(u0,cv_-40),(cu,cv_+70),(u1,cv_)],4,(168,160,138),False,lamp=False); m.road([(cu-60,v0),(cu+30,cv_),(cu-20,v1)],4,(168,160,138),False,lamp=False); continue
        if big_ and not done['stad'] and .32<far<.62 and core<.32 and m.ok(cu-120,cv_) and m.ok(cu+120,cv_):                               # stadium
            done['stad']=True; m.fill(cu,cv_,W0,D0,(112,112,110)); m.build(cu,cv_,214,176,34,18,0,0,False); m.fill(cu,cv_,104,68,(72,118,52)); m.lots.append((cu,cv_,150,110,3.5))
            for q in np.arange(v0+14,v1-8,15.): (abs(q-cv_)>98) and m.fill(cu,q,W0*.92,4.6,(128,128,126),0,.7)
            for a in(-1,1):
                for b in(-1,1): u,v=cu+a*112,cv_+b*92; m.build(u,v,2,2,46,11); x,z=m.w(u,v); m.lamps.append((float(x-site['x']),float(z-site['z']),46.,5))
            continue
        zone='tower' if core>.40 else 'mid' if far<.62 or k>.55 else 'sub'
        if zone=='sub' and far>.55 and done['ind']<(5 if big_ else 3) and (cu>0)==big_ and abs(cv_)<1500: zone='ind'; done['ind']+=1
        if zone=='sub' and r.random()<.07: zone='mall'
        if zone=='mall' or zone=='ind': m.fill(cu,cv_,W0-8,D0-8,(100,100,99)); m.lots.append((cu,cv_,W0*.8,D0*.7,.5))
        if zone=='mall':
            w,d=W0*.52,D0*.4; m.build(cu,cv_-30,w,d,13,9,0,2); m.build(cu+w*.1,cv_-30,w*.4,d*.5,6,2,0,3,True,13); clutter(cu,cv_-30,w,d,13,0,9); sign(cu,cv_-30+d/2+.6,22,.8,6,6,0,int(r.integers(256)))
            for q in np.arange(v0+18,v1-16,16.):
                if abs(q-(cv_-30))>d/2+12: m.fill(cu,q,W0*.86,4.8,(122,122,120),0,.7); [m.tree(cu+a,q+8,6,1) for a in np.arange(-W0*.4,W0*.4,34) if r.random()<.5]
            continue
        if zone=='ind':
            a=0
            while a<W0-60:
                w=r.uniform(46,84); 
                for sd in(-1,1):
                    if r.random()<.72: d=D0*r.uniform(.30,.40); h=r.uniform(9,17); m.build(u0+a+w/2+6,cv_+sd*(D0/2-d/2-12),w,d,h,6,0,int(r.integers(16))); clutter(u0+a+w/2+6,cv_+sd*(D0/2-d/2-12),w,d*.6,h,0,4)
                    else:
                        for x in range(int(w//14)):
                            for y in range(7):
                                for z in range(int(r.integers(0,4))): m.build(u0+a+10+x*14,cv_+sd*(D0/2-24-y*9),12.2,2.5,2.6,17,0,int(r.integers(256)),z==0,z*2.6)
                a+=w+16
            for q in range(4): m.build(cu-60+q*30,cv_+r.uniform(-8,8),20,20,r.uniform(10,16),7,0,2)
            m.build(cu+90,cv_,7,7,r.uniform(50,80),10,0,1); continue
        m.fill(cu,cv_,W0,D0,(136,135,126) if zone=='tower' else (124,126,104) if zone=='mid' else (108,120,76),0,.7)
        nu=max(1,round(W0/(104 if zone=='tower' else 128 if zone=='mid' else 132))); nv=max(1,round(D0/(112 if zone=='tower' else 104 if zone=='mid' else 78))); du,dv=W0/nu,D0/nv
        for a in range(1,nu): m.road([(u0+a*du,v0-14),(u0+a*du,v1+14)],10,(100,100,98),False,trees=0 if zone=='sub' else 26)
        for b in range(1,nv): m.road([(u0-14,v0+b*dv),(u1+14,v0+b*dv)],10,(100,100,98),False)
        old=zone=='mid' and noise(-cu*.8+300,cv_*.8)>.05
        for a in range(nu):
            for b in range(nv):
                bu,bv=u0+(a+.5)*du,v0+(b+.5)*dv; W,D=du-14,dv-14; far=np.hypot(bu,bv)/R
                if zone=='sub' and r.random()<np.clip((far-.74)*2.4+noise(bu*1.7,bv*1.7)*.15,0,.92): yardtree(bu,bv,W,D,int(r.integers(2,14))); continue
                if zone=='tower':
                    if r.random()<.05: m.fill(bu,bv,W,D,LAWN,0,.8); m.fill(bu,bv,W*.5,D*.4,PV,0,.9); yardtree(bu,bv,W,D,22); m.lots.append((bu,bv,W*.5,D*.4,1.6)); continue
                    bold=big_ and not done['tv'] and core>.9
                    if bold: done['tv']=True
                    tower(bu,bv,W,D,core,bold)
                elif zone=='mid':
                    if r.random()<.05: m.fill(bu,bv,W,D,PV,0,.8); yardtree(bu,bv,W,D,14); m.lots.append((bu,bv,W*.7,D*.7,1.)); old and m.build(bu,bv,18,44,17,12,0,3) and m.build(bu,bv-26,9,9,38,12,0,3); continue
                    hb=(13+3*r.random()+core*14) if old else (15+core*70+r.uniform(0,9)); m.fill(bu,bv,W-24,D-24,(106,118,74),0,.8); x,y=W/2,D/2
                    row(bu-x,bv-y,bu+x,bv-y,1,old,hb,core); row(bu+x,bv+y,bu-x,bv+y,1,old,hb,core); row(bu+x,bv-y+15,bu+x,bv+y-15,1,old,hb,core); row(bu-x,bv+y-15,bu-x,bv-y+15,1,old,hb,core); yardtree(bu,bv,W-40,D-40,6)
                    if not old and r.random()<.14: h=hb*2.2+18; m.build(bu,bv,20,20,h,3 if r.random()<.5 else 2); clutter(bu,bv,20,20,h,0,3)
                else:
                    c_=max(3,int(W//20))
                    for q in range(c_):
                        for e in(-1,1):
                            pu,pv=bu-W/2+(q+.5)*W/c_,bv+e*D*.26; m.fill(pu,pv,W/c_-1.0,D/2-1.2,[(98,116,58),(110,120,70),(88,110,54),(124,122,84)][int(r.integers(4))],0,.7); m.fill(pu,pv+e*D*.12,2.6,D*.24,(136,132,122),0,.7)
                            if r.random()<.94: house(pu+r.uniform(-1.5,1.5),pv+r.uniform(-3,3),0 if r.random()<.7 else 1.571)
                            for _ in range(int(r.integers(0,4))): m.tree(pu+r.uniform(-9,9),pv+e*r.uniform(6,D*.22),r.uniform(5,11),int(r.random()<.75))
    for i,u in enumerate(us):
        for j in range(len(vs)-1):
            if ((i,j) in big)+((i-1,j) in big)>(np.hypot(u,vs[j]+250)>R*.78 and r.random()<.6): m.road([(u,vs[j]),(u,vs[j+1])],24,trees=19)
    for j,v in enumerate(vs):
        for i in range(len(us)-1):
            if j!=hw and ((i,j) in big)+((i,j-1) in big)>(np.hypot(us[i]+250,v)>R*.78 and r.random()<.6): m.road([(us[i],v),(us[i+1],v)],24,trees=17)
    m.road([(-2600,vs[hw]),(2600,vs[hw])],46,trees=22)
    # television tower on the edge of downtown
    u,v=cb-900*(1 if big_ else -.8),vs[hw]+210
    if m.ok(u,v): m.build(u,v,17,17,150 if big_ else 110,10,0,1); h=150 if big_ else 110; m.build(u,v,27,27,17,5,0,4,False,h); m.build(u,v,15,15,9,5,0,4,False,h+17); m.build(u,v,5,5,h*.55,11,0,0,False,h+26); m.lamps.append((*[float(z) for z in np.array(m.w(u,v))-[site['x'],site['z']]],h*1.55+28,3))
    def bridges(pts,wd):
        P=np.array([m.w(*q) for q in pts]); wv=np.array([samp(SDF,*q)<5 for q in P]); k=0
        while k<len(P):
            if wv[k]:
                e=k
                while e<len(P)-1 and wv[e]: e+=1
                a,b=P[max(0,k-2)],P[min(len(P)-1,e+1)]; L_=np.hypot(*(b-a)); c=(a+b)/2
                if 20<L_<420: B.append((m.g,c[0]-site['x'],c[1]-site['z'],L_+16,wd,2.6,np.arctan2(b[1]-a[1],b[0]-a[0]),14,0,next(q for q in T['sites'] if q['id']==site['id'])['h']-1.2))
                k=e
            k+=1
    if any(samp(SDF,*m.w(a_,b_))<0 for a_ in range(-1500,1501,150) for b_ in range(-1500,1501,30)):
        for u in us[1:-1]:
            if abs(u)<R*.9: bridges([(u,q) for q in np.arange(-1900,1900,12.)],22)
        for a_ in np.arange(-R,R,9.):
            for b_ in np.arange(-1900,1900,9.):
                x,z=m.w(a_,b_); d_=samp(SDF,x,z)
                if 27<d_<36 and r.random()<.8: m.tree(a_,b_,r.uniform(9,14),0 if r.random()<.5 else 1)
    # the edge of town frays into lanes, farmsteads and sheds
    for _ in range(30):
        a=r.uniform(0,6.28); p=[np.array([np.cos(a),np.sin(a)])*R*r.uniform(.78,.95)]; hd=a+r.uniform(-.6,.6)
        for _ in range(int(r.integers(5,11))): hd+=r.normal(0,.28); p.append(p[-1]+np.array([np.cos(hd),np.sin(hd)])*110)
        p=[q for q in p if np.abs(q).max()<2520 and m.ok(*q)]
        if len(p)<3: continue
        m.road(p,7,(112,110,104),False,(132,130,104),trees=26,lamp=False)
        for a_,b_ in zip(p[:-1],p[1:]):
            t=(b_-a_)/110; rt=np.arctan2(t[1],t[0])
            for e in np.arange(12,108,24):
                for sd in(-1,1):
                    if r.random()<.55: q=a_+t*e+np.array([-t[1],t[0]])*sd*r.uniform(15,22); house(*q,rt); yardtree(*q,34,34,3)
                    elif r.random()<.05: q=a_+t*e+np.array([-t[1],t[0]])*sd*34; m.fill(*q,54,44,(112,112,108),rt,.8); m.build(*q,24,38,8,13 if r.random()<.5 else 6,rt)
    m.finish()
