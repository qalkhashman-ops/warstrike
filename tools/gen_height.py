# Terrain for WARSTRIKE: tectonic uplift + river incision (stream power law, solved implicitly) + droplet erosion + dunes.
import numpy as np, numba as nb, cv2, time, sys
from scipy import ndimage as ndi
SIZE=61440.0
def fbm(n,scale,oct=6,seed=0,gain=.5,ridge=False):
    r=np.random.default_rng(seed); out=np.zeros((n,n),np.float32); a=1; tot=0; c=scale
    for o in range(oct):
        m=int(np.ceil(c))+4; g=r.standard_normal((m,m)).astype(np.float32); off=r.random(2)*1.0
        M=np.float32([[c/n,0,1+off[0]],[0,c/n,1+off[1]]]); x=cv2.warpAffine(g,M,(n,n),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT)
        if ridge: x=1-np.abs(x)*1.4
        out+=x*a; tot+=a*a; a*=gain; c*=2
        if c>n/2: break
    return out/np.sqrt(tot)
@nb.njit(cache=True)
def fill(h,base):  # priority flood so every cell drains
    n=h.shape[0]; import_heap=[(0.0,0)]; import_heap.pop()
    done=np.zeros((n,n),nb.boolean); q=import_heap
    for i in range(n):
        for j in range(n):
            if base[i,j]: done[i,j]=True
    for i in range(n):
        for j in range(n):
            if base[i,j]:
                for a in range(-1,2):
                    for b in range(-1,2):
                        y=i+a;x=j+b
                        if 0<=y<n and 0<=x<n and not base[y,x]:
                            nb_push(q,(h[i,j],i*n+j)); break
                    else: continue
                    break
    while len(q):
        z,k=nb_pop(q); i=k//n; j=k%n
        for a in range(-1,2):
            for b in range(-1,2):
                y=i+a;x=j+b
                if 0<=y<n and 0<=x<n and not done[y,x]:
                    done[y,x]=True
                    if h[y,x]<=z: h[y,x]=z+1e-3
                    nb_push(q,(h[y,x],y*n+x))
import heapq
nb_push=heapq.heappush; nb_pop=heapq.heappop
@nb.njit(cache=True)
def route(h,base,dx):
    n=h.shape[0]; N=n*n; rec=np.arange(N); dist=np.ones(N,np.float32); f=h.ravel(); b=base.ravel()
    for i in range(n):
        for j in range(n):
            k=i*n+j
            if b[k]: continue
            best=0.0
            for a in range(-1,2):
                for c in range(-1,2):
                    if a==0 and c==0: continue
                    y=i+a;x=j+c
                    if 0<=y<n and 0<=x<n:
                        d=dx*(1.41421356 if a and c else 1.0); s=(f[k]-f[y*n+x])/d
                        if s>best: best=s;rec[k]=y*n+x;dist[k]=d
    nd=np.zeros(N+1,np.int64)
    for k in range(N): nd[rec[k]+1]+=1
    for k in range(N): nd[k+1]+=nd[k]
    ptr=nd[:-1].copy(); don=np.zeros(N,np.int64)
    for k in range(N): don[ptr[rec[k]]]=k; ptr[rec[k]]+=1
    st=np.zeros(N,np.int64); m=0; stack=np.zeros(N,np.int64)
    for r in range(N):
        if rec[r]!=r: continue
        sp=1; stack[0]=r
        while sp:
            sp-=1;k=stack[sp];st[m]=k;m+=1
            for q in range(nd[k],nd[k+1]):
                d=don[q]
                if d!=k: stack[sp]=d;sp+=1
    A=np.full(N,dx*dx,np.float64)
    for q in range(N-1,-1,-1):
        k=st[q]
        if rec[k]!=k: A[rec[k]]+=A[k]
    return rec,dist,st,A
@nb.njit(cache=True)
def incise(h,rec,dist,st,A,K,dt,m):
    f=h.ravel(); k_=K.ravel()
    for q in range(st.size):
        k=st[q];r=rec[k]
        if r==k: continue
        F=k_[k]*dt*A[k]**m/dist[k]; f[k]=(f[k]+F*f[r])/(1+F)
