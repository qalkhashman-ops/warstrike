import numpy as np, cv2, gzip, json, shutil, os, subprocess
from scipy import ndimage as ndi
O='/home/claude/warstrike-repo/world/'; os.makedirs(O,exist_ok=True)
F=np.load('stage2.npz'); G=np.load('stage3.npz'); h=F['h']; q=np.clip(np.round((h+400)*10),0,65535).astype(np.uint16)          # 10 cm steps
a=q.astype(np.int32); p=a.copy(); p[1:,1:]-=a[1:,:-1]+a[:-1,1:]-a[:-1,:-1]; p[0,1:]-=a[0,:-1]; p[1:,0]-=a[:-1,0]; z=((p<<1)^(p>>31)).astype(np.uint32)&0x1ffff; z=np.minimum(z,65535).astype(np.uint16)
b=np.concatenate([(z&255).astype(np.uint8).ravel(),(z>>8).astype(np.uint8).ravel()]).tobytes(); open(O+'height.bin','wb').write(gzip.compress(b,9))
W=lambda n,im,qq:cv2.imwrite(O+n,im,[cv2.IMWRITE_WEBP_QUALITY,qq]); u8=lambda x:np.clip(np.round(x*255),0,255).astype(np.uint8); dn=lambda x:cv2.resize(np.asarray(x,np.float32),(1024,1024),interpolation=cv2.INTER_AREA)
W('light.webp',np.hstack([u8(G['vis']),u8(G['ao'])]),82); W('cover.webp',np.hstack([u8(np.clip(F['sdf']/64,-1,1)*.5+.5),u8(G['wood'])]),86); W('cover2.webp',np.hstack([u8(dn(G['con'])),u8(np.sqrt(np.clip(dn(F['wdep']),0,60)/60))]),84)
def calm(im,k=.80):  # summer green, not poster green
    im=im.astype(np.float32); l=(im@np.array([.3,.59,.11],np.float32))[...,None]; im=(l+(im-l)*k)*np.array([1.0,.985,.97],np.float32); return np.clip(im,0,255).astype(np.uint8)
import etc
S_=np.load('sat2.npy'); S_=np.concatenate([calm(S_[i:i+512]) for i in range(0,len(S_),512)]); BC='/home/claude/bc/'; os.makedirs(BC,exist_ok=True); etc.pack(S_,O+'sat.etc'); etc.pack(S_,BC+'sat.bc1','bc1'); W('sat.webp',cv2.resize(S_,(4096,4096),interpolation=cv2.INTER_AREA)[...,::-1],82); del S_
A=np.load('atlas.npy'); C_=np.concatenate([calm(A[i:i+512,:,:3],.84) for i in range(0,len(A),512)]); etc.pack(C_,O+'atlas.etc'); etc.pack(C_,BC+'atlas.bc1','bc1'); W('atlas.webp',cv2.resize(C_,(4096,4096),interpolation=cv2.INTER_AREA)[...,::-1],82); W('shade.webp',cv2.resize(A[...,3],(4096,4096),interpolation=cv2.INTER_AREA),80); del A,C_
cv2.imwrite(O+'street.webp',np.load('street.npy')[...,[2,1,0,3]],[cv2.IMWRITE_WEBP_QUALITY,101])
for f in('buildings.bin','trees.bin','world.json','cloud3.bin','lamps.bin','paths.bin'): shutil.copy(f,O+f)
open(O+'sky.bin','wb').write(open('sky_clear.bin','rb').read()+open('sky_haze.bin','rb').read()); json.dump(dict(w=64,h=96,clear=json.load(open('sky_clear.json')),haze=json.load(open('sky_haze.json'))),open(O+'sky.json','w'))
# close-up ground detail: tangent-space normal in RG, brightness in B. Seamless.
def fb(n,c,s,o,ridge=False):
    r=np.random.default_rng(s); t=np.zeros((n,n),np.float32); k=1.
    for i in range(o):
        m=min(c*2**i,n); g=np.pad(r.random((m,m)).astype(np.float32),3,mode='wrap'); u=ndi.zoom(g,n/m,order=3,mode='grid-wrap',grid_mode=True); e=round(3*n/m); u=u[e:e+n,e:e+n]; t+=k*(1-np.abs(u*2-1) if ridge else u); k*=.52
    return (t-t.mean())/t.std()
n=512; g=lambda x,s:ndi.gaussian_filter(x,s,mode='wrap')
def cell(n,c,s):
    r=np.random.default_rng(s); P=(np.stack(np.meshgrid(np.arange(c),np.arange(c),indexing='ij'),-1)+r.random((c,c,2)))/c*n; Q=np.concatenate([P.reshape(-1,2)+[i*n,k*n] for i in(-1,0,1) for k in(-1,0,1)]); from scipy.spatial import cKDTree; yy,xx=np.mgrid[0:n,0:n]; w=fb(n,8,s+1,4)*5; d,_=cKDTree(Q).query(np.stack([yy+w,xx+np.roll(w,99,1)],-1).reshape(-1,2),k=2); return d.reshape(n,n,2)
