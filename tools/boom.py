# Two fireballs rendered as 3D volumes: billowing soot lobes with fire showing through the cracks. 32 frames each. R heat, G alpha, B baked light.
import numpy as np, cv2
from scipy import ndimage as ndi
N=120; ax=((np.arange(N)+.5)/N*2-1).astype(np.float32); Z,Y,X=np.meshgrid(ax,-ax,ax,indexing='ij'); X,Y,Z=X.copy(),Y.copy(),Z.copy()
def vol(seed,m=16): # periodic value noise volume
    g=np.random.default_rng(seed).random((m,m,m)).astype(np.float32); return ndi.zoom(np.pad(g,2,mode='wrap'),4,order=3,mode='grid-wrap',grid_mode=True)[8:-8,8:-8,8:-8]
V=[vol(s) for s in range(8)]
def smp(v,x,y,z): return ndi.map_coordinates(v,[(z*4)%64,(y*4)%64,(x*4)%64],order=1,mode='grid-wrap')
def billow(x,y,z,t,s):
    o=0;a=.5;f=1.
    for i in range(4):
        n=smp(V[(s+i)%8],x*f+i*3.1,y*f-t*(.5+i*.25),z*f+i*1.7); o=o+a*np.abs(n*2-1)*1.7; a*=.52; f*=2.05
    return o
ss=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
def frame(i,ground,seed):
    t=(i+.6)/32; R=.80*(1-np.exp(-t*7.5))*(.80+.20*t)+.05; rise=(.10+.42*t**.8)*(1 if ground else .22)-(.62 if ground else .05); yy=Y-rise
    if ground:   # stalk + cap that rolls outward as it climbs
        k=ss(.05,.6,t); w=1-.42*k*ss(.1,-.75,yy); px=X/(R*.86*w); py=yy/(R*(.80+.12*k)); pz=Z/(R*.86*w)
    else: px,py,pz=X/R,yy/(R*.92),Z/R
    r=np.sqrt(px*px+py*py+pz*pz); q=1.9; b=billow(px*q+seed,py*q,pz*q+seed*2,t*1.1,seed); big=smp(V[(seed+5)%8],px*1.1+seed,py*1.1,pz*1.1+t)
    surf=.62+.42*b+.26*(big-.5); d=surf-r; soft=.05+.16*t*t; den=np.clip(d/soft+.15,0,1)
    age=ss(.45,1.,t); den*=np.clip(1-age*(.55+.9*(1-b)),0,1); den*=1-.75*ss(.75,1.02,t)
    if ground: den*=ss(-.99,-.93,Y)
    edge=np.minimum(np.minimum(1-np.abs(X),1-np.abs(Y)),1-np.abs(Z)); den*=np.clip(edge/.08,0,1)
    heat=np.clip(1.6*np.exp(-t*3.0)+(.66-b*1.3)*np.exp(-t*1.9)*1.6-r*.35*ss(.02,.2,t)-.10-t*.30,0,1.3); k=30*(1-.55*t); dl=2/N
    cs=lambda a,x,rev:np.flip(np.cumsum(np.flip(a,x),x),x) if rev else np.cumsum(a,x)
    view=np.exp(-(np.cumsum(den,0)-den)*dl*k); w=view*(1-np.exp(-den*dl*k)); al=w.sum(0)
    tau=(cs(den,1,False)*.6+cs(den,2,True)*.35+cs(den,0,False)*.25)*dl*k*.55; L=(w*(.6*np.exp(-tau)+.28*np.exp(-tau*.25)+.12*np.exp(-tau*.06))).sum(0)/np.maximum(al,1e-3); L*=.62+.5*((w*np.clip(b,0,1)).sum(0)/np.maximum(al,1e-3))
    return np.dstack([(w*heat).sum(0)/1.3,al,np.clip(L,0,1)])
A=np.zeros((2048,2048,3),np.float32)
for v in range(2):
    for i in range(32): A[(v*4+i//8)*256:(v*4+i//8)*256+256,(i%8)*256:(i%8)*256+256]=np.clip(cv2.resize(frame(i,v==1,3+v*4).astype(np.float32),(256,256),interpolation=cv2.INTER_CUBIC),0,1)
np.save('boom.npy',(A*255).astype(np.uint8)); T=A[...,0:1]*1.3; al=A[...,1:2]; em=np.concatenate([T**1.5*3.2,T**2.4*1.7,T**4.2*.8],-1); im=(np.array([.34,.31,.29])*A[...,2:]*1.3*al+em)+np.array([.42,.52,.66])*(1-al); im=im/(1+im*.35); cv2.imwrite('v_boom.png',cv2.resize((np.clip(im[...,::-1],0,1)*255).astype(np.uint8),(1500,1500),interpolation=cv2.INTER_AREA))
