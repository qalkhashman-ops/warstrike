# Fireballs from a small fluid simulation: burning fuel expands, rises, rolls up and cools into soot. Filmed once here, played back in the game.
# usage: boom.py VARIANT OUTDIR   (0-2 in the air, 3 on the ground), then boom.py join OUTDIR. 32 frames each. R heat, G how much it hides, B light from above.
import numpy as np, cv2, sys
from scipy import ndimage as ndi, fft
def vol(seed,m=16): g=np.random.default_rng(seed).random((m,m,m)).astype(np.float32); return ndi.zoom(np.pad(g,2,mode='wrap'),4,order=3,mode='grid-wrap',grid_mode=True)[8:-8,8:-8,8:-8]
ss=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
def sim(v):
    ground=v==3; N=88; H=1.18; h=2*H/N; r=np.random.default_rng(40+v*7); ax=((np.arange(N)+.5)*h-H).astype(np.float32); Y,X,Z=np.meshgrid(ax,ax,ax,indexing='ij') # Y up
    y0=-H+.10 if ground else -.06; T=np.zeros((N,)*3,np.float32); n0=vol(v+1)
    smp=lambda q,f,o=0.:ndi.map_coordinates(q,[((Y+o)*f*16)%64,((X+o)*f*16)%64,((Z+o)*f*16)%64],order=1,mode='grid-wrap')
    for _ in range(22): c=r.normal(0,.070,3); c[0]=abs(c[0])*.6 if ground else c[0]; R=r.uniform(.04,.10); d=np.sqrt((Y-y0-c[0])**2+(X-c[1])**2+(Z-c[2])**2); T=np.maximum(T,np.clip((R-d)/.03+.5,0,1))
    T*=.75+.5*smp(n0,.9); S=T.copy(); dirs=r.normal(size=(9,3)); dirs/=np.linalg.norm(dirs,axis=1)[:,None]; dirs[:,0]=np.abs(dirs[:,0]) if ground else dirs[:,0]; q=np.sqrt((Y-y0)**2+X**2+Z**2)+1e-6
    fan=sum(a*np.exp(((Y-y0)*d[0]+X*d[1]+Z*d[2])/q*5-5) for d,a in zip(dirs,r.uniform(.6,2.6,9))); amp=3.4*np.clip(1-q/.34,0,1)*fan; U=[amp*(Y-y0)/q,amp*X/q,amp*Z/q]; C=[Y.copy(),X.copy(),Z.copy()]; idx=np.indices((N,)*3).astype(np.float32)
    k=2-2*np.cos(np.pi*np.arange(N)/N); K=-(k[:,None,None]+k[None,:,None]+k[None,None,:])/h**2; K[0,0,0]=1
    def adv(f,dt,mode='nearest'): p=[idx[i]-dt/h*U[i] for i in range(3)]; return [ndi.map_coordinates(g,p,order=1,mode=mode).astype(np.float32) for g in f]
    def project(D):
        div=sum(np.gradient(U[i],h,axis=i) for i in range(3))-D; p=fft.idctn(fft.dctn(div,type=2,workers=-1)/K,type=2,workers=-1).astype(np.float32)
        for i in range(3): U[i]=U[i]-np.gradient(p,h,axis=i)
    at=[((i+.35)/31.35)**(1/.72) for i in range(32)]; t=0.; out=[]; fr=0; step=0
    while fr<32:
        dt=.0035 if t<.06 else .007 if t<.2 else .0125; dt=min(dt,max(at[fr]-t,1e-3)); t+=dt; step+=1
        D=(112 if not ground else 104)*np.exp(-t/.052)*np.clip(T*1.4,0,1)*(.25+1.5*np.clip(smp(n0,1.9,t*.7),0,1)**1.5); w=[np.gradient(U[2],h,axis=1)-np.gradient(U[1],h,axis=2),np.gradient(U[0],h,axis=2)-np.gradient(U[2],h,axis=0),np.gradient(U[1],h,axis=0)-np.gradient(U[0],h,axis=1)] # axes: 0 up, 1 x, 2 z
        m=np.sqrt(sum(a*a for a in w)); g=[np.gradient(m,h,axis=i) for i in range(3)]; gl=np.sqrt(sum(a*a for a in g))+1e-3; n=[a/gl for a in g]; e=.62*h*(9 if t<.3 else 5)
        F=[n[1]*w[2]-n[2]*w[1],n[2]*w[0]-n[0]*w[2],n[0]*w[1]-n[1]*w[0]]
        for i in range(3): U[i]=(U[i]+dt*e*F[i])*np.exp(-dt*(.9 if ground else 1.5)*(1+4*(t<.12)))
        U[0]+=dt*(T*(6.2 if ground else 2.6)-S*(.25 if ground else .15))*(t>.03)
        project(D); f=adv([*U,T,S,*C],dt); U[:]=f[:3]; T,S=f[3],f[4]; C=f[5:]; T*=np.exp(-dt*(1.15+2.6*T**2)*(1 if t>.05 else .2)); S=np.clip(S+dt*1.6*T*(t<.35),0,1.6)*np.exp(-dt*.25)
        if t>=at[fr]-1e-6: out.append([a.astype(np.float32).copy() for a in (T,S,*C)]); fr+=1
        if step%20==0: print(v,'step',step,'t',round(t,3),'frames',fr,'T',round(float(T.max()),2),'size',round(float((S>.05).mean()**(1/3)),2),flush=True)
    return out,N,H,ground
