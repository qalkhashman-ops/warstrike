# Volume-rendered puffs: 8 cumulus and 8 smoke billows, each lit from six directions so they can be relit in the shader for any view.
import numpy as np, cv2
from scipy import ndimage as ndi
def noise3(n,c,seed,oct=5):
    r=np.random.default_rng(seed); o=np.zeros((n,n,n),np.float32); a=1; t=0
    for i in range(oct):
        m=min(c*2**i,n); g=r.random((m+3,)*3).astype(np.float32); o+=ndi.zoom(g,(n/m),order=3 if m<40 else 1)[:n,:n,:n]*a; t+=a; a*=.55
        if m>=n//2: break
    return o/t
N=144; ax=(np.arange(N)+.5)/N*2-1; Zv,Y,X=np.meshgrid(ax,-ax,ax,indexing='ij'); Zv,Y,X=[a.astype(np.float32) for a in (Zv,Y,X)]
A1=np.zeros((2048,2048,4),np.uint8); A2=np.zeros((2048,2048,3),np.uint8)
def ms(tau): return .62*np.exp(-tau)+.26*np.exp(-tau*.28)+.12*np.exp(-tau*.07)
for q in range(16):
    r=np.random.default_rng(100+q); nz=noise3(N,4,q*7+1); nf=noise3(N,12,q*7+2,4)
    if q<8:
        d=np.full((N,)*3,9.,np.float32); W=(nf-.5)*.10+(nz-.5)*.16; bl=[]                       # signed distance to a cauliflower of spheres on spheres on spheres
        for b in range(r.integers(7,11)): t=r.uniform(-1,1); R=r.uniform(.2,.34)*(1.08-abs(t)*.5); bl.append((t*.55,-.5+R*.75+r.uniform(0,.42)*(1-abs(t))**.8,r.uniform(-.25,.25),R))
        for lv,(c_,f0,f1) in enumerate(((11,.38,.58),(5,.36,.55))):
            for (x,y,z,R) in list(bl if lv==0 else bl[-c2:]):
                for _ in range(c_): v=r.standard_normal(3); v[1]=abs(v[1])*1.1-.25; v/=np.linalg.norm(v); bl.append((x+v[0]*R*.86,y+v[1]*R*.86,z+v[2]*R*.86,R*r.uniform(f0,f1)))
            c2=len(bl)
            if lv==0: c2=int(c2*.92)
        ii=lambda c,R:(max(0,int((c-R+1)/2*N)),min(N,int((c+R+1)/2*N)+2))
        for (x,y,z,R) in bl:
            q_=R+.09; z0,z1=ii(z,q_); y0,y1=ii(-y,q_); x0,x1=ii(x,q_); s_=np.s_[z0:z1,y0:y1,x0:x1]; e=np.sqrt((X[s_]-x)**2+(Y[s_]-y)**2+(Zv[s_]-z)**2)-R; d[s_]=np.minimum(d[s_],e)
        base=np.clip((Y+.56+nz*.05)/.09,0,1); den=np.clip(-(d+W-.005)/.045,0,1)*base; k=34
    else:
        R=np.sqrt(X*X+Y*Y+Zv*Zv); den=np.clip((1-R/.86)*1.9-(1-nz)*1.25-(1-nf)*.75+.62,0,1); k=15
    fade=np.clip((1-np.maximum(np.maximum(abs(X),abs(Y)),abs(Zv)))/.1,0,1); den=den**1.1*fade; dl=2/N; dirs={}
    cs=lambda a,ax_,rev:np.flip(np.cumsum(np.flip(a,ax_),ax_),ax_) if rev else np.cumsum(a,ax_)
    sm=ndi.uniform_filter(den,3)
    T={'l':cs(sm,2,False),'r':cs(sm,2,True),'t':cs(sm,1,False),'b':cs(sm,1,True),'k':cs(sm,0,True),'f':cs(sm,0,False)}    # axis0: near -> far
    view=np.exp(-(np.cumsum(den,0)-den)*dl*k); w=view*(1-np.exp(-den*dl*k)); al=w.sum(0); out={d:(w*ms(t*dl*k*.8)).sum(0)/np.maximum(al,1e-3) for d,t in T.items()}
    up=lambda a:cv2.resize(a.astype(np.float32),(512,512),interpolation=cv2.INTER_CUBIC); rag=ndi.gaussian_filter(r.standard_normal((512,512)).astype(np.float32),1.6); rag/=rag.std(); al=np.clip(up(al),0,1); al=np.clip(al+rag*.07*al*(1-al)*4,0,1); y,x=(q//4)*512,(q%4)*512
    fl=lambda a:np.clip(up(a)*(1+rag*.02),0,1)*255
    A1[y:y+512,x:x+512]=np.dstack([fl(out['r']),fl(out['t']),fl(out['k']),al*255]).astype(np.uint8); A2[y:y+512,x:x+512]=np.dstack([fl(out['l']),fl(out['b']),fl(out['f'])]).astype(np.uint8)
np.save('puffA.npy',A1); np.save('puffB.npy',A2); s=np.array([.55,.7,.45]); s/=np.linalg.norm(s); a=A1/255.; b=A2/255.; li=(a[...,0]*s[0]**2+a[...,1]*s[1]**2+b[...,2]*s[2]**2)[...,None]*np.array([1,.93,.82])*1.25+a[...,1:2]*np.array([.3,.38,.5])*.6; bg=np.array([.36,.5,.68]); im=li*a[...,3:]+bg*(1-a[...,3:]); cv2.imwrite('v_cloud.png',cv2.resize((np.clip(im[...,::-1],0,1)**.8*255).astype(np.uint8),(1200,1200),interpolation=cv2.INTER_AREA))
