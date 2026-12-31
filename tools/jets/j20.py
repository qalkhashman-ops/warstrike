import sys; stage=sys.argv[1] if len(sys.argv)>1 else 'all'; sys.argv=['x','none','none']; exec(open('/home/claude/bake/b2.py').read().split("if __name__")[0]); exec(open('/home/claude/bake/cut.py').read().split("if __name__")[0]); import cv2, os
if stage in('all','slim'):
    R={k:m for k,m in pickle.load(open('out/j20.raw.pkl','rb')).items() if len(m['I'])}
    for m in R.values():
        P,N,I=m['P'],m['N'],m['I']; f=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]); s=np.zeros(len(P)); [np.add.at(s,I[:,k],np.einsum('ij,ij->i',f,N[I[:,k]])) for k in range(3)]; N[s<0]*=-1
    TGT={'body|skin|grey':21000,'body|skin|Material.007':1300,'body|skin|Material.008':1500,'body|skin|Material.001':2400,'body|skin|grey.012':800,'body|skin|grey.001':700,'body|glass|Basic_Glass.001':1100}
    pw,b,pg=page(); r=pg.evaluate("o=>slim(o)",{k:dict(p=E(m['P'],np.float32),n=E(m['N'],np.float32),u=E(m['U']*0,np.float32),i=E(m['I'],np.uint32),t=TGT.get(k,99999)) for k,m in R.items()}); b.close(); pw.stop()
    S={k:dict(P=D(v['p'],np.float32).reshape(-1,3),N=D(v['n'],np.float32).reshape(-1,3),U=D(v['u'],np.float32).reshape(-1,2),I=D(v['i'],np.uint32).reshape(-1,3).astype(np.int64)) for k,v in r.items()}; pickle.dump(S,open('out/j20.slim.pkl','wb')); print({k:len(m['I']) for k,m in S.items() if len(m['I'])>300})
S=pickle.load(open('out/j20.slim.pkl','rb')); N_=4096; SU=.965/21.2; SV=1/32.2; rng=np.random.default_rng(7)
# atlas rows, in metres from the top: wings and body from above, from below, left side, right side
ROW={'top':6.8,'bot':20.4,'sL':28.6,'sR':31.0}
uz=lambda z:(z+10.6)*SU+.0175
def uv(kind,P):
    x,y,z=P[...,0],P[...,1],P[...,2]
    if kind=='top': return np.stack([uz(z),(ROW['top']+x)*SV],-1)
    if kind=='bot': return np.stack([uz(z),(ROW['bot']+x)*SV],-1)
    return np.stack([uz(z),(ROW[kind]-y*1.0)*SV],-1)
# fins and small parts live in the empty corners beside the nose
FIN={('L',1):(.03,.004),('R',1):(.03,(6.8+2.35)*SV+.004),('L',-1):(.03,(20.4-6.7)*SV+.004),('R',-1):(.03,(20.4+2.35)*SV+.004)}
FS=.0675                                    # fin scale, 1/m
def finuv(P,sf,face): u0,v0=FIN[(sf,face)]; s=np.hypot(np.abs(P[...,0])-1.85,P[...,1]-.16); return np.stack([u0+(P[...,2]-6.9)*FS,v0+(2.45-s)*.042],-1)
SW={'dark':(.04,.114),'vent':(.11,.114),'glow':(.18,.114),'red':(.25,.114)}  # swatches
OUT={}; TRI=[]                              # TRI: uv triangle and paint class for the painter
KC=lambda t:{'grey':0,'grey.003':0,'grey.011':1,'grey.012':0,'grey.001':0,'Material.008':2,'Material.007':3,'Material.001':4}.get(t,7 if t in('Material.009','Material.024','Material.022','Material.020','Material.014','Material.099') else 8 if t=='Material.005' else 6 if t in('Material.026','Facade_Glass') else 5 if t.startswith('Material') else 1)
def add(key,P,Nn,U): 
    o=OUT.setdefault(key,dict(P=[],N=[],U=[])); o['P'].append(P); o['N'].append(Nn); o['U'].append(U)
