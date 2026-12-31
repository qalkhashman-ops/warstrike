import numpy as np, cv2, gzip, json, shutil, os, subprocess
from scipy import ndimage as ndi
O='/home/claude/warstrike-repo/world/'; os.makedirs(O,exist_ok=True)
F=np.load('stage2.npz'); h=F['h']; q=np.clip(np.round((h+400)*10),0,65535).astype(np.uint16)          # 10 cm steps
a=q.astype(np.int32); p=a.copy(); p[1:,1:]-=a[1:,:-1]+a[:-1,1:]-a[:-1,:-1]; p[0,1:]-=a[0,:-1]; p[1:,0]-=a[:-1,0]; z=((p<<1)^(p>>31)).astype(np.uint32)&0x1ffff; z=np.minimum(z,65535).astype(np.uint16)
b=np.concatenate([(z&255).astype(np.uint8).ravel(),(z>>8).astype(np.uint8).ravel()]).tobytes(); open(O+'height.bin','wb').write(gzip.compress(b,9))
W=lambda n,im,qq:cv2.imwrite(O+n,im,[cv2.IMWRITE_WEBP_QUALITY,qq])
W('light.webp',np.hstack([np.clip(F['vis']*255,0,255).astype(np.uint8),np.clip(F['ao']*255,0,255).astype(np.uint8)]),82)
W('sat.webp',np.load('sat.npy')[...,::-1],84); A=np.load('atlas.npy'); W('atlas.webp',A[...,2::-1],84); W('shade.webp',A[...,3],78)
for f in('buildings.bin','world.json','sky.bin','sky.json'): shutil.copy(f,O+f)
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
r_=warp(fb(n,3,1,7,True),70,14); st=warp(np.tile((fb(n,6,5,5)[:, :1]*.8+np.sin(np.arange(n)/n*2*np.pi*9)[:,None]*.5),(1,n)),74,26); c2=cell(n,13,5); rock=ledge(r_*.75+st*.42+fb(n,8,2,6)*.45,2.3)*1.15+fb(n,26,4,5)*.16+warp(fb(n,14,8,5,True),80,8)*.30+np.clip((c2[...,1]-c2[...,0])/5,0,1)*.22
yy,xx=np.mgrid[0:n,0:n]/n; ph=(yy*17+fb(n,3,11,3)*.55+fb(n,9,12,2)*.12); rip=ph-np.floor(ph); rip=np.where(rip<.68,(rip/.68)**1.3,(1-rip)/.32); peb=cell(n,46,9)[...,0]; sand=rip*np.clip(.55+fb(n,3,15,2)*.35,0,1)*.9+fb(n,40,13,4)*.10-np.clip(1-peb/3.4,0,1)**1.2*-.5*(fb(n,5,17,3)>.55)
for nm,H,k in(('rock',rock,6.2),('sand',sand,5.0)):
    gy,gx=np.gradient(np.pad(H,1,mode='wrap')); gx,gy=gx[1:-1,1:-1]*k,gy[1:-1,1:-1]*k; l=np.sqrt(gx*gx+gy*gy+1); lum=(g(H,1)-g(H,14)); lum=.5+lum/lum.std()*.13; im=np.dstack([-gx/l*.5+.5,-gy/l*.5+.5,np.clip(lum,0,1)])*255; cv2.imwrite(f'/tmp/{nm}.png',im[...,::-1].astype(np.uint8))
A1,A2=np.load('puffA.npy'),np.load('puffB.npy'); cv2.imwrite('/tmp/puff1.png',A1[...,2::-1]); cv2.imwrite('/tmp/puff2.png',np.dstack([A2[...,2],A1[...,3],A2[...,0]])); cv2.imwrite('/tmp/boom.png',np.load('boom.npy')[...,::-1])
open('/tmp/e.mjs','w').write("import {createRequire} from 'module';import {execSync} from 'child_process';const r=createRequire(execSync('npm root -g').toString().trim()+'/x.js');const s=r('sharp');for(const [n,q] of [['rock',88],['sand',88],['puff1',84],['puff2',86],['boom',88]])await s('/tmp/'+n+'.png').jpeg({quality:q,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile('"+O+"'+n+'.jpg');"); subprocess.run(['node','/tmp/e.mjs'],check=True)
for f in sorted(os.listdir(O)): print(f,os.path.getsize(O+f)//1024,'KB')
