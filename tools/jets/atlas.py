import cv2,numpy as np,sys
A={'b1b':(16,{13:(0,0,8,8),14:(8,0,8,8),19:(0,8,6,6),15:(6,8,5,5),20:(11,8,5,5),17:(6,13,3,3),10:(9,13,1,1),11:(10,13,1,1),12:(11,13,1,1),6:(12,13,1,1),21:(13,13,1,1),0:(9,14,1,1),1:(10,14,1,1),2:(11,14,1,1),3:(12,14,1,1),4:(13,14,2,2),5:(9,15,1,1),18:(10,15,1,1),7:(11,15,1,1),8:(12,15,1,1),9:(15,14,1,1)})}
def fit(im,w,h): return cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA if im.shape[1]>=w else cv2.INTER_CUBIC)
def load(id,k): return cv2.imread(f'/home/claude/bake/tx/{id}{k}.png')[...,:3]
def make(id):
    if id in('typhoon','su35'): return load(id,0),load(id,2),load(id,1)
    if id=='f117': return [np.vstack([fit(load(id,a),4096,2048),fit(load(id,b),4096,2048)]) for a,b in ((0,3),(2,5),(1,4))]
    g,m=A[id]; N=4096; u=N//g; al=np.full((N,N,3),(108,92,78),np.uint8)
    for k,(x,y,w,h) in m.items(): al[y*u:(y+h)*u,x*u:(x+w)*u]=fit(load(id,k),w*u,h*u)
    L=cv2.cvtColor(al,cv2.COLOR_BGR2GRAY).astype(np.float32); hp=np.clip(cv2.GaussianBlur(L,(0,0),.8)-cv2.GaussianBlur(L,(0,0),5),-14,4); sk=np.zeros((N,N),np.float32)
    for k in (13,14,19,15,20): x,y,w,h=m[k]; sk[y*u+6:(y+h)*u-6,x*u+6:(x+w)*u-6]=1
    gx=cv2.Sobel(hp,cv2.CV_32F,1,0,ksize=3)*sk*1.5; gy=cv2.Sobel(hp,cv2.CV_32F,0,1,ksize=3)*sk*1.5; n=np.zeros((N,N,3),np.float32); n[...,2]=np.clip(128-gx,40,216); n[...,1]=np.clip(128+gy,40,216); n[...,0]=250   # panel lines become grooves
    rng=np.random.default_rng(3); q=sum(cv2.resize(rng.random((s,s)).astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC)*a for s,a in ((24,.5),(90,.3),(400,.2))); ro=158+(q-.5)*60-hp*2.2; me=np.full((N,N),12,np.float32); x,y,w,h=m[17]; s=np.s_[y*u:(y+h)*u,x*u:(x+w)*u]; ro[s]=110; me[s]=150; orm=np.dstack([me,np.clip(ro,40,235),np.full((N,N),255,np.float32)]).astype(np.uint8)
    return al,n.astype(np.uint8),orm
if __name__=='__main__':
    for id in sys.argv[1].split(','):
        for nm,im in zip(('albedo','normal','orm'),make(id)): cv2.imwrite(f'/home/claude/bake/out/{id}.{nm}.png',im,[cv2.IMWRITE_PNG_COMPRESSION,3])
