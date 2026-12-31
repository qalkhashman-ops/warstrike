# The green theater: a fjord coast, farmland, a glaciated mountain chain and a high inland basin.
# Tectonic uplift + river incision (stream power law, solved implicitly), glacial valley floors, droplet erosion.
import numpy as np, cv2, time
from gen_height import *
from sites import *
from scipy import ndimage as ndi
from scipy.interpolate import splprep, splev
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def curve(p,step=40):
    p=np.array(p,float); t,_=splprep(p.T,s=0,k=3); u=np.linspace(0,1,2000); q=np.array(splev(u,t)).T; l=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(q,axis=0).T))]); m=np.arange(0,l[-1],step); return np.stack([np.interp(m,l,q[:,0]),np.interp(m,l,q[:,1])],1),m
def near(X,Z,q):  # distance to a polyline and index of the closest vertex
    from scipy.spatial import cKDTree; d,i=cKDTree(q).query(np.stack([X.ravel(),Z.ravel()],1),workers=-1); return d.reshape(X.shape).astype(np.float32),i.reshape(X.shape)
def macro(n):
    X,Z=grid(n); w=fbm(n,5,5,1)*1900; w2=fbm(n,14,4,2)*650
    coast=-16400+2300*np.sin(Z/9000+.9)+1300*np.sin(Z/4100+2)+w*.7+w2+fbm(n,34,4,3)*330-3200*np.exp(-((Z+15600)/5000)**2)*0-1500*np.exp(-((Z-14000)/5200)**2)
    d=X-coast; fj=np.full((n,n),1e9,np.float32); hw=fbm(n,24,4,77)*140
    for p,wd in FJORDS:
        q,_=curve(p); D,i=near(X,Z,q); t=i/len(q); fj=np.minimum(fj,D-(wd*(1.25-.75*t)+hw))
    return X,Z,d,fj