for k,m in S.items():
    part,cls,tag=k.split('|'); P,Nn,I=m['P'][m['I']],m['N'][m['I']],m['I']; f=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); f/=np.linalg.norm(f,axis=1,keepdims=True)+1e-12; c=P.mean(1); kc=KC(tag)
    if cls=='glass': add(f'{part}|glass',P,Nn,np.full((len(I),3,2),.34)); continue
    if cls=='dark' : add(f'{part}|dark',P,Nn,np.full((len(I),3,2),SW['dark'])+.004); continue
    if cls=='metal':
        s=1 if part.endswith('R') else -1; cx_,cy_=s*.815,-.245; a=np.arctan2(P[...,1]-cy_,P[...,0]-cx_); a0=a[:,:1]; a=a0+(a-a0+np.pi)%(2*np.pi)-np.pi; inn=((c[:,0]-cx_)*f[:,0]+(c[:,1]-cy_)*f[:,1])<0; v=((a/(2*np.pi))%1); v=np.where((v.max(1)-v.min(1)>.5)[:,None]&(v<.5),v+1,v); v0=np.where(inn,.5345,.3925)[:,None]; add(f'{part}|metal',P,Nn,np.stack([.03+(P[...,2]-8.55)*.155,v0+np.clip(v,0,1.0)*.032],-1)); continue
    if kc in(7,8): add(f'{part}|skin',P,Nn,np.full((len(I),3,2),0.)+np.array(SW['glow' if kc==7 else 'red'])+.004); continue
    if part[:3]=='fin':
        sf=part[3]; sd=1 if sf=='R' else -1; face=np.where(f[:,0]*sd>0,1,-1); U=np.where((face==1)[:,None,None],finuv(P,sf,1),finuv(P,sf,-1)); add(f'{part}|skin',P,Nn,U); TRI+=[(kc,u,2) for u in U]; continue
    vent=(np.abs(c[:,0])>1.86)&(c[:,1]<.02)&(c[:,2]>7.2)&(np.abs(f[:,0])>.55); wing=(np.abs(c[:,0])>1.95)|(part[:3]=='can')
    kind=np.where(np.abs(f[:,1])>.52,np.where(f[:,1]>0,0,1),np.where(wing,np.where(f[:,1]>=0,0,1),np.where(f[:,0]<0,2,3))); U=np.zeros((len(I),3,2))
    for q,nm in enumerate(('top','bot','sL','sR')): U[kind==q]=uv(nm,P[kind==q])
    U[vent]=np.array(SW['vent'])+.002+np.stack([(P[vent][...,2]-7.2)*.008,(P[vent][...,1]+1)*.012],-1)
    add(f'{part}|skin',P,Nn,U); TRI+=[(kc,u,int(q)) for u,q,w in zip(U,kind,vent) if not w]
M={k:dict(P=np.concatenate(o['P']).reshape(-1,3).astype(np.float32),N=np.concatenate(o['N']).reshape(-1,3).astype(np.float32),U=np.concatenate(o['U']).reshape(-1,2).astype(np.float32)) for k,o in OUT.items()}
for m in M.values(): m['I']=np.arange(len(m['P'])).reshape(-1,3)
# ------------------------------------------------------------------ paint
N=N_; K=np.full((N,N),255,np.uint8); sh=4
def poly(img,u,c): cv2.fillConvexPoly(img,np.round((u*N-.5)*(1<<sh)).astype(np.int32),int(c),cv2.LINE_8,sh); cv2.polylines(img,[np.round((u*N-.5)*(1<<sh)).astype(np.int32)],True,int(c),1,cv2.LINE_8,sh)
for kc in (0,1,2,3,5,4,6):
    for t,u,_ in TRI:
        if t==kc: poly(K,u,kc)