def warp(H,s,k): wx,wy=fb(n,5,s,5)*k,fb(n,5,s+1,5)*k; yy,xx=np.mgrid[0:n,0:n]; return ndi.map_coordinates(H,[(yy+wy)%n,(xx+wx)%n],order=1,mode='grid-wrap')
def ledge(H,k,p=.72): q=H*k; f=np.floor(q); r=q-f; return (f+np.where(r<p,r/p*.22,.22+(r-p)/(1-p)*.78))/k
yy,xx=np.mgrid[0:n,0:n]/n
rr=np.random.default_rng(3); wy_=yy+fb(n,3,5,4)*.018+fb(n,11,6,4)*.006; wx_=xx+fb(n,4,9,4)*.014+fb(n,13,10,3)*.005
def beds(nl,nb,s_,amp):                                   # courses of rock, each split by vertical joints into blocks that stand out by different amounts
    q=np.random.default_rng(s_); e=np.sort(q.random(nl)); e=(e+np.arange(nl)/nl*3)/4; y=wy_%1; k=np.searchsorted(e,y.ravel()).reshape(n,n)%nl; lo=e[(k-1)%nl]; hi=e[k]; th=(hi-lo)%1; f=((y-lo)%1)/np.maximum(th,1e-3); H=np.zeros((n,n)); ed=np.minimum(f,1-f)*th*n
    for i in range(nl):
        m=k==i; b=q.integers(nb//2,nb+1); c=np.sort((q.random(b)*.8+np.arange(b))/b); x=wx_[m]%1; g_=np.searchsorted(c,x)%b; l=c[(g_-1)%b]; w=(c[g_]-l)%1; u=((x-l)%1)/np.maximum(w,1e-3); dv=np.minimum(u,1-u)*w*n; H[m]=q.normal(0,1,b)[g_]*.55+q.normal(0,1)*.9-np.exp(-(dv/2.2)**2)*.9-np.exp(-(ed[m]/2.0)**2)*1.1+(.5-f[m])*.5
    return H*amp
c2=cell(n,19,8); rock=beds(9,8,31,1.0)+beds(23,17,47,.42)+np.clip((c2[...,1]-c2[...,0])/6,0,1)*.35+fb(n,9,2,6)*.30+fb(n,34,4,4)*.12
tuft=cell(n,44,9)[...,0]; tuft2=cell(n,90,19)[...,0]; grass=np.clip(1-tuft/9,0,1)*.9+np.clip(1-tuft2/4.5,0,1)*.6+fb(n,60,13,3)*.28+fb(n,7,15,4)*.42
cr=cell(n,26,29); crown=np.sqrt(np.clip(1-(cr[...,0]/13.5)**2,0,1)); canopy=crown*2.6+fb(n,70,33,3)*.22*crown+fb(n,5,35,3)*.25
for nm,H,k in(('rock',rock,5.6),('grass',grass,2.6),('canopy',canopy,4.2)):
    gy,gx=np.gradient(np.pad(H,1,mode='wrap')); gx,gy=gx[1:-1,1:-1]*k,gy[1:-1,1:-1]*k; l=np.sqrt(gx*gx+gy*gy+1); lum=(g(H,1)-g(H,14)); lum=.5+lum/lum.std()*.15; im=np.dstack([-gx/l*.5+.5,-gy/l*.5+.5,np.clip(lum,0,1)])*255; cv2.imwrite(f'/tmp/{nm}.png',im[...,::-1].astype(np.uint8))
A1,A2=np.load('puffA.npy'),np.load('puffB.npy'); cv2.imwrite('/tmp/puff1.png',A1[...,2::-1]); cv2.imwrite('/tmp/puff2.png',np.dstack([A2[...,2],A1[...,3],A2[...,0]])); T_=np.load('trees.npy'); cv2.imwrite(O+'trees.webp',T_[...,[2,1,0,3]],[cv2.IMWRITE_WEBP_QUALITY,90]); cv2.imwrite(O+'trees2.webp',np.load('treesC.npy')[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,86]); cv2.imwrite('/tmp/boom.png',np.load('boom.npy')[...,::-1])
open('/tmp/e.mjs','w').write("import {createRequire} from 'module';import {execSync} from 'child_process';const r=createRequire(execSync('npm root -g').toString().trim()+'/x.js');const s=r('sharp');for(const [n,q] of [['rock',88],['grass',88],['canopy',88],['puff1',84],['puff2',86],['boom',88]])await s('/tmp/'+n+'.png').jpeg({quality:q,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile('"+O+"'+n+'.jpg');"); subprocess.run(['node','/tmp/e.mjs'],check=True)
os.path.exists(O+'sand.jpg') and os.remove(O+'sand.jpg')
for f in sorted(os.listdir(O)): print(f,os.path.getsize(O+f)//1024,'KB')
