# Tiling 3D noise for the volumetric clouds. Red: billowy base shape (Perlin eroded by cells). Green: finer cells that fray the edges.
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
N=64; ax=(np.arange(N)+.5)/N; G=np.stack(np.meshgrid(ax,ax,ax,indexing='ij'),-1).reshape(-1,3)
def worley(c,s):
    r=np.random.default_rng(s); P=(np.stack(np.meshgrid(*[np.arange(c)]*3,indexing='ij'),-1)+r.random((c,c,c,3))).reshape(-1,3)/c; d,_=cKDTree(P,boxsize=1.0).query(G,workers=-1); return np.clip(1-d*c/1.05,0,1).reshape(N,N,N)
def perlin(c,s,o):
    r=np.random.default_rng(s); t=np.zeros((N,N,N)); a=1; q=0
    for i in range(o):
        m=c*2**i
        if m>N//2: break
        g=np.pad(r.random((m,m,m)),3,mode='wrap'); u=ndi.zoom(g,N/m,order=3,mode='grid-wrap',grid_mode=True); e=round(3*N/m); t+=u[e:e+N,e:e+N,e:e+N]*a; q+=a; a*=.55
    t/=q; return (t-t.min())/(t.max()-t.min())
rm=lambda v,a,b,c,d:c+(v-a)/(b-a)*(d-c)
w=worley(4,1)*.625+worley(8,2)*.25+worley(16,3)*.125; p=perlin(3,4,5); base=np.clip(rm(p,w*.0-(1-w)*.0+0,1,w*.55,1),0,1); base=(base-base.min())/(base.max()-base.min()); w2=worley(8,5)*.55+worley(16,6)*.28+worley(28,7)*.17; w2=(w2-w2.min())/(w2.max()-w2.min())
o=np.stack([base,w2],-1); o=(np.clip((o-np.percentile(o,1,axis=(0,1,2)))/(np.percentile(o,99,axis=(0,1,2))-np.percentile(o,1,axis=(0,1,2))),0,1)*255).astype(np.uint8); o.tofile('cloud3.bin'); print(o.mean((0,1,2)),o.std((0,1,2)))
