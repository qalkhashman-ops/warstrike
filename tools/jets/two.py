import sys; W=sys.argv[1]; sys.argv=['x','none','none']; exec(open('/home/claude/bake/b2.py').read().split("if __name__")[0]); exec(open('/home/claude/bake/cut.py').read().split("if __name__")[0]); import cv2
M=pickle.load(open(f'out/{W}.raw.pkl','rb')); M={k:m for k,m in M.items() if len(m['I'])}
if W=='sr72':
    P=M['body|skin']['P']
    for x in np.arange(.5,6,.5): q=P[np.abs(P[:,0]-x)<.25]; print(round(x,1),'z',q[:,2].min().round(2),q[:,2].max().round(2),'y',q[:,1].min().round(2),q[:,1].max().round(2)) if len(q) else None
    for k,m in M.items(): print(k,len(m['I']),m['P'].min(0).round(2),m['P'].max(0).round(2))
else:
    for k,m in M.items(): print(k,len(m['I']),m['P'].min(0).round(2),m['P'].max(0).round(2))
N=4096
def noise(sx,sy,seed,oct=3):
    o=np.zeros((N,N),np.float32); a=1.; q=0
    for i in range(oct): r=np.random.default_rng(seed+i).random((max(2,int(sy*2**i)),max(2,int(sx*2**i)))).astype(np.float32); o+=a*cv2.resize(r,(N,N),interpolation=cv2.INTER_CUBIC); q+=a; a*=.55
    return o/q
def posmap(ms,S=2048):
    O=np.full((S,S,3),np.nan,np.float32)
    for m in ms:
        for t in m['I']:
            u=m['U'][t]*S; p=m['P'][t]; x0,y0=np.maximum(u.min(0).astype(int)-1,0); x1,y1=np.minimum(u.max(0).astype(int)+2,S); d=(u[1,0]-u[0,0])*(u[2,1]-u[0,1])-(u[2,0]-u[0,0])*(u[1,1]-u[0,1])
            if abs(d)<1e-9 or x1<=x0 or y1<=y0: continue
            gx,gy=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5); a=((gx-u[0,0])*(u[2,1]-u[0,1])-(u[2,0]-u[0,0])*(gy-u[0,1]))/d; b=((u[1,0]-u[0,0])*(gy-u[0,1])-(gx-u[0,0])*(u[1,1]-u[0,1]))/d; q=(a>=-.02)&(b>=-.02)&(a+b<=1.02); O[y0:y1,x0:x1][q]=(p[0]+a[...,None]*(p[1]-p[0])+b[...,None]*(p[2]-p[0]))[q]
    return O
if W=='sr72':
    al=cv2.imread('tx/sr720.png')[...,:3].astype(np.float32); nr=cv2.imread('tx/sr722.png')[...,:3]; PM=cv2.resize(posmap([m for k,m in M.items() if 'skin' in k]),(N,N),interpolation=cv2.INTER_NEAREST); ok=np.isfinite(PM[...,0]); X=np.abs(np.nan_to_num(PM[...,0])); Z=np.nan_to_num(PM[...,2]); Y=np.nan_to_num(PM[...,1])
    LE=np.interp(X,[0,.5,1,1.5,2,2.5,3,3.5,5.59],[-12,-10.6,-8.86,-6.9,-5.25,-3.24,-.85,1.9,5.1]); e=np.clip(1-(Z-LE)/1.0,0,1)**1.5*ok; big=noise(9,9,3); mid=noise(70,70,13); fine=noise(500,500,23,2); st=noise(200,26,33)
    w=(1+(big-.5)*.22)*(1+(mid-.5)*.16)*(1+(fine-.5)*.08)*(1-.10*np.clip((st-.55)/.2,0,1)); al*=w[...,None]; c=lambda r,g,b:np.array([b,g,r],np.float32)
    al=al*(1-.50*e[...,None])+c(74,58,46)*.50*e[...,None]; h=np.clip((Z-8.2)/2.6,0,1)*(X<3.4)*ok*(.35+mid*.9); al=al*(1-.45*h[...,None])+c(70,62,58)*.45*h[...,None]  # scorched edges and tail
    ro=np.clip(126+(mid-.5)*60+(fine-.5)*26-24*e,60,220); orm=np.dstack([np.full((N,N),18,np.float32)+70*e,ro,np.full((N,N),255,np.float32)])
    carve(M,'ail',*flap(3.32,9.30,5.25,8.32,-.7,.05)); noz=None
    B={'skin':26000,'dark':900,'glass':300,'metal':2500}
else:
    al=np.full((N,N,3),118,np.uint8); nr=np.full((N,N,3),(255,128,128),np.uint8); orm=np.full((N,N,3),(10,140,255),np.uint8); u=N//16
    for (x,y,w,h),c_,m_,n_ in (((0,0,8,12),3,4,5),((8,0,8,12),0,1,2),((0,12,4,4),9,10,11),((4,12,4,4),12,13,15),((8,12,4,4),6,7,8)):
        s=np.s_[y*u:(y+h)*u,x*u:(x+w)*u]; f=lambda i:cv2.resize(cv2.imread(f'tx/ngf{i}.png',cv2.IMREAD_COLOR),(w*u,h*u),interpolation=cv2.INTER_AREA); al[s]=f(c_); nr[s]=f(n_); orm[s]=f(m_)
        if c_==6: q=al[s].astype(int); pu=(q[...,0]>100)&(q[...,1]<70)&(q[...,2]<110); al[s][pu]=(132,158,146)
    al=al.astype(np.float32); big=noise(12,12,3); mid=noise(90,90,13); al*=((1+(big-.5)*.16)*(1+(mid-.5)*.10))[...,None]; orm=orm.astype(np.float32); orm[...,2]=255; B={'skin':30000,'dark':2600,'glass':500,'metal':900}
for nm,im in (('albedo',al),('normal',nr),('orm',orm)): cv2.imwrite(f'out/{W}.{nm}.png',np.clip(im,0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,3])
pickle.dump(M,open(f'out/{W}.cut.pkl','wb')); put(W,M,{'budget':B})
