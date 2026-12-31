# Tree pictures. Every tree is grown: branches reach for light inside a crown, twigs carry some twenty thousand leaves, and each leaf knows how much sky it sees.
# Eight species, seen from three heights and two sides. First picture: surface direction in red and green, light reaching the leaf in blue, coverage in alpha. Second: colour, as a multiple (up to 3) of the species' own green.
import numpy as np, cv2
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
C=320; COL=8; EL=[8,38,72]; ROW=6; SS=3; A=np.zeros((ROW*C,COL*C,4),np.float32); K=np.zeros((ROW*C,COL*C,3),np.float32)
def crown(r,k,n):                                                                       # points the branches grow towards: a full crown with bulges where the big limbs carry their leaves
    W,T,B0,mid,sh=[(.46,.94,.20,.44,1.9),(.35,.97,.18,.42,2.2),(.225,.99,.20,.36,1.6),(.40,.86,.12,.46,1.7)][k]; prof=lambda t:np.clip(1-np.abs((t-mid)/np.where(t<mid,mid+.10,1-mid+.03))**sh,0,1)**.62; ph=r.uniform(0,6.28,4)
    t=r.uniform(0,1,n*3); a=r.uniform(0,6.28,n*3); wob=1+.13*np.sin(a*2+ph[0]+t*3)+.10*np.sin(a*3+ph[1]-t*5)+.08*np.sin(t*9+ph[2]); q=np.sqrt(r.uniform(.06,1,n*3)); R=W*prof(t)*wob*q; P=np.stack([np.cos(a)*R,B0+t*(T-B0),np.sin(a)*R],1); m=26; tt=r.uniform(.05,.95,m); aa=np.arange(m)*2.399+ph[3]; Rl=W*prof(tt)*.80; c=np.stack([np.cos(aa)*Rl,B0+tt*(T-B0),np.sin(aa)*Rl],1); d,_=cKDTree(c).query(P); lim=[.125,.110,.085,.115][k]
    P=P[(d<lim*r.uniform(.75,1.15,len(P)))|(q<.45)]; P=P[:n]; return P[(np.hypot(P[:,0],P[:,2])<.485)&(P[:,1]<.99)&(P[:,1]>.12)],B0+.06
def broad(k,seed):
    r=np.random.default_rng(seed); pts,b0=crown(r,k,3600); N=[np.array([0,.0,0.])]; par=[-1]; lean=r.normal(0,.02,2)
    while N[-1][1]<b0*.92: N.append(N[-1]+np.array([lean[0]*.2+r.normal(0,.002),.02,lean[1]*.2+r.normal(0,.002)])); par.append(len(N)-2)
    alive=np.ones(len(pts),bool)
    for it in range(150):                                                              # space colonisation
        t=cKDTree(np.array(N)); d,i=t.query(pts[alive]); 
        if not len(d) : break
        near=d<.45; 
        if not near.any(): break
        g={}; q=pts[alive]
        for j in np.nonzero(near)[0]: v=q[j]-N[i[j]]; g.setdefault(int(i[j]),[]).append(v/(np.linalg.norm(v)+1e-9))
        add=0
        for j,v in g.items():
            v=np.mean(v,0)+r.normal(0,.10,3)+np.array([0,.06,0]); v/=np.linalg.norm(v)+1e-9; p=N[j]+v*.017; N.append(p); par.append(j); add+=1
        d2,_=cKDTree(np.array(N[-add:])).query(q); idx=np.nonzero(alive)[0]; alive[idx[d2<.026]]=False
        if len(N)>9000 or add==0: break
    N=np.array(N); par=np.array(par); w=np.zeros(len(N)); ch=np.zeros(len(N),int)
    for i in range(len(N)-1,0,-1): w[i]=max(w[i],1.); w[par[i]]+=w[i]*1.0; ch[par[i]]+=1
    rad=.0012*np.maximum(w,1)**.385; tips=np.nonzero((ch==0)|((w<4)&(r.random(len(N))<.5)))[0]; tips=tips[N[tips,1]>b0*.9]
    per=int(21000/max(len(tips),1)); L=np.repeat(N[tips],per,0)+r.normal(0,.0135,(len(tips)*per,3))*np.array([1.25,.85,1.25]); return N,par,rad,L,r
