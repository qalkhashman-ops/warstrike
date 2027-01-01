# Paints the F-22: pale blue-grey, soft darker blue patches inside the wings, tails and back, light edges, grime that follows the air. No markings.
# The colours depend on where a point lies on the aircraft, not on the texture layout, so patches run on across panel joints. Output: models/f22.glb (colour map inside), f22.c.etc and f22.c.webp.
# usage: python3 tools/jets/f22paint.py            needs numpy, scipy, numba, opencv
import sys,os,json,struct; here=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[here,os.path.dirname(here)]
import numpy as np, numba as nb, cv2; from scipy import ndimage as nd; from glbio import *; from etc import pack
M=os.path.join(here,'../../models/'); j,B=load(M+'f22.glb'); S=4096
@nb.njit
def fill(P,N,U,I,pos,nor,hit,S):
    for t in range(len(I)):
        a,b,c=I[t]; x0,y0,x1,y1,x2,y2=U[a,0]*S,U[a,1]*S,U[b,0]*S,U[b,1]*S,U[c,0]*S,U[c,1]*S; D=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
        if abs(D)<1e-9: continue
        for y in range(max(0,int(min(y0,y1,y2)-1)),min(S,int(max(y0,y1,y2))+2)):
            for x in range(max(0,int(min(x0,x1,x2)-1)),min(S,int(max(x0,x1,x2))+2)):
                u=((y1-y2)*(x+.5-x2)+(x2-x1)*(y+.5-y2))/D; v=((y2-y0)*(x+.5-x2)+(x0-x2)*(y+.5-y2))/D; w=1-u-v
                if u>-.01 and v>-.01 and w>-.01:
                    for k in range(3): pos[y,x,k]=u*P[a,k]+v*P[b,k]+w*P[c,k]; nor[y,x,k]=u*N[a,k]+v*N[b,k]+w*N[c,k]
                    hit[y,x]=1
pos=np.zeros((S,S,3),np.float32); nor=np.zeros((S,S,3),np.float32); hit=np.zeros((S,S),np.uint8); parts=[q for q in prims(j,B) if q[0]!='lod1']
for nm,mt,P,N,U,I in parts:
    if mt=='skin': fill(P,N,U,I,pos,nor,hit,S)
print('painted texels',hit.mean().round(3))
# --- outlines of the wings and tails, to know how far a point is from the nearest edge
R=100; W,H=1500,2000
def shape(sel,ax,ay,ox,oy):
    im=np.zeros((H,W),np.uint8)
    for nm,mt,P,N,U,I in parts:
        T=P[I]; k=sel(nm,T,N[I].mean(1)); 
        if k.any(): cv2.fillPoly(im,[t for t in np.round(np.stack([(T[k][...,ax]+ox)*R,(T[k][...,ay]+oy)*R],-1)).astype(np.int32)],1) if False else [cv2.fillConvexPoly(im,t,1) for t in np.round(np.stack([(T[k][...,ax]+ox)*R,(T[k][...,ay]+oy)*R],-1)).astype(np.int32)]
    return nd.distance_transform_edt(im)/R
tail=lambda n: n[:4] in('elev',)
dW=shape(lambda nm,T,N: (np.abs(T[...,1]).max(1)<.75)&(nm[:3]!='rud')&(nm[:4]!='elev'),0,2,7.5,10)
dE=shape(lambda nm,T,N: np.full(len(T),nm[:4]=='elev'),0,2,7.5,10)
dF=shape(lambda nm,T,N: (nm[:3]=='rud')|((np.abs(T[...,0]).min(1)>1.35)&(T[...,1].min(1)>.35)),2,1,10,2)
at=lambda m,a,b: nd.map_coordinates(m,[b*R,a*R],order=1,mode='nearest')
X,Y,Z=(pos[...,k].copy() for k in range(3)); n=nor/(np.linalg.norm(nor,axis=-1,keepdims=True)+1e-9); A=np.abs(X)
# --- noise in space
rs=np.random.RandomState(22); L=rs.rand(64,64,64).astype(np.float32)
def noise(x,y,z): return nd.map_coordinates(L,[np.mod(x,63),np.mod(y,63),np.mod(z,63)],order=1,mode='wrap')
def fbm(x,y,z,o=4):
    s=0;a=.5;t=0
    for _ in range(o): s+=a*noise(x+31,y+17,z+40); t+=a; x,y,z=x*2.03+7.1,y*2.03+3.7,z*2.03+1.9; a*=.5
    return s/t