c3=lambda r,g,b:np.array([b,g,r],np.float32)
COL={0:c3(108,114,120),1:c3(108,113,117),2:c3(137,142,145),3:c3(92,97,102),4:c3(66,69,73),5:c3(88,92,95),6:c3(24,25,27)}
al=np.zeros((N,N,3),np.float32); al[:]=COL[0]
for kc,cl in COL.items(): al[K==kc]=cl
soft=cv2.GaussianBlur(al,(0,0),1.1); al=soft
def noise(sx,sy,seed,oct=3):
    o=np.zeros((N,N),np.float32); a=1.; q=0
    for i in range(oct): r=np.random.default_rng(seed+i).random((max(2,int(sy*2**i)),max(2,int(sx*2**i)))).astype(np.float32); o+=a*cv2.resize(r,(N,N),interpolation=cv2.INTER_CUBIC); q+=a; a*=.55
    return o/q
line=np.zeros((N,N),np.float32); rv=np.zeros((N,N),np.float32); ln8=np.zeros((N,N),np.uint8); tone=np.ones((N,N),np.float32)
def seam(kind,pts,w=2,rivet=True):          # pts in metres: (z, x) for top and bottom, (z, y) for the sides
    q=np.array([(uz(z),(ROW[kind]+(v if kind in('top','bot') else -v))*SV) for z,v in pts]); cv2.polylines(ln8,[np.round((q*N-.5)*16).astype(np.int32)],False,255,w,cv2.LINE_AA,4)
    if rivet:
        for a,b in zip(q[:-1],q[1:]):
            L=np.hypot(*(b-a))*N
            if L<30: continue
            t=(b-a)*N/L; n=np.array([-t[1],t[0]])*7
            for s in np.arange(6,L-5,9.):
                for sd in (-1,1): p=a*N+t*s+n*sd; x,y=int(p[0]),int(p[1]); rv[max(0,y):y+2,max(0,x):x+2]=1
def saw(z,v0,v1,t=.16,d=.09):               # serrated edge across the airflow, as on real stealth jets
    n=max(1,int(round(abs(v1-v0)/t))); vs=np.linspace(v0,v1,2*n+1); return [(z+(d if i%2 else 0),v) for i,v in enumerate(vs)]
def door(kind,z0,z1,v0,v1,t=.16,d=.08,shade=None):
    a=saw(z0,v0,v1,t,-d); b=saw(z1,v0,v1,t,d); seam(kind,a+b[::-1]+[a[0]])
    if shade: q=np.array([(uz(z),(ROW[kind]+(v if kind in('top','bot') else -v))*SV) for z,v in a+b[::-1]]); cv2.fillPoly(tone,[np.round(q*N).astype(np.int32)],shade)
for sd in (-1,1):
    X=lambda l:[(z,x*sd) for z,x in l]
    for f_ in ('top','bot'):                # wings
        seam(f_,X([(2.55,2.35),(6.15,6.15),(7.05,6.42)])); seam(f_,X([(3.2,2.5),(7.2,2.5)])); seam(f_,X([(4.4,2.5),(7.1,5.05)]),1); seam(f_,X([(5.05,3.55),(7.25,3.55)])); seam(f_,X([(5.9,4.62),(7.35,4.62)])); seam(f_,X([(6.55,5.6),(7.15,5.6)])); seam(f_,X([(7.68,2.9),(7.38,4.62),(7.18,6.45)]),2); seam(f_,X([(3.7,2.5),(5.05,3.55),(6.5,5.6)]),1)
        seam(f_,X([(-2.9,2.35),(-1.25,3.75)]),1); seam(f_,X([(-3.0,2.75),(-1.4,2.75)]),1)
    # body, upper side
    seam('top',X([(-4.3,1.15),(-2.2,1.45),(1.5,1.62),(6.8,1.7),(8.9,1.62)])); seam('top',X([(-4.6,.62),(-1.5,.78),(4.0,.8),(8.7,.78)]))
    for z0,z1,a,b in ((-3.9,-2.8,.12,.6),(-2.3,-.9,.85,1.35),(-.6,.8,.14,.7),(1.2,2.6,.88,1.5),(3.2,4.5,.14,.72),(4.8,6.4,.9,1.6),(6.6,7.6,.2,.72)): door('top',z0,z1,a*sd,b*sd)
    # body, lower side
    seam('bot',X([(-3.6,1.12),(1.8,1.16),(8.4,1.2)])); door('bot',2.6,4.6,.12*sd,.95*sd,shade=.97); door('bot',5.0,6.6,.12*sd,.95*sd); door('bot',6.9,8.0,.2*sd,.9*sd); door('bot',2.3,4.3,1.25*sd,1.7*sd,.15); door('bot',-7.6,-5.6,.02*sd,.36*sd,.17)
    S_='sR' if sd>0 else 'sL'               # sides
    seam(S_,[(-8.95,.05),(-6.2,.16),(-4.2,.18)]); seam(S_,[(-4.2,.1),(1.5,.12),(8.4,.06)]); seam(S_,[(-4.0,-.72),(2.4,-.78),(8.2,-.6)]); door(S_,-8.3,-7.6,-.45,-.1,.12); door(S_,-6.0,-5.1,-.55,-.05,.16); door(S_,-3.6,-2.4,-.6,-.1,.16); door(S_,2.3,3.9,-.62,-.12,.16); door(S_,4.4,5.9,-.3,0,.15); door(S_,6.4,7.6,-.6,-.1,.16)
