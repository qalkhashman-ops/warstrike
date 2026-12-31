import sys; sys.path.insert(0,'/home/claude/world')
import numpy as np, cv2, pickle
from scipy import ndimage as ndi
D=pickle.load(open('f15mesh.pkl','rb')); N=4096; SX=1.25; T3='/home/claude/test/'
tex=[cv2.imread(T3+f'f15tex{k}.img')[...,:3] for k in range(3)]; W0=round(N/SX)
big=[np.zeros((N,N,3),np.uint8) for _ in range(3)]; big[0][:]=(100,108,104); big[1][:]=(0,150,255); big[2][:]=(255,128,128)
for k in range(3): big[k][:,:W0]=cv2.resize(tex[k],(W0,N),interpolation=cv2.INTER_CUBIC)
al=big[0].astype(np.float32); L=al.mean(-1); satu=al.max(-1)-al.min(-1); red=(al[...,2]-al[...,:2].max(-1)>45)
# position and normal of every texel
Pm=np.zeros((N,N,3),np.float32); Nm=np.zeros((N,N,3),np.float32); M=np.zeros((N,N),np.uint8); K=np.zeros((N,N),np.uint8)
def raster(P,Nn,U,I,k):
    for t in I:
        uv=U[t]*[N,N]; x0,y0=np.maximum(np.floor(uv.min(0)).astype(int)-2,0); x1,y1=np.minimum(np.ceil(uv.max(0)).astype(int)+3,N)
        a,b,c=uv; d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(d)<1e-3 or x1<=x0 or y1<=y0: continue
        X,Y=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5); w1=((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/d; w2=((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/d; w0=1-w1-w2; e=2.0/np.sqrt(abs(d)); m=(w0>=-e)&(w1>=-e)&(w2>=-e)
        if not m.any(): continue
        core=(w0>=0)&(w1>=0)&(w2>=0); s=np.s_[y0:y1,x0:x1]; m&=(M[s]<2)|core; W=np.stack([w0,w1,w2],-1)[m]; Pm[s][m]=W@P[t]; Nm[s][m]=W@Nn[t]; q=M[s]; q[m]=np.where(core[m],2,np.maximum(q[m],1)); K[s][m]=k
KC={'skin':1,'dark':2,'metal':3}
I=D['I']; order=np.argsort([KC[c] for c in D['cls']])[::-1]; U=D['U']/[SX,1]
for t in order:
    if D['keep'][t]: raster(D['P'],D['N'],U,I[t:t+1],KC[D['cls'][t]])
for m in (D['cR'],D['cL']): raster(m[0],m[1],m[2]/[SX,1],m[3],4)
print('covered',(M>0).mean())
Nm/=np.linalg.norm(Nm,axis=-1,keepdims=True)+1e-6; x,y,z=Pm[...,0],Pm[...,1],Pm[...,2]; nx,ny=Nm[...,0],Nm[...,1]
rs=np.random.default_rng(5)
def vol(s,m=24): return ndi.zoom(np.pad(np.random.default_rng(s).random((m,)*3).astype(np.float32),2,mode='wrap'),3,order=3,mode='grid-wrap',grid_mode=True)[6:-6,6:-6,6:-6]
def ns(s,sx,sy,sz,oct=3):
    o=np.zeros((N,N),np.float32);a=1.;q=0
    for i in range(oct): v=vol(s+i*11); f=3*2**i; o+=a*ndi.map_coordinates(v,[(x/sx*f+31.7+s)%72,(y/sy*f+40.3)%72,(z/sz*f+50.1)%72],order=1,mode='grid-wrap'); q+=a; a*=.5
    return o/q
ss=lambda a,b,v:np.clip((v-a)/(b-a),0,1)**2*(3-2*np.clip((v-a)/(b-a),0,1))
c=lambda r,g,b:np.array([b,g,r],np.float32)
BLUE,TAN,NOSE,FIN,METAL=c(92,106,119),c(117,113,102),c(82,89,95),c(68,77,87),c(74,70,68)
cam=ns(3,2.6,2.6,4.2,2)+(ns(9,.9,.9,1.4,2)-.5)*.16; k=ss(.485,.515,cam)[...,None]; col=BLUE*(1-k)+TAN*k
und=ss(-.15,-.55,ny)[...,None]; col=col*(1-und*.55)+(BLUE*.5+TAN*.5)*.93*und*.55
body_=K==1; nose=ss(-7.72,-7.80,z)[...,None]; col=col*(1-nose)+NOSE*nose
fin=((np.abs(x)>1.3)&(np.abs(x)<2.2)&(y>.42)&(z>4.2)&(np.abs(nx)>.6)); f=ss(.42,.6,y)*fin; col=col*(1-(f*.72)[...,None])+FIN*(f*.72)[...,None]
# original panel lines and wear, flattened so the old livery vanishes
Lf=np.where(red,L*2.1,L); Lf=np.where(satu>40,np.where(red,Lf,cv2.GaussianBlur(Lf,(0,0),20)),Lf); Lb=cv2.GaussianBlur(Lf,(0,0),7); det=np.clip(Lf/np.maximum(Lb,20),.6,1.13); eg=cv2.GaussianBlur(cv2.dilate((cv2.Canny((red*255).astype(np.uint8),50,150)>0).astype(np.float32),np.ones((7,7))),(0,0),2)[...,None][...,0]; det=det*(1-np.clip(eg*2,0,1))+np.clip(eg*2,0,1); cb=cv2.GaussianBlur((satu>38).astype(np.float32),(0,0),3)*(~red); det=det*(1-np.clip(cb*3,0,1))+np.clip(cb*3,0,1)
wide=np.clip(cv2.GaussianBlur(Lf,(0,0),40)/178,.62,1.08); mk_=body_&(ny>.7)&(np.abs(x)>2.3)&(z>-.5); paint=np.isin(K,(1,4))&((Lb>72)|red|mk_); paint=cv2.GaussianBlur(cv2.morphologyEx(paint.astype(np.uint8),cv2.MORPH_OPEN,np.ones((9,9))).astype(np.float32),(0,0),1.6)
bad=cv2.GaussianBlur((mk_&(cv2.erode(Lf,np.ones((25,25)))<62)&(np.abs(x)>3.0)&(np.abs(x)<5.0)).astype(np.float32),(0,0),6); det=det*(1-np.clip(bad*2.5,0,1))+np.clip(bad*2.5,0,1); body=K==1; det=np.where(body,det,1); wide=np.where(body,wide,1)
# extra panel seams, rivets, streaks and grime from 3D position
def seam(v,per,off=0.,w=.012): q=np.abs(((v-off)/per+.5)%1-.5)*per; return np.exp(-(q/w)**2)
cft=K==4; s_=np.where(cft,np.maximum(np.maximum(seam(z,1.35,.4,.010),seam(y,.62,-.1,.009)*(np.abs(nx)>.35)),seam(z,2.7,1.1,.014)),0); lines=1-.42*s_
rv=np.where(cft,np.exp(-((((z%.09)-.045)/.012)**2+((np.abs(((z-.4)/1.35+.5)%1-.5)*1.35-.045)/.01)**2)),0); lines*=1-.18*rv
st=ns(21,.10,.10,2.6,3); st2=ns(27,.32,.32,1.1,3); fine=ns(33,.12,.12,.12,3); grime=ss(.5,.72,st)*ss(.42,.62,st2); eng=ss(2.5,6.5,z)*(np.abs(x)<1.5)
w=(1-.17*grime)*(.955+.09*st2)*(.965+.07*fine)*(1-.16*eng*ss(.42,.7,st)); dirt=c(74,66,56); o=col*(det**1.25*wide**.55*lines*w)[...,None]; dg=(grime*.13+eng*.10*st2)[...,None]; o=o*(1-dg)+dirt*dg
chip=ss(.70,.78,fine)*ss(.55,.7,st2)*.25; o=o*(1-chip[...,None])+c(150,154,156)*chip[...,None]
rough=np.clip(.66+.10*(st2-.5)-.06*chip-.05*grime,0,1)
# markings -------------------------------------------------------------
def deco(mask,u,v,img):   # u,v in 0..1 over the decal, img BGRA float
    global o
    m=mask&(u>0)&(u<1)&(v>0)&(v<1); h,wd=img.shape[:2]; s=cv2.remap(img,(u*wd-.5).astype(np.float32),(v*h-.5).astype(np.float32),cv2.INTER_AREA if False else cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); a=(s[...,3]*m)[...,None]*.92; o=o*(1-a)+s[...,:3]*(det*w)[...,None]*a
fl=cv2.resize(cv2.imread(T3+'flag.png'),(300,200),interpolation=cv2.INTER_AREA).astype(np.float32); fl=np.dstack([fl*.86+c(60,70,70)*.12,np.ones((200,300),np.float32)])
import subprocess
def text(t,h=90,col_=(200,206,208),font=cv2.FONT_HERSHEY_DUPLEX): (tw,th),b=cv2.getTextSize(t,font,3,6); im=np.zeros((th+30,tw+20),np.uint8); cv2.putText(im,t,(10,th+12),font,3,255,6,cv2.LINE_AA); return np.dstack([np.full(im.shape+(3,),col_,np.float32),im.astype(np.float32)/255])
rou=np.zeros((400,400,4),np.float32); rou[...,:3]=(186,194,196)
for r,a in ((190,1),(150,0),(118,1),(52,0)): cv2.circle(rou,(200,200),r,(186,194,196,a),-1,cv2.LINE_AA)
for a in range(5): q=np.radians(-90+(a-2)*26); cv2.line(rou,(200,205),(int(200+44*np.cos(q)),int(205+44*np.sin(q))),(186,194,196,1),7,cv2.LINE_AA)
cv2.line(rou,(200,205),(200,240),(186,194,196,1),8,cv2.LINE_AA)
num=text('9217')
for sd in(-1,1):       # outer faces; from outside the nose is to the left on the port side and to the right on the starboard side
    F=fin&(np.sign(x)==sd)&(nx*sd>.5); U_=lambda z0,wz:(z-z0)/wz*(1 if sd<0 else -1)+.5
    zc=lambda yy:5.15+(yy-.5)*.62        # swept fin: follow the chord line
    deco(F,U_(zc(2.15)+.95,.78),.5-(y-2.12)/.52,fl); deco(F,U_(zc(1.5)+1.15,.62),.5-(y-1.52)/.17,num)
    B_=body&(np.sign(x)==sd)&(nx*sd>.35)&(z<-3); deco(B_,U_(-6.95,.62),.5-(y-.02)/.62,rou*[1,1,1,.62])
    gl=np.zeros((20,200,4),np.float32); gl[...,:3]=(150,196,158); gl[:,:,3]=.75; gl[:,64:68,3]=0; gl[:,132:136,3]=0
    deco(B_,U_(-7.35,.95),.5-(y+.42)/.055,gl); deco(F,U_(zc(.95)+1.0,1.0),.5-(y-.98)/.05,gl)
    wing=body&(np.sign(x)==sd)&(ny>.8); deco(wing,(x*sd-5.55)/.05+.5,.5-(z-3.9)/.7,np.dstack([np.full((8,8,3),(150,196,158),np.float32),np.full((8,8),.7,np.float32)]))
    wl=np.zeros((400,160,4),np.float32); wl[...,:3]=(196,200,200); cv2.rectangle(wl,(14,14),(146,386),(196,200,200,1),6,cv2.LINE_AA); deco(wing,(x*sd-1.12)/.62+.5,.5+(z+1.7)/1.9,wl*[1,1,1,.55])
# dark parts keep the original texture, cockpit loses its teal cast
dk=al.copy(); g=dk.mean(-1,keepdims=True); teal=(satu>18)&~red; dk=np.where(teal[...,None],g*.9+c(4,6,6),dk); dk=np.where(red[...,None],col*.8,dk); dk*=np.where(K==3,.62,.95)[...,None]
O=dk*(1-paint[...,None])+o*paint[...,None]
orm=big[1].astype(np.float32); orm[...,2]=255; orm[...,1]=orm[...,1]*(1-paint)+rough*255*paint; orm[...,0]=orm[...,0]*(1-paint)+34*paint
nrm=big[2].astype(np.float32); h_=(-(s_)*1.0+rv*.35); gy,gx=np.gradient(cv2.GaussianBlur(h_.astype(np.float32),(0,0),1.)); nrm[...,2]-=np.where(cft,gx,0)*190; nrm[...,1]+=np.where(cft,gy,0)*190
# colour swatches for the added parts
for x0,y0,cl,ro,me in ((1.243,.02,c(142,146,148),120,20),(1.243,.10,c(58,60,62),150,60),(1.243,.18,c(96,104,98),110,20),(1.243,.26,c(82,88,70),165,20),(1.243,.34,c(98,103,102),168,30)):
    a=np.s_[int((y0-.015)*N):int((y0+.055)*N),int(x0/SX*N):N]; O[a]=cl; orm[a]=(me,ro,255); nrm[a]=(255,128,128)
# bleed colour outward so mip-maps stay clean
def bleed(im,m): 
    i=ndi.distance_transform_edt(m==0,return_distances=False,return_indices=True); return im[i[0],i[1]]
sw=np.zeros((N,N),bool); sw[:int(.45*N),int(1.243/SX*N):]=True; mk=((M>0)|sw).astype(np.uint8); O=bleed(np.clip(O,0,255),mk); orm=bleed(np.clip(orm,0,255),mk); nrm=np.where((M==0)[...,None]&~sw[...,None],np.float32([255,128,128]),np.clip(nrm,0,255))
cv2.imwrite('out/f15sa.albedo.png',O.astype(np.uint8)); cv2.imwrite('out/f15sa.normal.png',cv2.resize(nrm.astype(np.uint8),(2048,2048),interpolation=cv2.INTER_AREA)); cv2.imwrite('out/f15sa.orm.png',cv2.resize(orm.astype(np.uint8),(2048,2048),interpolation=cv2.INTER_AREA)); cv2.imwrite('v.png',cv2.resize(O.astype(np.uint8),(1400,1400),interpolation=cv2.INTER_AREA))