def main():
    t0=time.time(); n=1024; dx=SIZE/n; X,Z,d,fj=macro(n)
    crest=4300+2300*np.sin(Z/13000-.6)+fbm(n,5,4,11)*1500; e=X-crest
    up=np.exp(-(e/np.where(e<0,4300,5200))**2)*(1.0+.35*fbm(n,8,3,5))                                              # the main chain
    up=np.maximum(up,1.05*np.exp(-(np.clip(fj,0,None)-1500)**2/3600**2)*ss(-22000,-11000,X)*(np.abs(fj)<1e8))       # mountains along the fjords
    up=np.maximum(up,.95*np.exp(-(((X-29500)/5200)**2+((Z+9000)/9500)**2))+.8*np.exp(-(((X-14500)/3600)**2+((Z-27500)/4200)**2))+.7*np.exp(-(((X-14000)/3000)**2+((Z-8300)/2400)**2))) # outer massifs
    for s in SITES: r=np.hypot(X-s['x'],Z-s['z']); up*=.04+.96*ss(s['r']*1.0,s['r']*2.3,r)
    q,_=curve(RIVER); D,i=near(X,Z,q); up*=.10+.90*ss(150,1500,D)
    hills=np.clip(fbm(n,9,4,6,ridge=True),0,2); plain=.05+.17*hills*ss(6000,12000,X)+.07*hills; up=np.clip(np.maximum(up,plain),.01,1.7)*np.clip(np.minimum(d,3*np.clip(fj,0,1e6)+400)/3500,0,1)**.6
    hard=np.clip(1+.5*fbm(n,10,5,3),.35,2.2); sea=(d<0)|(fj<0); gate=lambda Z:(np.abs(Z-13200)<900)|(np.abs(Z+19500)<700)|(np.abs(Z-1500)<500); east=np.zeros_like(sea); east[:,-2:]=gate(Z[:,-2:]); base=sea|east; rj=np.random.default_rng(1)
    h=(np.where(sea,0,np.clip(d,0,None)*.0035)+np.clip((X-crest)/18000,0,1)*230*(~sea)+np.abs(fbm(n,30,6,4))*30+np.clip(fbm(n,8,5,14),-1,2)*60*ss(8000,13000,X)).astype(np.float64); h[east]=240
    K=(1.9e-5/hard).astype(np.float64); dt=2500.0; steps=150
    for s in range(steps):
        if s%6==0: fill(h,base)
        h+=rj.normal(0,.35,h.shape)*(~base); rec,dist,st,A=route(h,base,dx); h+=up*dt*.0060*(~base)*(1 if s<120 else .3); incise(h,rec,dist,st,A,K,dt,.47); h+=.05*ndi.laplace(h)*(~base)
        if s%30==0: print(s,round(time.time()-t0),'max',h.max().round(),flush=True)
    n=2048; dx=SIZE/n; h=cv2.resize(h.astype(np.float32),(n,n),interpolation=cv2.INTER_CUBIC).astype(np.float64); X,Z,d,fj=macro(n); sea=(d<0)|(fj<0); east=np.zeros_like(sea); east[:,-2:]=gate(Z[:,-2:]); base=sea|east
    hard=np.clip(1+.5*fbm(n,20,6,3),.3,2.2); sl=np.hypot(*np.gradient(h,dx)); h+=fbm(n,60,6,21,ridge=True)*np.clip(sl*2.2,0,1)*30; h+=fbm(n,16,5,23)*20*(1-np.clip(sl*4,0,1))*ss(300,2500,np.minimum(d,fj))   # rolling fields
    lim=np.clip(1.15+.4*fbm(n,40,4,22),.75,2.0).astype(np.float64)
    for s in range(14):
        fill(h,base); rec,dist,st,A=route(h,base,dx); incise(h,rec,dist,st,A,(1.3e-5/hard).astype(np.float64),1500.0,.47); talus(h,dx,lim,.18,1)
    # glaciers left broad floors: the bigger the stream, the wider the trough
    fill(h,base); rec,dist,st,A=route(h,base,dx); A=A.reshape(n,n); lv=h.astype(np.float32); fl=np.full((n,n),1e9,np.float32)
    for a0,w in ((3e6,2),(9e6,4),(2.5e7,7),(7e7,11)):
        m=(A>a0)&~base; lo=np.where(m,h,1e6).astype(np.float32); k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*w+1,2*w+1)); mn=cv2.erode(lo,k); D=cv2.distanceTransform((~m).astype(np.uint8),cv2.DIST_L2,5); fl=np.minimum(fl,mn+1.5+(D/w)**3*w*9)
    fl=cv2.GaussianBlur(np.minimum(fl,h.astype(np.float32)+400),(0,0),1.6); h=np.minimum(h,np.maximum(fl,h-150)).astype(np.float64); print('refined',round(time.time()-t0),flush=True)
    sed=np.zeros((n,n)); drops(h,2300000,5,dx,np.clip(1.3-.5*hard,.2,1.2).astype(np.float64),sed); talus(h,dx,lim,.2,3); print('drops',round(time.time()-t0),flush=True)
    fill(h,base); rec,dist,st,A=route(h,base,dx); area=np.log10(A.reshape(n,n)).astype(np.float32)
    np.savez_compressed('stage1.npz',h=h.astype(np.float32),area=area,sed=sed.astype(np.float32),d=d.astype(np.float32),fj=fj.astype(np.float32),hard=hard.astype(np.float32),rec=rec.astype(np.int32)); print('done',round(time.time()-t0),h.max())
def view(h,sea,area,name):
    s=shade(h,SIZE/2048,300,30); c=np.clip(h/2600,0,1)[...,None]; im=(s[...,None]*.85+.15)*((1-c)*np.array([90,150,110])+c*np.array([190,195,205])); im[(area>7.0)&~sea]=(200,140,40); im[sea]=(120,70,20); im=im.astype(np.uint8).copy()
    for q in SITES: cv2.circle(im,(int((q['x']/SIZE+.5)*2048),int((q['z']/SIZE+.5)*2048)),int(q['r']/30),(0,0,255),3)
    for q in PADS: cv2.circle(im,(int((q[0]/SIZE+.5)*2048),int((q[1]/SIZE+.5)*2048)),9,(0,255,255),3)
    cv2.imwrite(name,cv2.resize(im,(1300,1300),interpolation=cv2.INTER_AREA))
if __name__=='__main__':
    main(); f=np.load('stage1.npz'); h=f['h']; view(h,(f['d']<0)|(f['fj']<0),f['area'],'v1.png')