for z in (-8.35,-4.75,-3.95,-2.55,-.75,.95,2.85,4.65,6.5,8.05): seam('top',saw(z,-1.0,1.0,.33,.10))
for z in (-8.5,-5.3,-3.2,2.2,4.8,6.75,8.2): seam('bot',saw(z,-1.1,1.1,.31,.10))
for S_ in ('sL','sR'):
    for z in (-7.4,-5.0,-1.9,1.95,4.1,6.2,8.0): seam(S_,[(z,-.85),(z+.07,-.6),(z,-.35),(z+.07,-.1),(z,.1)])
for (sf,face) in FIN:                       # fins
    u0,v0=FIN[(sf,face)]; F=lambda z,s:((u0+(z-6.9)*FS)*N,(v0+(2.45-s)*.042)*N)
    for pts in ([(8.0,.3),(9.95,2.05),(10.1,2.05)],[(8.9,.25),(10.05,1.9)],[(8.35,.65),(9.75,.65)],[(8.75,1.05),(9.95,1.05)],[(9.2,1.5),(10.1,1.5)]): cv2.polylines(ln8,[np.round(np.array([F(*p) for p in pts])*16).astype(np.int32)],False,255,2,cv2.LINE_AA,4)
line=ln8.astype(np.float32)/255; solid=K<4
streak=noise(26,240,11); big_=noise(9,14,21); mid=noise(70,110,31); fine=noise(420,620,41,2)
w=(1+(big_-.5)*.17)*(1+(mid-.5)*.10)*(1+(fine-.5)*.055); g=np.clip((streak-.56)/.2,0,1)*np.clip((big_-.42)/.25,0,1); w*=1-.10*g
edge=cv2.GaussianBlur(line,(0,0),5); w*=1-.10*np.clip(edge*2.2,0,1)
hz=np.clip((np.arange(N)/N-uz(7.0))/(uz(8.8)-uz(7.0)),0,1)[None,:]; rows=np.arange(N)[:,None]/N
heat=hz*((np.abs(rows-ROW['top']*SV)<1.5*SV)|(np.abs(rows-ROW['bot']*SV)<1.5*SV)); w*=1-.13*heat*np.clip((mid-.35)*2.4,0,1)
al*=np.where(K<6,w*tone,1)[...,None]; al*=(1-.27*line*solid-.13*rv*solid*(line<.2))[...,None]
cv2.setNumThreads(4)
def put_text(kind,z,v,t,h,col,mirror,a=.8):  # low-visibility stencils
    im=np.zeros((60,60*len(t)+20),np.uint8); cv2.putText(im,t,(8,48),cv2.FONT_HERSHEY_DUPLEX,1.6,255,3,cv2.LINE_AA); xs=np.nonzero(im.max(0))[0]; im=im[8:54,xs[0]:xs[-1]+1]; H=int(h*SV*N); W=int(h*SU*N*im.shape[1]/im.shape[0]); im=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA)
    if mirror: im=im[:,::-1]
    x,y=int(uz(z)*N),int((ROW[kind]-v)*SV*N) if kind[0]=='s' else int((ROW[kind]+v)*SV*N); s=al[y:y+H,x:x+W]; q=(im/255.)[...,None]*a; s[:]=s*(1-q)+np.array(col,np.float32)*q