def film(v,O):
    out,N,H,ground=sim(v); M=176; nz=[vol(60+i) for i in range(4)]; lim=.86 if not ground else 1.; lin=((np.arange(M)+.5)/M*2-1)*lim; cy=(lin[::-1] if not ground else lin[::-1]+(-H+lim)); to=lambda q:(q+H)/(2*H)*N-.5; G=np.meshgrid(to(cy),to(lin),to(lin),indexing='ij'); res=np.zeros((32,256,256,3),np.float32)
    for i,(T,S,a,b,c) in enumerate(out):
        t=((i+.35)/31.35)**(1/.72); s=lambda q:ndi.map_coordinates(q,G,order=1,mode='constant').astype(np.float32); T,S,a,b,c=s(T),s(S),s(a),s(b),s(c); on=S>.004; fine=np.zeros_like(S); w=0
        m=.55; SP=[cy[:,None,None]-t*.25,lin[None,:,None],lin[None,None,:]]; SP=[np.broadcast_to(q,(M,)*3) for q in SP]
        for j,(f,am) in enumerate(((4.2,.50),(9.,.34),(19,.22),(38,.12))): p=[((q*m+g*(1-m))[on]*f*16/4+j*9)%64 for q,g in zip((a,b,c),SP)]; fine[on]+=am*np.abs(ndi.map_coordinates(nz[j],p,order=1,mode='grid-wrap')*2-1)*2.1; w+=am
        fine/=w; old=ss(.30,1.,t); den=np.clip((S*2.6-fine*(1.05+.9*old)*(1-.25*np.clip(T,0,1))-.10*(S<.3)-.25*old)*1.5,0,1); den*=1-.96*ss(.70,1.0,t); e=np.minimum(1-np.abs(np.linspace(-1,1,M)),1); 
        for axis in (1,2): sh=[1,1,1]; sh[axis]=M; den*=np.clip(e.reshape(sh)/.07,0,1)
        sh=np.ones(M); sh[:12]=np.linspace(0,1,12); sh[-12:]=1 if ground else np.linspace(1,0,12); den*=sh[:,None,None]
        heat=np.clip(T*(2.1+.9*np.exp(-t*9))-fine*(1.0+.7*t)*(1-.55*np.exp(-t*14)),0,1.3)*np.clip(1.3-t*.8,0,1); k=34*(1-.5*t); dl=2/M; cs=lambda q,ax,rev:np.flip(np.cumsum(np.flip(q,ax),ax),ax) if rev else np.cumsum(q,ax)
        view=np.exp(-(np.cumsum(den,2)-den)*dl*k); al_=view*(1-np.exp(-den*dl*k)); al=al_.sum(2); tau=(cs(den,0,False)*.62+cs(den,1,True)*.30+cs(den,2,False)*.22)*dl*k*.27; L=(al_*(.62*np.exp(-tau)+.26*np.exp(-tau*.25)+.12*np.exp(-tau*.06))).sum(2)/np.maximum(al,1e-3); L*=.60+.62*((al_*np.clip(1-fine,0,1)).sum(2)/np.maximum(al,1e-3))
        res[i]=np.clip(cv2.resize(np.dstack([(al_*heat).sum(2)/1.3,al,np.clip(L,0,1)]).astype(np.float32),(256,256),interpolation=cv2.INTER_CUBIC),0,1)
        if i%8==0: print(v,'frame',i,flush=True)
    np.save(f'{O}/boom{v}.npy',(res*255).astype(np.uint8)); look(res,f'{O}/look{v}.png')
def look(A,f): # roughly as the game shows it
    T=A[...,0:1]*1.3; al=A[...,1:2]; em=np.concatenate([T**1.5*3.2,T**2.4*1.75,T**4.2*.85],-1)*2.2; im=(np.array([.34,.31,.29])*.6*A[...,2:]**2*2.2*al+np.array([.10,.11,.13])*al+em)+np.array([.30,.44,.66])*(1-al); im=im/(1+im*.45); pick=[0,1,2,4,6,8,11,14,17,20,24,28]; cv2.imwrite(f,(np.clip(np.vstack([np.hstack([im[i] for i in pick[j:j+6]]) for j in (0,6)]),0,1)[...,::-1]**.6*255).astype(np.uint8))
if __name__=='__main__':
    O=sys.argv[2]
    if sys.argv[1]!='join': film(int(sys.argv[1]),O)
    else:
        A=np.zeros((4096,2048,3),np.uint8)
        for v in range(4):
            B=np.load(f'{O}/boom{v}.npy')
            for i in range(32): A[(v*4+i//8)*256:(v*4+i//8)*256+256,(i%8)*256:(i%8)*256+256]=B[i]
        cv2.imwrite(f'{O}/boom.jpg',A[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,90,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