def conif(k,seed):
    r=np.random.default_rng(seed); k-=4; H=[.985,.97,.93,.985][k]; W=[.185,.225,.27,.13][k]; b0=[.05,.08,.36,.04][k]; N=[np.array([0,y,0.]) for y in np.arange(0,H,.02)]; par=[i-1 for i in range(len(N))]; L=[]; D=[]; m=[38,30,17,44][k]
    for i in range(m):
        t=(i+r.uniform(-.3,.3))/m; t=min(max(t,0),.995); y=b0+t*(H-b0); R=W*((1-t)**(.85 if k!=2 else .45))*(1 if k!=2 else .75+.5*r.random())+.010
        for b in range(int(([9,8,6,8][k])*(1-.45*t))+1):
            a=r.uniform(0,6.28); q=R*r.uniform(.70,1.06); dr=[.50,.38,-.10,.62][k]*(1-t*.6); s=np.linspace(0,1,9); px=np.cos(a)*q*s; pz=np.sin(a)*q*s; py=y-dr*q*s**1.35+(.10*q*np.maximum(s-.7,0) if k!=2 else 0); base=min(int(y/.02),len(N)-1); last=base
            for j in range(1,9): N.append(np.array([px[j],py[j],pz[j]])); par.append(last); last=len(N)-1
            n=int(74*(R/W)**1.15)+16 if k!=2 else 150; u=r.uniform(.10 if k!=2 else .22,1.03,n); side=r.normal(0,1,n)*(.20*q*(1.05-u)+.007 if k!=2 else .034); X=np.interp(u,s,px)-np.sin(a)*side; Z=np.interp(u,s,pz)+np.cos(a)*side; Y=np.interp(u,s,py)-np.abs(side)*.45+r.normal(0,.004 if k!=2 else .016,n); L.append(np.stack([X,Y,Z],1)); v=np.stack([np.cos(a)-np.sin(a)*np.sign(side)*.9,np.full(n,-.35),np.sin(a)+np.cos(a)*np.sign(side)*.9],1); D.append(v/np.linalg.norm(v,axis=1)[:,None])
    N=np.array(N); par=np.array(par); rad=np.where(np.hypot(N[:,0],N[:,2])<1e-6,.0125*(1-N[:,1]/H)+.002,.0018); return N,par,rad,np.concatenate(L),r,np.concatenate(D)
def light(P,G=56):                                                                     # share of the sky each point sees through the leaves, and which way is out
    g=np.zeros((G,G,G),np.float32); q=np.clip(((P+np.array([.5,0,.5]))*G).astype(int),0,G-1); np.add.at(g,(q[:,0],q[:,1],q[:,2]),1.); g=ndi.gaussian_filter(g,.8); g*=(1.0/np.percentile(g[g>.2],70)); o=np.zeros(len(P)); s0=(P+np.array([.5,0,.5]))*G-.5
    for d,w in (((0,1,0),.34),((.7,.7,0),.165),((-.7,.7,0),.165),((0,.7,.7),.165),((0,.7,-.7),.165)):
        a=np.zeros(len(P))
        for t in np.arange(1.2,26,1.5): a+=ndi.map_coordinates(g,(s0+np.array(d)*t).T,order=1,cval=0.)*1.5
        o+=w*np.exp(-a*.26)
    b=ndi.gaussian_filter(g,2.2); gr=np.stack([ndi.map_coordinates(x,s0.T,order=1) for x in np.gradient(b)],1); n=-gr/(np.linalg.norm(gr,axis=1)[:,None]+1e-6); return o,n