put_text('sL',-7.75,.27,'62017',.24,(66,176,196),False); put_text('sR',-7.75,.27,'62017',.24,(66,176,196),True)
r2=np.random.default_rng(9)
for _ in range(210):                        # tiny service marks give the size away
    kind=('top','bot','sL','sR')[r2.integers(4)]; z=r2.uniform(-8.2,8.0); v=r2.uniform(-1.4,1.4) if kind in('top','bot') else r2.uniform(-.8,0); x,y=int(uz(z)*N),int((ROW[kind]+(v if kind in('top','bot') else -v))*SV*N); a,b=r2.integers(6,20),r2.integers(3,6)
    if (K[y-2:y+b+2,x-2:x+a+2]==0).all(): al[y:y+b,x:x+a]=al[y:y+b,x:x+a]*.45+np.array(((168,172,172),(60,66,150),(170,176,176))[r2.integers(3)],np.float32)*.55
def swatch(n,cl,w_=.05,h_=.026): u,v=SW[n]; al[int((v-.003)*N):int((v+h_)*N),int((u-.004)*N):int((u+w_)*N)]=cl
swatch('dark',c3(30,32,34)); swatch('vent',c3(96,101,106)); swatch('glow',c3(150,186,150)); swatch('red',c3(150,40,34))
NZ=[np.s_[int(.391*N):int(.4275*N),int(.025*N):int(.30*N)],np.s_[int(.533*N):int(.5685*N),int(.025*N):int(.30*N)]]
for ni,nz in enumerate(NZ):
  a_=al[nz]; hh,ww=a_.shape[:2]; pet=(np.arange(hh)/N/.032*30)%1; lon=np.linspace(0,1,ww); a_[:]=c3(78,74,71)*(1+.28*(noise(40,160,51)[:hh,:ww]-.5))[...,None]; a_*=(1-.55*(np.abs(pet-.5)>.44))[:,None,None]; a_*=(1-.35*np.clip((lon-.35)/.6,0,1))[None,:,None]
  for lo in (.18,.36,.52): a_[:,int(lo*ww):int(lo*ww)+5]*=.55
  a_*=.42 if ni else 1
mask=(K<255); sw=np.zeros((N,N),bool); sw[int(.111*N):int(.14*N),int(.036*N):int(.30*N)]=1
for nz in NZ: sw[nz]=1
from scipy import ndimage as ndi
i=ndi.distance_transform_edt(~(mask|sw),return_distances=False,return_indices=True); al=al[i[0],i[1]]
h=-line*1.0+rv*.25; h=cv2.GaussianBlur(np.where(solid,h,0).astype(np.float32),(0,0),.9); gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3); gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3); wob=cv2.GaussianBlur(noise(60,90,61),(0,0),3); wx,wy=cv2.Sobel(wob,cv2.CV_32F,1,0,ksize=5)*3,cv2.Sobel(wob,cv2.CV_32F,0,1,ksize=5)*3
nr=np.dstack([np.full((N,N),250,np.float32),np.clip(128+gy*26+wy,30,226),np.clip(128-gx*26-wx,30,226)])
ro=150+(mid-.5)*46+(fine-.5)*22-20*g; ro=np.where(K==4,168,ro); me=np.full((N,N),10,np.float32); 
for nz in NZ: ro[nz]=112; me[nz]=165
orm=np.dstack([me,np.clip(ro,60,230),np.full((N,N),255,np.float32)])
for nm,im in (('albedo',al),('normal',nr),('orm',orm)): cv2.imwrite(f'out/j20.{nm}.png',np.clip(im,0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,3])
# ------------------------------------------------------------------ control surfaces
carve(M,'flap',*flap(2.92,7.62,4.62,7.37,-.4,.45)); carve(M,'ail',*flap(4.62,7.37,6.44,7.19,-.4,.45))
pickle.dump(M,open('out/j20.cut.pkl','wb')); print({k:len(m['I']) for k,m in M.items()})
put('j20',M,{'budget':{'skin':30300,'dark':3000,'glass':2000,'metal':6000}})