sm=lambda a,b,x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); mix=lambda a,b,t: a+(b-a)*t[...,None]
m=hit>0; X,Y,Z,A=X[m],Y[m],Z[m],A[m]; nx,ny=n[...,0][m],n[...,1][m]; side=X*.13 # the two halves are close cousins, not mirror images
w1=fbm(A*.9+side,Y*.9,Z*.9)-.5; w2=fbm(A*.9+9+side,Y*.9+5,Z*.9+2)-.5; f=fbm(A*.62+w1*1.5+side*.3,Y*.6,Z*.46+w2*1.5); g=fbm(A*1.9+w1*2+side,Y*1.9+11,Z*1.4+w2*2)
fin=((Y>.42)&(A>1.45)&(Z>3.2)&(np.abs(nx)>.35))|(Y>1.15)&(Z>3.2); ele=(Z>6.0)&(A>1.9)&~fin; wing=(A>1.75)&~fin&~ele; body=~fin&~ele&~wing
d=np.where(fin,at(dF,Z+10,Y+2),np.where(ele,at(dE,X+7.5,Z+10),at(dW,X+7.5,Z+10)))
base=np.array([161,169,173.]); dark=np.array([99,114,125.]); pale=np.array([190,196,199.]); deep=np.array([82,97,108.]) # RGB as seen
k=np.where(wing|ele|fin,sm(.16,.62,d+w1*.75+(f-.5)*.9),0.); k*=sm(.30,.52,f*.55+g*.25+.22); b=sm(.50,.63,f*.72+g*.28)*.80 # wings: one large patch that leaves a light border. Body: loose clouds
spine=np.exp(-((A-.55)/.5)**2)*sm(-5.2,-3.5,Z)*sm(6,3.5,Z)*sm(.3,.8,ny); k=np.where(body,np.clip(b+spine*.25*sm(.42,.58,g),0,.92),k); k*=np.where(ny<-.3,.62,1.) # the belly is quieter
c=mix(np.broadcast_to(base,(len(X),3)),dark,k); c=mix(c,deep,k*sm(.56,.72,g)*.45)
edge=np.where(wing|ele|fin,sm(.13,.05,d),0.); c=mix(c,pale,edge*.75); c=mix(c,pale,(1-k)*sm(.52,.70,fbm(A*.5+3,Y*.5,Z*.4+20))*.35)
nose=sm(-7.25,-7.45,Z+w1*.02); c=mix(c,np.array([136,146,153.]),nose*.85) # radome
# --- wear: streaks along the air flow, speckle, a little soot round the nozzles
st=fbm(X*5.5,Y*5.5,Z*.55,3)-.5; fine=fbm(X*14,Y*14,Z*9,2)-.5; c*=(1+st*.17+fine*.06)[...,None]; soot=sm(4.6,7.2,Z)*np.exp(-((A-.75)/.8)**2)*np.clip(.55+st*1.6,0,1); c=mix(c,np.array([88,92,96.]),soot*.38)
img=np.zeros((S,S,3),np.float32); img[m]=c
# --- joints: every panel is its own piece of the map, so its rim is a joint
e=nd.distance_transform_edt(hit); img*=(1-.24*np.exp(-(e/2.6)**2)*m)[...,None]
# --- everything that is not skin keeps its old colours; gaps are filled outwards so nothing bleeds in when it shrinks
old=cv2.cvtColor(cv2.imdecode(np.frombuffer(image(j,B,0),np.uint8),1),cv2.COLOR_BGR2RGB) if not os.path.exists('/tmp/f22/old.png') else cv2.cvtColor(cv2.imread('/tmp/f22/old.png'),cv2.COLOR_BGR2RGB)
if old.shape[0]==S and not os.path.exists('/tmp/f22/old.png'): os.makedirs('/tmp/f22',exist_ok=True); cv2.imwrite('/tmp/f22/old.png',cv2.cvtColor(old,cv2.COLOR_RGB2BGR))
keep=np.zeros((S,S),np.uint8); p2=np.zeros((S,S,3),np.float32); q2=p2.copy()
for nm,mt,P,N,U,I in parts:
    if mt in('dark','metal','store'): fill(P,N,U,I,p2,q2,keep,S)
_,(iy,ix)=nd.distance_transform_edt(hit==0,return_indices=True); far=nd.distance_transform_edt(hit==0); o=img[iy,ix]; use=(far<40)&(cv2.dilate(keep,np.ones((9,9)))==0); out=np.where((m|use)[...,None],o,old); out[(keep>0)&~m]=old[(keep>0)&~m]
out=np.clip(out,0,255).astype(np.uint8); half=cv2.resize(out,(2048,2048),interpolation=cv2.INTER_AREA); cv2.imwrite('/tmp/f22/new.png',cv2.cvtColor(half,cv2.COLOR_RGB2BGR))
pack(half,M+'f22.c.etc'); cv2.imwrite(M+'f22.c.webp',cv2.cvtColor(cv2.resize(half,(1024,1024),interpolation=cv2.INTER_AREA),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_WEBP_QUALITY,84])
# --- back into the model
enc=cv2.imencode('.webp',cv2.cvtColor(half,cv2.COLOR_RGB2BGR),[cv2.IMWRITE_WEBP_QUALITY,90])[1].tobytes(); iv=j['images'][0]['bufferView']; new=bytearray()
for i,v in enumerate(j['bufferViews']):
    s=enc if i==iv else bytes(B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]); new+=b'\0'*(-len(new)%8); v['byteOffset']=len(new); v['byteLength']=len(s); new+=s
new+=b'\0'*(-len(new)%4); j['buffers'][0]['byteLength']=len(new); J=json.dumps(j,separators=(',',':')).encode(); J+=b' '*(-len(J)%4)
open(M+'f22.glb','wb').write(b'glTF'+struct.pack('<II',2,28+len(J)+len(new))+struct.pack('<I',len(J))+b'JSON'+J+struct.pack('<I',len(new))+b'BIN\0'+bytes(new)); print('glb',os.path.getsize(M+'f22.glb'),'etc',os.path.getsize(M+'f22.c.etc'))