BARK=np.array([[.105,.088,.070],[.120,.112,.100],[.30,.29,.27],[.095,.080,.062],[.085,.062,.048],[.080,.066,.055],[.150,.085,.050],[.075,.060,.048]]); BG=np.array([[.058,.082,.023]]*4+[[.027,.046,.020]]*4)
for k in range(COL):
    for az in range(2):
        if k<4: N,par,rad,L,r=broad(k,500+k*7); D=None
        else: N,par,rad,L,r,D=conif(k,500+k*7)
        a=az*1.9+.3; c,s=np.cos(a),np.sin(a); Rm=np.array([[c,0,s],[0,1,0],[-s,0,c]]); N=N@Rm.T; L=L@Rm.T; D=None if D is None else D@Rm.T
        sky,out=light(L); m=len(L); rnd=r.standard_normal((m,3)); up=np.array([0,1,0.])
        nn=out*(.95 if k<4 else .55)+rnd*(.42 if k<4 else .20)+up*(.30 if k<4 else .75); nn/=np.linalg.norm(nn,axis=1)[:,None]
        hue=r.normal(0,1,m); tw=ndi.gaussian_filter(r.standard_normal((20,20,20)),1.6); tw/=tw.std(); clump=ndi.map_coordinates(tw,((L+np.array([.5,0,.5]))*19).T,order=1,mode='nearest'); hue=hue*.45+clump*.8
        col=np.stack([1+.20*hue+.10*sky,1+.09*hue+.08*sky,1-.05*hue],1)*(1+.12*r.standard_normal(m))[:,None]*([1.,.92,1.22,1.05,1.,.92,1.12,.9][k]); col=np.clip(col,.35,1.9)
        bright=np.clip(sky*1.25+.06,.05,1.05); size=(r.uniform(.0052,.0098,m)*[1.1,1.,.85,1.05][k]) if k<4 else r.uniform(.0060,.0112,m)*[1,1.05,1.0,.85][k-4]
        # wood, as short rounded pieces
        W_=[];Wn=[];Wr=[]
        for i in range(1,len(N)):
            if rad[i]<.0019 and k<4 and r.random()<.6: continue
            p0,p1=N[par[i]],N[i]; l=np.linalg.norm(p1-p0); t=max(1,int(l/max(rad[i]*.8,.003)))
            for j in range(t): W_.append(p0+(p1-p0)*(j+.5)/t); Wr.append(rad[i]*1.05)
        W_=np.array(W_); Wr=np.array(Wr); P=np.concatenate([L,W_])-np.array([0,.5,0]); isw=np.r_[np.zeros(m,bool),np.ones(len(W_),bool)]; ws,_=light(np.concatenate([L,W_])); ws=ws[m:]
        for row,e in enumerate(EL):
            e=np.radians(e); f=np.array([0,-np.sin(e),-np.cos(e)]); u=np.array([0,np.cos(e),-np.sin(e)]); X=P[:,0]; Y=P@u; Z=P@f; R=C*SS; img=np.zeros((R,R,4),np.float32); im2=np.zeros((R,R,4),np.float32)
            nx=np.r_[nn[:,0],np.zeros(len(W_))]; ny=np.r_[nn@u,np.zeros(len(W_))]; B=np.r_[bright,np.clip(ws*.9+.05,.05,.8)]; bc=BARK[k]*.62/BG[k]; bc=bc*min(1,2.9/bc.max()); cc=np.concatenate([col,np.tile(bc,(len(W_),1))*(1+r.normal(0,.12,len(W_)))[:,None]]); cc=np.clip(cc/3,0,1); sz=np.r_[size,Wr]
            if D is not None: dx=D[:,0]; dy=D@u; ang=np.degrees(np.arctan2(-dy,dx)); ang=np.r_[ang,np.zeros(len(W_))]
            else: ang=np.r_[r.uniform(0,180,m),np.zeros(len(W_))]
            cx=((X+.5)*R*16).astype(int); cy=((.5-Y)*R*16).astype(int); ra=np.maximum(8,(sz*R*16).astype(int)); asp=np.r_[np.full(m,.55 if k<4 else .30),np.ones(len(W_))]
            for i in np.argsort(-Z):
                ax=(int(ra[i]),max(6,int(ra[i]*asp[i]))); q=(int(cx[i]),int(cy[i])); g=int(ang[i]); cv2.ellipse(img,q,ax,g,0,360,(float(nx[i]*.5+.5),float(ny[i]*.5+.5),float(B[i]),1.),-1,cv2.LINE_8,4); cv2.ellipse(im2,q,ax,g,0,360,(float(cc[i,0]),float(cc[i,1]),float(cc[i,2]),1.),-1,cv2.LINE_8,4)
            y0,x0=(row+az*3)*C,k*C
            for im,T in ((img,A),(im2,K)):
                al=im[...,3:]; q=cv2.resize(im*al,(C,C),interpolation=cv2.INTER_AREA); a_=q[...,3:]; mm=q[...,:3]/np.maximum(a_,1e-3); fil=q[...,:3].copy(); wa=a_[...,0].copy(); tot=fil.copy(); tw_=wa.copy()
                for g in (2,5,12,30): tot+=cv2.GaussianBlur(fil,(0,0),g)*.05; tw_+=cv2.GaussianBlur(wa,(0,0),g)*.05
                res=np.where(a_>.4,mm,tot/np.maximum(tw_,1e-4)[...,None]); T[y0:y0+C,x0:x0+C]=np.dstack([res,a_[...,0]]) if T is A else res
    print(k,len(L),'leaves',len(N),'branches',flush=True)
A=np.clip(A,0,1); K=np.clip(K,0,1); np.save('trees.npy',(A*255).astype(np.uint8)); np.save('treesC.npy',(K*255).astype(np.uint8))
bg=np.array([.30,.42,.60]); Ld=np.array([.55,.55,.62]); n=np.dstack([A[...,0]*2-1,A[...,1]*2-1]); nz=np.sqrt(np.clip(1-(n**2).sum(-1),0,1)); l=np.clip(n[...,0]*Ld[0]+n[...,1]*Ld[1]+nz*Ld[2],0,1); base=np.zeros(A.shape[:2]+(3,)); 
for k in range(8): base[:,k*C:(k+1)*C]=BG[k]
im=base*K*3*((l*7*np.clip(A[...,2]*1.4-.1,0,1))[...,None]*np.array([1,.86,.66])+(A[...,2:3]*1.6)*np.array([.8,1,1.3])); im=im*A[...,3:]+bg*(1-A[...,3:]); cv2.imwrite('v_tree.png',(np.clip(im[...,::-1],0,1)**(1/2.2)*255).astype(np.uint8))