@nb.njit(cache=True,fastmath=True)
def talus(h,dx,lim,rate,it):
    n=h.shape[0]
    for _ in range(it):
        for i in range(1,n-1):
            for j in range(1,n-1):
                for a,b in ((0,1),(1,0),(1,1),(1,-1)):
                    d=dx*(1.414 if a and b else 1.0); s=h[i,j]-h[i+a,j+b]; L=lim[i,j]*d
                    if s>L: t=(s-L)*rate; h[i,j]-=t; h[i+a,j+b]+=t
                    elif s<-L: t=(-s-L)*rate; h[i,j]+=t; h[i+a,j+b]-=t
@nb.njit(cache=True,fastmath=True)
def drops(h,N,seed,dx,hard,sed_map,life=70):
    np.random.seed(seed); n=h.shape[0]
    for _ in range(N):
        x=np.random.random()*(n-3)+1; y=np.random.random()*(n-3)+1
        if h[int(y),int(x)]<2: continue
        vx=vy=0.0; sp=1.0; w=1.0; s=0.0
        for t in range(life):
            i=int(y);j=int(x);u=x-j;v=y-i
            a=h[i,j];b=h[i,j+1];c=h[i+1,j];d=h[i+1,j+1]
            gx=(b-a)*(1-v)+(d-c)*v; gy=(c-a)*(1-u)+(d-b)*u; z=a*(1-u)*(1-v)+b*u*(1-v)+c*(1-u)*v+d*u*v
            vx=vx*.35-gx*.65; vy=vy*.35-gy*.65; l=(vx*vx+vy*vy)**.5
            if l<1e-6: break
            vx/=l;vy/=l; X=x+vx;Y=y+vy
            if X<1 or Y<1 or X>=n-2 or Y>=n-2: break
            i2=int(Y);j2=int(X);U=X-j2;V_=Y-i2
            z2=h[i2,j2]*(1-U)*(1-V_)+h[i2,j2+1]*U*(1-V_)+h[i2+1,j2]*(1-U)*V_+h[i2+1,j2+1]*U*V_
            dz=z2-z; cap=max(-dz/dx,.004)*sp*w*26
            if s>cap or dz>0:
                q=min(dz,s) if dz>0 else (s-cap)*.25
                s-=q; h[i,j]+=q*(1-u)*(1-v);h[i,j+1]+=q*u*(1-v);h[i+1,j]+=q*(1-u)*v;h[i+1,j+1]+=q*u*v; sed_map[i,j]+=q
            else:
                q=min((cap-s)*.28*hard[i,j],-dz*.9); s+=q
                for a_ in range(-1,3):
                    for b_ in range(-1,3):
                        yy=i+a_;xx=j+b_
                        if 0<=yy<n and 0<=xx<n:
                            r=((yy-y)**2+(xx-x)**2)**.5; ww=max(0.,1.9-r)*.0935*1.0
                            h[yy,xx]-=q*ww
            sp=min(max(.05,sp*sp-dz*.12),16.0)**.5; w*=.982; x=X;y=Y
def grid(n):
    a=(np.arange(n,dtype=np.float32)/(n-1)-.5)*SIZE; return np.meshgrid(a,a)
def macro(n):
    X,Z=grid(n); w=fbm(n,5,5,1)*1900; w2=fbm(n,14,4,2)*600
    coast=-15500+2600*np.sin(Z/9500+.6)+1500*np.sin(Z/4300+2)+w*.8+w2            # sea lies west of this line
    d=X-coast
    crest=3200+2600*np.sin(Z/15000-.4)+w*1.1
    return X,Z,d,crest
