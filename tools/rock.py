# Weathered rock that tiles: ridges and gullies running down the slope, a broken crack network, faint layers. Red, green: surface direction. Blue: brightness.
# usage: python3 tools/rock.py OLD.jpg OUT.jpg   (brightness and roughness are matched to the old picture, because asphalt, foam and puddles use it too)
import sys,cv2,numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
N=1024; yy,xx=np.meshgrid(np.arange(N)/N,np.arange(N)/N,indexing='ij'); rg=np.random.default_rng(11)
def lat(cx,cy):
    g=np.pad(rg.random((cy,cx)),4,mode='wrap'); return lambda u,v:ndi.map_coordinates(g,[(v%1)*cy+4,(u%1)*cx+4],order=3,mode='nearest')
def fbm(u,v,cx,cy,o,g=.5,ridge=False):
    s=0;a=1;t=0
    for i in range(o):
        n=lat(cx<<i,cy<<i)(u,v); n=(1-np.abs(2*n-1))**2 if ridge else n; s=s+n*a; t+=a; a*=g
    return s/t
wx=(fbm(xx,yy,4,4,5)-.5)*.16; wy=(fbm(xx,yy,4,4,5)-.5)*.16; u,v=xx+wx,yy+wy
ridge=fbm(u,v,5,3,7,.55,True); rough=fbm(xx+wx*.4,yy+wy*.4,10,8,6,.62); big=fbm(xx,yy,2,2,4)
def cracks(n,seed,w,keep):   # distance to the border between cells, only some of the borders open
    r=np.random.default_rng(seed); P=r.random((n,2)); Q=np.concatenate([P+[i,j] for i in(-1,0,1) for j in(-1,0,1)]); uu=u+(fbm(xx,yy,16,16,4)-.5)*.05; vv=(v+(fbm(xx,yy,16,16,4)-.5)*.05); d,i=cKDTree(Q).query(np.stack([uu%1,vv%1],-1).reshape(-1,2),k=2); e=(d[:,1]-d[:,0]).reshape(N,N); pr=((i[:,0]%n)*7919+(i[:,1]%n)*7919)%97/97; tone=r.random(n)[(i[:,0]%n)].reshape(N,N); return np.exp(-(e/w)**2)*(pr.reshape(N,N)<keep),tone
c1,t1=cracks(34,3,.010,.55); c2,t2=cracks(210,5,.0045,.45); c3,t3=cracks(900,8,.0028,.4)
layer=fbm(xx*0+.3,yy+wy*1.3+(rough-.5)*.03,2,26,3,.6)
h=ridge*.95+rough*.50+big*.35+layer*.10+(t1-.5)*.10+(t2-.5)*.06-c1*.16-c2*.09-c3*.05
h=ndi.gaussian_filter(h,.7,mode='wrap'); gx=(np.roll(h,-1,1)-np.roll(h,1,1))*N/2; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*N/2; k=.085; n=1/np.sqrt(1+(gx*k)**2+(gy*k)**2); nx,ny=-gx*k*n,-gy*k*n
ao=h-ndi.gaussian_filter(h,14,mode='wrap'); lum=ao*1.5+(fbm(xx,yy,6,6,6,.6)-.5)*.7+(t2-.5)*.03+(layer-.5)*.16-c1*.11-c2*.07
o=np.dstack([nx,ny,lum]); o=cv2.resize(o,(512,512),interpolation=cv2.INTER_AREA); old=cv2.imread(sys.argv[1])[...,::-1].astype(np.float64)/255; print('old',old.mean((0,1)).round(3),old.std((0,1)).round(3))
for i in range(3): c=o[...,i]; sd=old[...,i].std()*(1 if i<2 else .88); o[...,i]=(c-c.mean())/c.std()*sd+(.5 if i<2 else old[...,i].mean())
o=np.clip(o,0,1); print('new',o.mean((0,1)).round(3),o.std((0,1)).round(3)); cv2.imwrite(sys.argv[2],(o[...,::-1]*255+.5).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,93,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