def main():
    t0=time.time(); n=1024; dx=SIZE/n; X,Z,d,crest=macro(n)
    # uplift: steep western escarpment, long gentle eastern slope, isolated massifs on the plateau
    e=X-crest; up=np.where(e<0,np.exp(-(e/4300)**2),np.exp(-(e/9500)**2)*.75+.25); up*=np.clip(d/7000,0,1)**1.4
    mass=np.clip(fbm(n,6,3,8)*.9-.35,0,1.4); up=up*(.72+.28*fbm(n,9,4,5))+mass*np.clip((e-7000)/5000,0,1)*.42
    dunes=np.clip((X-15500-fbm(n,5,3,9)*2500)/3500,0,1)*np.clip((Z+2500+fbm(n,5,3,10)*3000)/4000,0,1) # sand sea in the south-east
    up=np.clip(up,0.01,2)*(1-.8*dunes); hard=np.clip(1+.45*fbm(n,10,5,3),.35,2)                                             # rock strength varies, which gives ridges and shelves
    sea=d<0; east=np.zeros_like(sea); east[:,-2:]=True; base=sea|east
    h=(np.where(sea,0,np.clip(d,0,None)*.004)+np.clip((X-crest)/18000,0,1)*520*(~sea)+np.abs(fbm(n,30,6,4))*25).astype(np.float64); h[east]=560
    K=(2.3e-5/hard).astype(np.float64); dt=2500.0; steps=140
    for s in range(steps):
        if s%6==0: fill(h,base)
        rec,dist,st,A=route(h,base,dx); h+=up*dt*.0062*(~base)*(1 if s<115 else .35); incise(h,rec,dist,st,A,K,dt,.47)
        h+=.045*ndi.laplace(h)*(~base)
        if s%20==0: print(s,round(time.time()-t0),'max',h.max().round(),flush=True)
    np.save('h1024.npy',h.astype(np.float32)); 
    # refine to 2048
    n=2048; dx=SIZE/n; h=cv2.resize(h.astype(np.float32),(n,n),interpolation=cv2.INTER_CUBIC).astype(np.float64); X,Z,d,crest=macro(n); sea=d<0; east=np.zeros_like(sea); east[:,-2:]=True; base=sea|east
    dunes=cv2.resize(dunes.astype(np.float32),(n,n)); hard=np.clip(1+.5*fbm(n,20,6,3),.3,2.2); gx=np.gradient(h,dx); sl=np.hypot(*gx)
    h+=fbm(n,60,6,21,ridge=True)*np.clip(sl*2.2,0,1)*26*(1-dunes)
    lim=np.clip(.95+.35*fbm(n,40,4,22),.6,1.6).astype(np.float64)
    for s in range(14):
        fill(h,base); rec,dist,st,A=route(h,base,dx); incise(h,rec,dist,st,A,(1.5e-5/hard).astype(np.float64),1500.0,.47); talus(h,dx,lim,.18,1)
    print('refined',round(time.time()-t0),flush=True)
    sed=np.zeros((n,n)); drops(h,2600000,5,dx,np.clip(1.3-.5*hard,.2,1.2).astype(np.float64),sed); talus(h,dx,lim*.95,.2,3); print('drops',round(time.time()-t0),flush=True)
    fill(h,base); rec,dist,st,A=route(h,base,dx); area=np.log10(A.reshape(n,n)).astype(np.float32)
    np.savez_compressed('stage1.npz',h=h.astype(np.float32),area=area,sed=sed.astype(np.float32),d=d.astype(np.float32),dunes=dunes.astype(np.float32),hard=hard.astype(np.float32)); print('done',round(time.time()-t0),h.max())
def shade(h,dx,az=300,el=28):
    gy,gx=np.gradient(h,dx); n=1/np.sqrt(gx*gx+gy*gy+1); a,e=np.radians(az),np.radians(el); L=(np.cos(e)*np.sin(a),np.sin(e),-np.cos(e)*np.cos(a)); return np.clip((-gx*L[0]+L[1]-gy*L[2])*n,0,1)
if __name__=='__main__':
    main(); f=np.load('stage1.npz'); h=f['h']; s=shade(h,SIZE/2048); im=(np.dstack([s]*3)*255).astype(np.uint8); im[f['d']<0]=(120,70,20)
    cv2.imwrite('v1.png',cv2.resize(im,(1400,1400),interpolation=cv2.INTER_AREA)); cv2.imwrite('v1b.png',im[700:1500,900:1900])
