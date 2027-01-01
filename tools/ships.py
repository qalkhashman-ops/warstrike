# Warships: geometry, paint and baked shade, all made here. Bow towards -Z, x to starboard, y up from the waterline, metres.
#   python3 tools/ships.py OUT            writes OUT/ships.glb, and ships.{c,n}.png next to this run for tools/etc.py
import numpy as np, sys, json, struct, cv2, numba as nb
from PIL import Image, ImageDraw, ImageFont
A=4096
R={'cvn':(0,0,4096,1024),'cvk':(0,1024,4096,1024),'ddg':(0,2048,2048,256),'ffg':(2048,2048,2048,256),'hull':(0,2304,4096,512),'hul2':(0,2816,4096,256),'plain':(0,3072,1024,1024),'win':(1024,3072,1024,128),'rad':(1024,3200,256,256),'vls':(1280,3200,512,256),'door':(1792,3200,256,256),'vent':(1024,3456,256,256),'open':(1280,3456,512,256),'helo':(1792,3456,256,256),'sw':(1024,3712,1024,128),'deck':(1024,3840,1024,256),'plate':(2048,3072,2048,1024)}
SW=['dark','black','white','yellow','orange','red','glass','grey']; PX=25.6                     # superstructure pixels per metre
def uvr(reg,u,v):                                                                                # 0..1 inside a region, half a texel in from its edge
    x,y,w,h=R[reg]; return np.stack([(x+1+np.clip(u,0,1)*(w-2))/A,(y+1+np.clip(v,0,1)*(h-2))/A],-1)
class Ship:
    def __init__(s): s.T=[]; s.U=[]; s.G=[]; s.F=[]; s.g=0; s.fine=0; s.rng=np.random.default_rng(5); s.lights=[]
    def tri(s,P,U,out=None):
        P=np.asarray(P,float); U=np.asarray(U,float)
        if out is not None and np.dot(np.cross(P[1]-P[0],P[2]-P[0]),out)<0: P=P[::-1]; U=U[::-1]
        if np.linalg.norm(np.cross(P[1]-P[0],P[2]-P[0]))<1e-6: return
        s.T.append(P); s.U.append(U); s.G.append(s.g); s.F.append(s.fine)
    def quad(s,a,b,c,d,ua,ub,uc,ud,out=None,cell=6.):                                            # a b c d in a ring. Cut into cells so that the baked shade has somewhere to live
        a,b,c,d=[np.asarray(q,float) for q in (a,b,c,d)]; ua,ub,uc,ud=[np.asarray(q,float) for q in (ua,ub,uc,ud)]
        n=max(1,int(np.ceil(max(np.linalg.norm(b-a),np.linalg.norm(c-d))/cell))); m=max(1,int(np.ceil(max(np.linalg.norm(d-a),np.linalg.norm(c-b))/cell)))
        f=lambda A_,B_,C_,D_,i,j:(A_*(1-i)+B_*i)*(1-j)+(D_*(1-i)+C_*i)*j
        for i in range(n):
            for j in range(m):
                q=[(i/n,j/m),((i+1)/n,j/m),((i+1)/n,(j+1)/m),(i/n,(j+1)/m)]; p=[f(a,b,c,d,*k) for k in q]; u=[f(ua,ub,uc,ud,*k) for k in q]; s.tri([p[0],p[1],p[2]],[u[0],u[1],u[2]],out); s.tri([p[0],p[2],p[3]],[u[0],u[2],u[3]],out)
    def part(s): s.g+=1
    def plate(s,w,h,reg='plate'):                                                                 # a random piece of plating, w by h metres
        W,H=R[reg][2]/PX,R[reg][3]/PX; fw,fh=min(1,w/W),min(1,h/H); u,v=s.rng.random()*(1-fw),s.rng.random()*(1-fh); return lambda a,b: uvr(reg,np.array(u+a*fw),np.array(v+(1-b)*fh))
    def prism(s,p0,y0,p1,y1,side='plate',top='deck',cell=5.):                                    # p0, p1: rings of (x,z) at the bottom and the top
        p0=[np.array(q,float) for q in p0]; p1=[np.array(q,float) for q in p1]; c=sum(p0)/len(p0); n=len(p0)
        for i in range(n):
            j=(i+1)%n; a,b,c1,d=[np.array([q[0],y,q[1]]) for q,y in ((p0[i],y0),(p0[j],y0),(p1[j],y1),(p1[i],y1))]; w=max(np.linalg.norm(b-a),np.linalg.norm(c1-d)); m=(p0[i]+p0[j])/2-c; out=np.array([m[0],0,m[1]])
            if w<.02: continue
            s.part(); g=s.plate(w,abs(y1-y0),side) if side in('plate','plain') else None
            if g: s.quad(a,b,c1,d,g(0,0),g(1,0),g(1,1),g(0,1),out,cell)
            else: u=[uvr(side,np.array(x),np.array(y_)) for x,y_ in ((0,1),(1,1),(1,0),(0,0))]; s.quad(a,b,c1,d,*u,out,cell)
        if top:
            s.part(); q=np.array(p1); lo,hi=q.min(0),q.max(0); cc=q.mean(0); g=s.plate(hi[1]-lo[1],hi[0]-lo[0],top) if top in('deck','plate','plain') else None; U=(lambda p:g((p[1]-lo[1])/max(hi[1]-lo[1],.1),(p[0]-lo[0])/max(hi[0]-lo[0],.1))) if g else (lambda p:uvr('sw',np.array((SW.index(top)+.5)/8),np.array(.5)))
            for i in range(n): j=(i+1)%n; s.tri([(cc[0],y1,cc[1]),(q[i][0],y1,q[i][1]),(q[j][0],y1,q[j][1])],[U(cc),U(q[i]),U(q[j])],(0,1,0))
    def band(s,p0,y0,p1,y1,f0,f1,edges,reg='win',ppm=PX,off=.07,inset=0.):                         # a strip of windows or panels laid on the faces of a prism
        for i in edges:
            j=(i+1)%len(p0); pt=lambda k,f:np.array([p0[k][0]*(1-f)+p1[k][0]*f,y0*(1-f)+y1*f,p0[k][1]*(1-f)+p1[k][1]*f],float); a,b,c,d=pt(i,f0),pt(j,f0),pt(j,f1),pt(i,f1); n=np.cross(b-a,d-a); n/=np.linalg.norm(n); cen=np.mean([[q[0],0,q[1]] for q in p0],0); m=(a+b)/2
            if np.dot(n,[m[0]-cen[0],0,m[2]-cen[2]])<0: n=-n
            a,b,c,d=[q+n*off for q in (a,b,c,d)]; a,b,c,d=a+(b-a)*inset,b+(a-b)*inset,c+(d-c)*inset,d+(c-d)*inset; w=np.linalg.norm(b-a); fw=min(1,w*ppm/R[reg][2]) if reg in('win',) else 1; o=s.rng.random()*(1-fw) if reg=='win' else 0; s.part(); u=(lambda x,y:uvr('sw',np.array((SW.index(reg)+.5)/8),np.array(.5))) if reg in SW else (lambda x,y:uvr(reg,np.array(o+x*fw),np.array(y))); s.quad(a,b,c,d,u(0,1),u(1,1),u(1,0),u(0,0),n,20)
    def box(s,x,y,z,w,h,d,m='plain',top=None,turn=0.,tilt=0.):
        c,q=np.cos(turn),np.sin(turn); pts=[(x+a*c-b*q,z+a*q+b*c) for a,b in ((-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2))]
        if m in SW:
            u=uvr('sw',np.array((SW.index(m)+.5)/8),np.array(.5)); s.part(); ring=[(np.array([p[0],y,p[1]]),np.array([p[0],y+h,p[1]])) for p in pts]; cen=np.array([x,0,z])
            for i in range(4): j=(i+1)%4; a,b=ring[i]; c_,d_=ring[j]; mid=(a+c_)/2-cen; mid[1]=0; s.part(); s.quad(a,c_,d_,b,u,u,u,u,mid,99)
            s.part(); s.quad(ring[0][1],ring[1][1],ring[2][1],ring[3][1],u,u,u,u,(0,1,0),99)
        else: s.prism(pts,y,pts,y+h,m,top or m,8)
    def tube(s,a,b,r0,r1,n=10,m='plain',cap=True):                                                # a cone between two points
        a,b=np.array(a,float),np.array(b,float); ax=b-a; L=np.linalg.norm(ax); ax/=L; t=np.cross(ax,(0,1,0) if abs(ax[1])<.9 else (1,0,0)); t/=np.linalg.norm(t); q=np.cross(ax,t); g=s.plate(max(6.28*r0,.5),L,m) if m in('plate','plain') else None; U=g or (lambda x,y:uvr('sw',np.array((SW.index(m)+.5)/8),np.array(.5))); s.part(); ring=[(t*np.cos(k/n*6.2832)+q*np.sin(k/n*6.2832)) for k in range(n+1)]
        for k in range(n): s.quad(a+ring[k]*r0,a+ring[k+1]*r0,b+ring[k+1]*r1,b+ring[k]*r1,U(k/n,0),U((k+1)/n,0),U((k+1)/n,1),U(k/n,1),ring[k]+ring[k+1],12)
        if cap and r1>.05:
            s.part(); u=U(.5,.5)
            for k in range(n): s.tri([b,b+ring[k]*r1,b+ring[k+1]*r1],[u,u,u],ax)
    def dome(s,x,y,z,r,m='white',n=10,low=-.3):
        u=uvr('sw',np.array((SW.index(m)+.5)/8),np.array(.5)) ; s.part(); el=np.linspace(np.arcsin(low),np.pi/2,max(4,n//2)+1); P=lambda e,k:np.array([x+r*np.cos(e)*np.cos(k/n*6.2832),y+r*np.sin(e),z+r*np.cos(e)*np.sin(k/n*6.2832)])
        for e0,e1 in zip(el[:-1],el[1:]):
            for k in range(n): a,b,c,d=P(e0,k),P(e0,k+1),P(e1,k+1),P(e1,k); s.quad(a,b,c,d,u,u,u,u,(a+b+c+d)/4-np.array([x,y-.2*r,z]),99)
    def ciws(s,x,y,z,face=0.): s.box(x,y,z,2.2,1.3,2.2,'plain',turn=face); s.tube((x,y+1.3,z),(x,y+2.9,z),.95,.85,10,'white'); s.dome(x,y+2.9,z,.85,'white',10,0); f=np.array([np.sin(face),0,-np.cos(face)]); p=np.array([x,y+1.9,z]); s.tube(p+f*.6,p+f*2.6,.22,.16,6,'dark')
    def mastpole(s,x,y0,y1,z,r=.25): s.tube((x,y0,z),(x,y1,z),r,r*.45,6,'plain')
# ---------------------------------------------------------------------------------------------------------------- hulls
def interp(z,pts): a=np.array(pts,float); return np.interp(z,a[:,0],a[:,1])
def hull(s,z0,z1,lev,beam,top,reg,yhi,span,step):                                                  # lev: list of f(z)->(height); beam(k,z)->half width for side +1/-1; top: deck outline
    zs=np.unique(np.round(np.r_[np.arange(z0,z1,step),z1,np.linspace(z0,z0+18,16),top],3)); K=len(lev)
    X=np.array([[[beam(k,z,sd) for k in range(K)] for z in zs] for sd in (1,-1)]); Y=np.array([[lev[k](z) for k in range(K)] for z in zs]); L=z1-z0
    U=lambda z,y:uvr(reg,np.array((z-z0)/L),np.array((yhi-y)/span))
    for si,sd in enumerate((1,-1)):
        s.part()
        for i in range(len(zs)-1):
            for k in range(K-1):
                a,b,c,d=(X[si,i,k],i,k),(X[si,i+1,k],i+1,k),(X[si,i+1,k+1],i+1,k+1),(X[si,i,k+1],i,k+1)
                if max(a[0],b[0],c[0],d[0])<.03: continue
                p=[np.array([sd*q[0],Y[q[1],q[2]],zs[q[1]]]) for q in (a,b,c,d)]; u=[U(q[2],q[1]) for q in p]; s.quad(*p,*u,None if False else (sd,.0,-.02 if zs[i]<z0+30 else 0),7)
    i=len(zs)-1; s.part()
    for k in range(K-1): a,b=X[0,i,k],X[0,i,k+1]; c,d=X[1,i,k],X[1,i,k+1]; y0,y1=Y[i,k],Y[i,k+1]; v=lambda x,y:uvr(reg,np.array(.90+x/L),np.array((yhi-y)/span)); s.quad((-c,y0,z1),(a,y0,z1),(b,y1,z1),(-d,y1,z1),v(-c,y0),v(a,y0),v(b,y1),v(-d,y1),(0,0,1),7)
    return zs,X,Y
def decktop(s,zs,xr,xl,y,reg,z0,L,W,n=14):
    U=lambda x,z:uvr(reg,np.array((z-z0)/L),np.array((x+W/2)/W)); s.part()
    for a,b in zip(zs[:-1],zs[1:]):
        for i in range(n):
            f,g=i/n,(i+1)/n; q=lambda z,t:(-xl(z)+(xr(z)+xl(z))*t); p=[(q(a,f),y(a),a),(q(a,g),y(a),a),(q(b,g),y(b),b),(q(b,f),y(b),b)]; s.quad(*p,*[U(r[0],r[2]) for r in p],(0,1,0),99)
def rail(s,xf,y,z0,z1,sd,step=5.,h=1.1):                                                           # stanchions and two wires, for the close view only
    f=s.fine; s.fine=1; zz=np.arange(z0,z1,step); u=uvr('sw',np.array(7.5/8),np.array(.5))
    for a,b in zip(zz[:-1],zz[1:]):
        for k in (.55,1.): s.part(); p,q=np.array([sd*xf(a),y(a)+h*k,a]),np.array([sd*xf(b),y(b)+h*k,b]); w=np.array([0,.05,0]); s.quad(p-w,q-w,q+w,p+w,u,u,u,u,(sd,0,0),99); s.quad(p-w,q-w,q+w,p+w,u,u,u,u,(-sd,0,0),99)
        s.box(sd*xf(a),y(a),a,.09,h,.09,'grey')
    s.fine=f
# ---------------------------------------------------------------------------------------------------------------- carriers
def carrier(kind):
    s=Ship(); own=kind=='cvn'
    if own: z0,z1,H=-168.,165.,19.5; W=83.; B=20.4; XR=[(z0,11),(-162,15.5),(-150,18.5),(-118,20.5),(-80,24),(-62,33),(-30,36.5),(60,38),(96,38),(112,34.5),(140,28),(158,24),(z1,21)]; XL=[(z0,11),(-162,15),(-150,17.5),(-118,20),(-92,23),(-74,31),(-58,37),(-44,40.5),(30,41),(96,40),(124,36),(140,29),(158,24),(z1,21)]; jump=lambda z:0.*z
    else: z0,z1,H=-152.,150.,18.6; W=83.; B=18.6; XR=[(z0,10.5),(-146,14),(-130,17),(-100,20.5),(-70,26),(-52,33),(30,36),(78,35),(100,30),(130,24),(z1,20)]; XL=[(z0,10.5),(-146,14),(-130,17),(-100,20),(-72,24),(-54,31),(-40,35),(70,36.5),(104,33),(126,27),(z1,20)]; jump=lambda z:.0026*np.maximum(0,-96-z)**2
    L=z1-z0; xr=lambda z:interp(z,XR); xl=lambda z:interp(z,XL); ox=lambda z,sd:xr(z) if sd>0 else xl(z)
    ys=[-2.5,0,3.5,7.5,11.,H-2.2,H-1.1,H-.02]; rise=[0,0,.0,.1,.45,.9,1,1]; stem=lambda z:-9. if z>=z0+17.5 else min(H-2.2+jump(z)*.9,H*((z0+17.5-z)/17)**(1/.9)); lev=[(lambda z,k=k:max(ys[k]+rise[k]*jump(z),stem(z)) if k<5 else ys[k]+rise[k]*jump(z)) for k in range(8)]
    def b(y,z):
        zs=z0+17.5-17*max(0,min(y,H)/H)**.9; q=max(0,z-zs); lam=36-20*max(0,min(1,y/H)); f=(1-np.exp(-q/lam)); return B*f*(1-.16*max(0,(z-(z1-50))/50)**2)
    beam=lambda k,z,sd:b(max(ys[k],min(stem(z),H-2.2)),z) if k<5 else (max(b(ys[k],z),ox(z,sd)-1.6) if k==5 else ox(z,sd))
    zs,_,_=hull(s,z0,z1,lev,beam,[q[0] for q in XR+XL],'hull',22,25,5.); u=uvr('hull',np.array(.5),np.array(.15)); s.part(); [s.quad((-beam(k,z0,-1),lev[k](z0),z0),(beam(k,z0,1),lev[k](z0),z0),(beam(k+1,z0,1),lev[k+1](z0),z0),(-beam(k+1,z0,-1),lev[k+1](z0),z0),u,u,u,u,(0,0,-1),7) for k in (5,6)]; dy=lambda z:H+jump(z); decktop(s,zs,xr,xl,dy,kind,z0,L,W)
    rail(s,lambda z:xr(z)+.1,lambda z:dy(z)-1.15,-120,z1-8,1); rail(s,lambda z:xl(z)+.1,lambda z:dy(z)-1.15,-120,z1-8,-1)
    # openings in the ship's side: hangar doors with light behind them, mooring decks, vents
    def hole(z,w,y,h,sd,reg='open',push=.0):
        x=(lambda yy:np.interp(yy,ys,[beam(k,z,sd) for k in range(8)])); a,b_=y,y+h; n=(sd,0,0); p=[(sd*(x(a)+.16),a,z-w/2),(sd*(x(a)+.16),a,z+w/2),(sd*(x(b_)+.16),b_,z+w/2),(sd*(x(b_)+.16),b_,z-w/2)]; s.part(); u=[uvr(reg,np.array(q),np.array(r)) for q,r in ((0,1),(1,1),(1,0),(0,0))]; s.quad(*p,*u,n,40)
    for z in ((-48,14,104) if own else (-34,44)): hole(z,24,8.2,7.6,1)
    hole(118 if own else 92,22,8.2,7.6,-1)
    for z in np.arange(-110,140,26): hole(z+9,4,10.9,2.2,1,'vent'); hole(z,4,10.9,2.2,-1,'vent')
    w=13; s.part(); u=[uvr('open',np.array(q),np.array(r)) for q,r in ((0,1),(1,1),(1,0),(0,0))]; s.quad((-w,8.5,z1+.15),(w,8.5,z1+.15),(w,14.5,z1+.15),(-w,14.5,z1+.15),*u,(0,0,1),40)
    # life rafts, in rows under the deck edge, and whip antennas folded outwards
    s.fine=1
    for sd in (1,-1):
        for z in np.arange(-100,136,3.1):
            if s.rng.random()<.72 and not (sd>0 and any(abs(z-q)<13 for q in ((-48,14,104) if own else (-34,44)))): x=ox(z,sd); s.tube((sd*(x-.2),H-2.5,z-.75),(sd*(x-.2),H-2.5,z+.75),.36,.36,7,'white')
        for z in np.arange(-88,130,29): x=ox(z,sd); s.tube((sd*x,H-1.3,z),(sd*(x+8.5),H-.3,z),.10,.05,4,'grey',False)
    s.fine=0
    # island
    if own:
        cx=29.5; a=[(cx-5.2,58),(cx+5.2,58),(cx+6.3,64),(cx+6.3,94),(cx+4.5,98),(cx-4.5,98),(cx-5.8,92),(cx-5.8,64)]; t=lambda p,k,dz0=0,dz1=0:[(cx+(x-cx)*k,np.clip(z,58+dz0,98-dz1)) for x,z in p]
        s.prism(a,H,t(a,.97),H+7.5); b1=t(a,1.10,-.8,6); b2=t(a,1.06,0,7); s.prism(b1,H+7.5,b2,H+11.8); s.band(b1,H+7.5,b2,H+11.8,.42,.80,range(8)); c0=t(a,.92,2.5,13); c1=t(a,.86,3.5,14); s.prism(c0,H+11.8,c1,H+16); s.band(c0,H+11.8,c1,H+16,.40,.78,range(8))
        d0=[(cx-4,66),(cx+4,66),(cx+5.4,69),(cx+5.4,80),(cx+3,83),(cx-3,83),(cx-5.4,80),(cx-5.4,69)]; d1=[(cx+(x-cx)*.72,74.5+(z-74.5)*.74) for x,z in d0]; s.prism(d0,H+16,d1,H+25.5,'plain'); s.band(d0,H+16,d1,H+25.5,.16,.86,(0,),'rad',inset=.08); s.band(d0,H+16,d1,H+25.5,.16,.86,(2,6),'rad',inset=.14); s.band(d0,H+16,d1,H+25.5,.3,.8,(4,),'rad',inset=.1)
        m0=[(cx-1.5,73),(cx+1.5,73),(cx+1.5,76.4),(cx-1.5,76.4)]; m1=[(cx-.6,74),(cx+.6,74),(cx+.6,75.4),(cx-.6,75.4)]; top=H+25.5; s.prism(m0,top,m1,top+15,'plain')
        for y,w_ in ((3.2,11),(6.8,8.4),(10.2,5.4)): s.box(cx,top+y,74.6,w_,.28,.9,'plain'); [s.dome(cx+q*w_*.46,top+y+.55,74.6,.62,'white',8) for q in (-1,1)]; s.box(cx+w_*.25,top+y+.28,74.6,.9,1.1,.5,'grey')
        s.mastpole(cx,top+15,top+23,74.7,.3); s.tube((cx,top+13,74.7),(cx,top+14.2,74.7),1.3,1.3,10,'plain'); s.box(cx,H+11.8,87.8,4.6,2.6,4.6,'plain'); s.dome(cx,H+16.2,87.8,2.4,'white',14); s.dome(cx-2.3,H+8.7,95.2,1.5,'white',12); s.dome(cx+2.5,H+8.7,95.2,1.5,'white',12); s.box(cx+4.6,H+11.8,60.5,2.2,1.6,2.2,'plain')
        s.lights+=[(cx,top+23.4,74.7,1),(cx-5,top+3.4,74.6,1),(cx+5,top+3.4,74.6,1)]; s.box(cx,H,52,7,4.2,5,'plate'); s.box(cx+1,H,103,6,3.4,6,'plate')
        crane=(28,118); s.box(*(crane[0],H,crane[1]),4.2,2.2,9,'yellow'); s.tube((crane[0],H+2,crane[1]+2),(crane[0]-1,H+10,crane[1]-10),.45,.3,6,'yellow')
    else:
        cx=27; a=[(cx-5,-6),(cx+5,-6),(cx+6.6,0),(cx+6.6,46),(cx+5,51),(cx-5,51),(cx-6,45),(cx-6,0)]; t=lambda p,k,lo=-6,hi=51:[(cx+(x-cx)*k,np.clip(z,lo,hi)) for x,z in p]
        s.prism(a,H,t(a,.96),H+8.5); b1=t(a,1.10,-6.8,44); b2=t(a,1.05,-6,43); s.prism(b1,H+8.5,b2,H+13); s.band(b1,H+8.5,b2,H+13,.42,.78,range(8)); c0=t(a,.94,-3.5,40); c1=t(a,.86,-2.5,39); s.prism(c0,H+13,c1,H+18); s.band(c0,H+13,c1,H+18,.46,.80,range(8)); s.prism(t(a,.8,0,24),H+18,t(a,.74,1,23),H+22)
        d0=[(cx-4.4,4),(cx+4.4,4),(cx+5.2,7),(cx+5.2,17),(cx+4.4,20),(cx-4.4,20),(cx-5.2,17),(cx-5.2,7)]; d1=[(cx+(x-cx)*.8,12+(z-12)*.8) for x,z in d0]; s.prism(d0,H+22,d1,H+30,'plain'); s.band(d0,H+22,d1,H+30,.12,.88,(0,4),'rad',inset=.1); s.band(d0,H+22,d1,H+30,.12,.88,(2,6),'rad',inset=.16); s.tube((cx,H+30,12),(cx,H+36,12),2.7,2.3,14,'plain'); s.dome(cx,H+36,12,2.3,'white',14,0); s.mastpole(cx,H+38,H+50,12,.3); [s.box(cx,H+y,12,w_,.3,.8,'plain') for y,w_ in ((41,8),(44.5,5.5))]
        f0=[(cx-3.6,30),(cx+4.6,30),(cx+4.6,43),(cx-3.6,43)]; f1=[(cx-2.4,32),(cx+4.4,32),(cx+4.4,42),(cx-2.4,42)]; s.prism(f0,H+18,f1,H+27.5,'plain','black'); s.band(f0,H+18,f1,H+27.5,.74,1.0,range(4),'black'); s.dome(cx-2,H+20.5,27,2.2,'white',12); s.lights+=[(cx,H+50.4,12,1),(cx-3.6,H+41.5,12,1),(cx+3.6,H+41.5,12,1)]
        s.box(cx,H,-12,7,3.6,6,'plate'); s.box(cx+1,H,58,6,3.4,7,'plate')
    # defences on their own platforms
    for x,z,f in (((36.5,-52,1.2),(-38.5,-36,-1.2),(31,122,1.9),(-35.5,118,-1.9)) if own else ((34,-40,1.2),(-34,-30,-1.2),(31,92,1.9),(-33,100,-1.9),(18,-118,.6),(-18,-118,-.6))): sd=np.sign(x); o=ox(z,sd); s.box(sd*(o+1.6),H-5.4,z,5.4,1.1,7.5,'plain'); s.box(sd*(o+1.7),H-4.3,z-2.4,3.4,2.6,2.2,'plate'); s.ciws(sd*(o+2.1),H-4.3,z+1.5,f)
    for k in range(9 if own else 6): z=s.rng.uniform(44,120); x=(20.5 if own else 17)+s.rng.uniform(-1.5,1.5); s.box(x,H+.25,z,1.7,1.0,3.1,'yellow',turn=s.rng.uniform(-.5,.5)); s.box(x,H+1.2,z+.4,1.3,.7,.9,'dark')
    for z in np.arange(z0+14,z1-4,11.5): s.lights+=[(xr(z)-.3,dy(z)+.25,z,0),(-xl(z)+.3,dy(z)+.25,z,0)]
    return s,dict(len=L,z0=z0,z1=z1,half=41,deck=H,top=H+50)
# ---------------------------------------------------------------------------------------------------------------- destroyer and frigate
def warship(kind):
    s=Ship(); big=kind=='ddg'; z0,z1,B,hb=(-77.,78.,9.8,8.2) if big else (-56.,56.,6.9,6.4); L=z1-z0; W=19.6 if big else 13.8; fw=3.4 if big else 2.6; aft=z1-(27 if big else 21)
    dk=lambda z:hb+fw*np.clip((z0+46-z)/46,0,1)**1.7-(1.9 if big else 1.3)*np.clip((z-aft)/2.,0,1)
    fr=[-.32,0,.35,.7,.985,1.]; rk=11 if big else 8.5; fs=lambda z:0. if z>=z0+rk else min(.985,(1-(z-z0)/rk)**(1/.9)); lev=[(lambda z,f=f:max(f,fs(z))*dk(z) if max(f,fs(z))>0 else f*6) for f in fr]
    def b(f,z):
        zs=z0+(11 if big else 8.5)*(1-np.clip(f,0,1)**.9); q=max(0,z-zs); lam=(21-12.5*np.clip(f,0,1))*(1 if big else .72); return B*(1-np.exp(-q/lam))*(.93+.07*np.clip(f,0,1))*(1-.18*max(0,(z-(z1-38))/38)**2)
    beam=lambda k,z,sd:b(max(fr[k],fs(z)),z) if z>z0+.01 else 0.
    zs,_,_=hull(s,z0,z1,lev,beam,[aft-.01,aft+2.01],'hul2',13,15,3.6); x=lambda z:b(1.,z); decktop(s,zs,x,x,dk,kind,z0,L,W,8); rail(s,lambda z:x(z)-.12,dk,z0+6,z1-1,1,3.); rail(s,lambda z:x(z)-.12,dk,z0+6,z1-1,-1,3.)
    def block(w0,w1,a,b_,y0,y1,sf=0.,sa=0.,nose=.35,side='plate',top='deck'):                       # a deckhouse with its front corners cut: half widths, z from a to b, lean of front and back
        c=nose*w0; p=[(-w0+c,a),(w0-c,a),(w0,a+c*1.3),(w0,b_),(-w0,b_),(-w0,a+c*1.3)]; q=[(-w1+c*w1/w0,a+sf),(w1-c*w1/w0,a+sf),(w1,a+c*1.3+sf),(w1,b_-sa),(-w1,b_-sa),(-w1,a+c*1.3+sf)]; s.prism(p,y0,q,y1,side,top,4.); return p,q
    if big:
        d=dk(-30); s.box(0,dk(-62),-58.5,3.6,1.3,5.2,'plain'); t0=[(-1.9,-61.8),(1.9,-61.8),(2.3,-56),(-2.3,-56)]; t1=[(-1.1,-60.2),(1.1,-60.2),(1.5,-56.5),(-1.5,-56.5)]; s.prism(t0,dk(-60)+1.3,t1,dk(-60)+4.,'plain','plain'); s.tube((0,dk(-60)+2.7,-61),(0,dk(-60)+4.2,-69.6),.26,.17,8,'plain')
        s.box(0,dk(-46)-.1,-45.5,9.5,.9,10.5,'plain'); s.part(); y=dk(-46)+.84; u=[uvr('vls',np.array(q),np.array(r)) for q,r in ((0,1),(1,1),(1,0),(0,0))]; s.quad((-4.5,y,-40.6),(4.5,y,-40.6),(4.5,y,-50.4),(-4.5,y,-50.4),*u,(0,1,0),40)
        p,q=block(8.7,8.1,-37,-4,d,d+6.5,1.2,0,.45); p,q=block(8.1,6.7,-35.2,-7,d+6.5,d+13.6,2.4,.8,.72); s.band(p,d+6.5,q,d+13.6,.22,.86,(1,5),'rad',inset=.20); s.band(p,d+6.5,q,d+13.6,.60,.86,(0,)); p,q=block(6.6,6.0,-31.5,-9,d+13.6,d+17,.7,.3,.42); s.band(p,d+13.6,q,d+17,.38,.82,(0,1,5)); s.band(p,d+13.6,q,d+17,.38,.82,(2,4),off=.06,inset=.05)
        s.ciws(0,d+6.5,-35.9,0) if False else None; block(3.,2.6,-37.,-33.2,d+6.5,d+7.6,0,0,.2); s.ciws(0,d+7.6,-35.2,0)
        m0=[(-2.5,-23),(2.5,-23),(2.5,-16.5),(-2.5,-16.5)]; m1=[(-.7,-18.6),(.7,-18.6),(.7,-16.2),(-.7,-16.2)]; t=d+17; s.prism(m0,t,m1,t+15,'plain','plain')
        for y,w_ in ((5,9.6),(8.6,7.6),(11.8,5)): zz=-20+y*.18; s.box(0,t+y,zz,w_,.25,.8,'plain'); [s.dome(k*w_*.45,t+y+.55,zz,.55,'white',8) for k in (-1,1)]
        s.box(0,t+2.6,-22.6,3.2,2.,.5,'dark'); s.tube((0,t+15,-17.4),(0,t+16.4,-17.4),.9,.9,8,'white'); s.mastpole(0,t+16,t+23,-17.3,.2); s.lights+=[(0,t+23.3,-17.3,1),(4.4,t+5.4,-19,1),(-4.4,t+5.4,-19,1)]; [s.dome(k*4.4,t+1.1,-12,1.25,'white',12) for k in (-1,1)]
        p,q=block(8.3,7.6,-4,46,d,d+5.8,0,.5,.06); 
        for a_ in (-1.5,25.5): f0=[(-3.5,a_),(3.5,a_),(3.5,a_+10.5),(-3.5,a_+10.5)]; f1=[(-2.3,a_+2.4),(2.3,a_+2.4),(2.3,a_+9.8),(-2.3,a_+9.8)]; s.prism(f0,d+5.8,f1,d+14.5,'plain','black'); s.band(f0,d+5.8,f1,d+14.5,.10,.48,(1,3),'vent',inset=.18); [s.tube((k*1.1,d+14.3,a_+6),(k*1.1,d+15.6,a_+6.4),.8,.75,9,'black') for k in (-1,1)]
        for a_ in (10.5,15.5): [s.tube((k*6.2,d+6.4,a_+k_*1.0),(-k*1.,d+8.6,a_+k_*1.0),.34,.34,7,'plain') for k,k_ in ((1,-1),(1,0),(-1,1),(-1,2))]
        p,q=block(7.6,6.9,37.5,51,d+5.8,d+9.8,.6,.4,.1); s.ciws(0,d+9.8,40.2,np.pi); s.part(); y=d+9.84; s.quad((-4,y,50),(4,y,50),(4,y,43),(-4,y,43),*u,(0,1,0),40)
        for k in (-1,1): s.part(); uu=[uvr('door',np.array(a_),np.array(b_)) for a_,b_ in ((0,1),(1,1),(1,0),(0,0))]; zq=51.12; s.quad((k*3.9-2.9,d-.1+.0,zq),(k*3.9+2.9,d-.1,zq),(k*3.9+2.9,d+5.2,zq-.05),(k*3.9-2.9,d+5.2,zq-.05),*uu,(0,0,1),40)
        p,q=block(8.2,7.7,46,51,d-.05,d+5.8,0,0,.02)
        for k in (-1,1): s.box(k*7.9,d+6.0,4,1.9,1.1,6.5,'orange'); s.box(k*7.7,d+5.8,21,1.6,1.5,3.4,'plain'); s.tube((k*7.6,dk(-50)+.1,-52),(k*7.6,dk(-50)+.1,-49),.5,.5,7,'dark')
        s.dome(0,d+10.9,46.5,1.1,'white',10) if False else None; s.dome(4.6,d+10.6,48,1.,'white',10); hp=(0,62.5)
    else:
        d=dk(-22); t0=[(-1.5,-44),(1.5,-44),(1.8,-39.6),(-1.8,-39.6)]; t1=[(-.8,-42.6),(.8,-42.6),(1.2,-40),(-1.2,-40)]; s.prism(t0,dk(-42)-.1,t1,dk(-42)+2.5,'plain','plain'); s.tube((0,dk(-42)+1.4,-43),(0,dk(-42)+2.4,-49),.17,.11,7,'plain'); s.box(0,dk(-33),-33.5,5.2,.7,5.4,'plain'); y=dk(-33)+.74; u=[uvr('vls',np.array(a),np.array(b_)) for a,b_ in ((0,1),(1,1),(1,0),(0,0))]; s.part(); s.quad((-2.4,y,-31),(2.4,y,-31),(2.4,y,-36),(-2.4,y,-36),*u,(0,1,0),40)
        p,q=block(6.3,5.6,-29,34,d,d+5.6,2.4,.4,.45); s.band(p,d,q,d+5.6,.1,.4,(3,5),'vent',inset=.46) if False else None; p,q=block(5.5,4.7,-25.8,-6,d+5.6,d+9.4,1.5,.8,.5); s.band(p,d+5.6,q,d+9.4,.42,.82,(0,1,5)); s.band(p,d+5.6,q,d+9.4,.42,.82,(2,4),inset=.04)
        m0=[(-2.7,-18),(2.7,-18),(3.3,-15.6),(3.3,-10),(2.7,-8),(-2.7,-8),(-3.3,-10),(-3.3,-15.6)]; m1=[(a_*.52,-13+(b_+13)*.5) for a_,b_ in m0]; s.prism(m0,d+9.4,m1,d+18.5,'plain','plain'); s.band(m0,d+9.4,m1,d+18.5,.30,.86,(0,4),'rad',inset=.14); s.band(m0,d+9.4,m1,d+18.5,.30,.86,(2,6),'rad',inset=.16); s.mastpole(0,d+18.5,d+27,-13,.2); s.box(0,d+21.5,-13,4.4,.22,.6,'plain'); [s.dome(k*2.1,d+22,-13,.45,'white',8) for k in (-1,1)]; s.lights+=[(0,d+27.3,-13,1)]
        f0=[(-2.7,3),(2.7,3),(2.7,14),(-2.7,14)]; f1=[(-1.9,5),(1.9,5),(1.9,13.4),(-1.9,13.4)]; s.prism(f0,d+5.6,f1,d+11.5,'plain','black'); s.band(f0,d+5.6,f1,d+11.5,.12,.5,(1,3),'vent',inset=.2); [s.tube((k*3.6,d+6.1,a_-.6),(-k*1.2,d+7.8,a_-.6),.3,.3,7,'plain') for k,a_ in ((1,-1.6),(1,-.6),(-1,.5),(-1,1.5))]
        p,q=block(5.2,4.7,20,34,d+5.6,d+7.4,.5,.3,.1); s.ciws(0,d+7.4,29.5,np.pi); s.dome(0,d+8.6,24,1.05,'white',10); s.part(); uu=[uvr('door',np.array(a),np.array(b_)) for a,b_ in ((0,1),(1,1),(1,0),(0,0))]; s.quad((-3,d-.1,34.1),(3,d-.1,34.1),(3,d+4.9,33.75),(-3,d+4.9,33.75),*uu,(0,0,1),40)
        for k in (-1,1): s.box(k*5.6,d+5.8,17.5,1.5,.9,5,'orange')
        hp=(0,45.5)
    for z in np.arange(z0+12,z1-3,13): s.lights+=[(x(z)-.2,dk(z)+1.,z,0),(-x(z)+.2,dk(z)+1.,z,0)]
    return s,dict(len=L,z0=z0,z1=z1,half=W/2,deck=hb,top=hb+(40 if big else 27))
# ---------------------------------------------------------------------------------------------------------------- smooth normals and baked shade
def finish(s,crease=34):
    T=np.array(s.T); U=np.array(s.U); G=np.array(s.G); F=np.array(s.F); f=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); ar=np.linalg.norm(f,axis=1); fn=f/ar[:,None]; K=np.c_[np.round(T.reshape(-1,3)*200).astype(np.int64),np.repeat(G,3)]; _,w=np.unique(K,axis=0,return_inverse=True); w=w.ravel(); o=np.argsort(w,kind='stable'); st=np.r_[0,np.flatnonzero(np.diff(w[o]))+1,len(w)]; N=np.zeros((len(w),3)); cs=np.cos(np.radians(crease))
    for a,b in zip(st[:-1],st[1:]): c=o[a:b]; t=c//3; g=fn[t]; N[c]=((g@g.T>cs)[...,None]*(g*ar[t][:,None])[None]).sum(1)
    N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12; return T,N.reshape(-1,3,3),U,F
@nb.njit(parallel=True,fastmath=True)
def raster(Q,S):
    nt=8; Z=np.full((nt,S,S),-1e9,np.float32)
    for w in nb.prange(nt):
        for t in range(w,Q.shape[0],nt):
            a,b,c=Q[t,0],Q[t,1],Q[t,2]; x0=max(0,int(min(a[0],b[0],c[0]))); x1=min(S-1,int(max(a[0],b[0],c[0]))+1); y0=max(0,int(min(a[1],b[1],c[1]))); y1=min(S-1,int(max(a[1],b[1],c[1]))+1); d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
            if abs(d)<1e-9: continue
            for y in range(y0,y1+1):
                for x in range(x0,x1+1):
                    u=((x+.5-a[0])*(c[1]-a[1])-(c[0]-a[0])*(y+.5-a[1]))/d; v=((b[0]-a[0])*(y+.5-a[1])-(x+.5-a[0])*(b[1]-a[1]))/d
                    if u>=-.001 and v>=-.001 and u+v<=1.002:
                        z=a[2]+(b[2]-a[2])*u+(c[2]-a[2])*v
                        if z>Z[w,y,x]: Z[w,y,x]=z
    O=np.empty((S,S),np.float32)
    for y in nb.prange(S):
        for x in range(S):
            m=-1e9
            for w in range(nt): m=max(m,Z[w,y,x])
            O[y,x]=m
    return O
def shade(T,N,nd=110,S=1500):
    P=T.reshape(-1,3); Nn=N.reshape(-1,3); c=(P.min(0)+P.max(0))/2; r=np.linalg.norm(P-c,axis=1).max()*1.01; A_=np.zeros(len(P)); Wt=np.zeros(len(P)); E=P+Nn*.32
    for i in range(nd):
        y=-.25+1.25*(i+.5)/nd; a=i*2.399963; k=np.sqrt(max(0,1-y*y)); d=np.array([np.cos(a)*k,y,np.sin(a)*k]); d/=np.linalg.norm(d); u=np.cross(d,(0,1,0) if abs(d[1])<.95 else (1,0,0)); u/=np.linalg.norm(u); v=np.cross(d,u); M=np.stack([u,v,d]); q=lambda X:np.stack([((X-c)@u/r*.5+.5)*S,((X-c)@v/r*.5+.5)*S,(X-c)@d],-1); Z=raster(q(T.reshape(-1,3)).reshape(-1,3,3),S); e=q(E); ix=np.clip(e[:,0].astype(int),0,S-1); iy=np.clip(e[:,1].astype(int),0,S-1); vis=e[:,2]>=Z[iy,ix]-.30; w=np.clip(Nn@d,0,None)*(1. if y>0 else .30); A_+=w*vis; Wt+=w
    return np.clip(A_/np.maximum(Wt,1e-6),0,1).reshape(-1,3)
# ---------------------------------------------------------------------------------------------------------------- paint
FT=next((f for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf') if __import__('os').path.exists(f)),None)
def paint():
    rng=np.random.default_rng(3); im=np.zeros((A,A,3),np.float32); h=np.zeros((A,A),np.float32); c3=lambda r,g,b:np.array([r,g,b],np.float32)
    def noise(w,hh,sx,sy,oct=3,seed=0):
        o=np.zeros((hh,w),np.float32); a=1.; q=0; r=np.random.default_rng(seed)
        for i in range(oct): o+=a*cv2.resize(r.random((max(2,int(sy*2**i)),max(2,int(sx*2**i)))).astype(np.float32),(w,hh),interpolation=cv2.INTER_CUBIC); q+=a; a*=.55
        return o/q
    def reg(n): x,y,w,hh=R[n]; return np.s_[y:y+hh,x:x+w]
    def line(a,pts,col,w,alpha=1.):
        m=np.zeros(a.shape[:2],np.uint8); cv2.polylines(m,[np.round(np.array(pts)*16).astype(np.int32)],False,255,w,cv2.LINE_AA,4); k=(m/255.*alpha)[...,None]; a[:]=a*(1-k)+np.array(col,np.float32)*k
    def fill(a,pts,col,alpha=1.): m=np.zeros(a.shape[:2],np.uint8); cv2.fillPoly(m,[np.round(np.array(pts)*16).astype(np.int32)],255,cv2.LINE_AA,4); k=(m/255.*alpha)[...,None]; a[:]=a*(1-k)+np.array(col,np.float32)*k
    def text(a,t,x,y,size,col,rot,alpha=.9):                                                       # rot in quarter turns
        f=ImageFont.truetype(FT,int(size)); b=f.getbbox(t); m=Image.new('L',(b[2]-b[0]+4,b[3]-b[1]+4),0); ImageDraw.Draw(m).text((2-b[0],2-b[1]),t,255,font=f); m=np.flipud(np.rot90(np.array(m),rot)); hh,w=m.shape; x0,y0=int(x-w/2),int(y-hh/2); s=a[max(0,y0):y0+hh,max(0,x0):x0+w]; k=(m[:s.shape[0],:s.shape[1]]/255.*alpha)[...,None]; s[:]=s*(1-k)+np.array(col,np.float32)*k
    # flight decks
    for kind in ('cvn','cvk'):
        a=im[reg(kind)]; H,W=a.shape[:2]; z0,L=(-168.,333.) if kind=='cvn' else (-152.,302.); sx,sy=W/L,H/83.; P=lambda z,x:((z-z0)*sx,(x+41.5)*sy); base=c3(62,64,67) if kind=='cvn' else c3(74,70,66); own=kind=='cvn'; sd=1 if own else 7
        n1,n2,n3=noise(W,H,30,8,3,sd),noise(W,H,160,40,3,sd+1),noise(W,H,900,240,2,sd+2); a[:]=base; a*=(1+(n1-.5)*.30+(n2-.5)*.20+(n3-.5)*.16)[...,None]
        for _ in range(150): z,x=rng.uniform(z0+5,z0+L-5),rng.uniform(-38,36); w,q=rng.uniform(3,13),rng.uniform(2,7); fill(a,[P(z,x),P(z+w,x),P(z+w,x+q),P(z,x+q)],base*rng.uniform(.72,1.26),.30)  # patches of new non-skid
        for z in np.arange(z0,z0+L,15.25): line(a,[P(z,-41),P(z,41)],base*.55,1,.55)
        for x in np.arange(-38,40,7.6): line(a,[P(z0,x),P(z0+L,x)],base*.6,1,.35)
        for z in np.arange(z0+4,z0+L,2.9):                                                          # tie-down points
            for x in np.arange(-39,40,2.9): p=P(z,x); cv2.circle(a,(int(p[0]),int(p[1])),1,tuple(float(q) for q in base*.55),-1)
        ang=np.radians(9.2 if own else 7.2); ax=np.array([-np.cos(ang),-np.sin(ang)]); nx=np.array([-np.sin(ang),np.cos(ang)]); o=np.array([150. if own else 138.,3.5 if own else 2.]); LA=lambda s,t:P(*(o+ax*s+nx*t)); LEN=205 if own else 196; white,yel,red=c3(205,206,203),c3(206,160,52),c3(168,52,42)
        m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.round(np.array([LA(18,-5),LA(95,-4),LA(150,-3),LA(150,3),LA(95,4),LA(18,5)])*16).astype(np.int32)],255,cv2.LINE_AA,4); rub=cv2.GaussianBlur(m.astype(np.float32)/255,(0,0),14)*(0.5+n2*.9); a*=(1-.42*np.clip(rub,0,1))[...,None]  # rubber from every landing
        for q in range(70): s_,t=rng.uniform(25,80),rng.normal(0,3.2); line(a,[LA(s_,t),LA(s_+rng.uniform(12,50),t+rng.normal(0,.5))],c3(22,22,23),rng.integers(1,4),.30)
        for t in (-12.2,12.2): line(a,[LA(0,t),LA(LEN,t)],white,6)
        for s_ in np.arange(4,LEN-4,9.): line(a,[LA(s_,0),LA(s_+5.4,0)],yel if int(s_/9)%1==0 and False else white,5)
        for s_ in np.arange(0,LEN,5.): line(a,[LA(s_,14.3),LA(s_+2.6,14.3)],red,6); line(a,[LA(s_+2.6,14.3),LA(s_+5,14.3)],white,6)
        line(a,[LA(0,-12.2),LA(0,12.2)],white,10)
        for s_ in (38,50,62,74): line(a,[LA(s_,-17),LA(s_,17)],c3(20,20,21),3); line(a,[LA(s_+.35,-17),LA(s_+.35,17)],c3(120,118,112),1)
        if own:                                                                                    # four catapults with their blast deflectors
            for (za,xa),(zb,xb) in (((-62,9.5),(-163,6.2)),((-62,-8.5),(-163,-6.2)),((36,-25.5),(-54,-33.5)),((36,-35),(-50,-38.6))):
                line(a,[P(za,xa),P(zb,xb)],c3(150,149,143),12,.55); line(a,[P(za,xa),P(zb,xb)],c3(28,28,29),4); d=np.array([zb-za,xb-xa]); d/=np.linalg.norm(d); t=np.array([-d[1],d[0]]); c=np.array([za,xa])-d*15; q=[c+t*7-d*3,c-t*7-d*3,c-t*7+d*3,c+t*7+d*3]; fill(a,[P(*r) for r in q],c3(84,82,79),.9)
                for k in range(-6,7): line(a,[P(*(c+t*k*1.1-d*2.8)),P(*(c+t*k*1.1+d*2.8))],c3(52,50,48),2)
                line(a,[P(*r) for r in q+[q[0]]],yel,4)
                for z in np.linspace(.1,.95,16): r=np.array([za,xa])*(1-z)+np.array([zb,xb])*z; line(a,[P(*(r+t*.9)),P(*(r-t*.9))],c3(150,148,140),1,.6)
        else:                                                                                      # ski jump: take-off runs in yellow with black edges, and chevrons where the deck turns up
            for xa,zb in ((8.5,-150),(-8.5,-150)): line(a,[P(-20,xa*1.3),P(zb,xa*.55)],yel,7); [line(a,[P(z,xa*.95+q),P(z,xa*.95-q)],white,4) for z in (-28,-60) for q in (4,)]
            for x in np.arange(-15,16,3.): line(a,[P(-97,x),P(-95,x+1.5),P(-97,x+3)],yel,4)
        for z,w,x0,x1,lab in (((-48,26,16,36.5,'1'),(14,26,17,37.5,'2'),(104,24,15,37,'3'),(118,22,-40.5,-22,'4')) if own else ((-34,24,15,33,'1'),(44,24,16,35.5,'2'))): q=[(z-w/2,x0),(z+w/2,x0),(z+w/2,x1),(z-w/2,x1),(z-w/2,x0)]; line(a,[P(*r) for r in q],c3(24,24,25),5); [line(a,[P(u0,x_),P(min(u0+1.6,z+w/2),x_)],yel,5) for u0 in np.arange(z-w/2,z+w/2,3.2) for x_ in (x0,)]; [line(a,[P(z_,u0),P(z_,min(u0+1.6,x1))],yel,5) for u0 in np.arange(x0,x1,3.2) for z_ in (z-w/2,z+w/2)]
        text(a,'72' if own else '17',*P(z0+29,0),13.5*sy*1.25,white,3,.82); text(a,'72' if own else '17',*P(z0+L-13,0),8*sy,white,1,.6)
        for z,x in (((-20,12),(70,10),(128,-12)) if own else ((-60,6),(20,7),(84,6))): p=P(z,x); cv2.circle(a,(int(p[0]),int(p[1])),int(4.6*sx),tuple(float(v) for v in white),2,cv2.LINE_AA)
        for z in np.arange(z0+18,z0+L-10,11.): line(a,[P(z,-40.9),P(z+5,-40.9)],c3(190,188,180),2,.4)
        h[reg(kind)]=-cv2.GaussianBlur((np.abs(cv2.Laplacian(a.mean(2),cv2.CV_32F))>30).astype(np.float32),(0,0),1)*.6+(n3-.5)*.8
    for kind,L,B in (('ddg',155.,19.6),('ffg',112.,13.8)):
        a=im[reg(kind)]; H,W=a.shape[:2]; z0=-77. if kind=='ddg' else -56.; P=lambda z,x:((z-z0)*W/L,(x+B/2)*H/B); n1,n2=noise(W,H,40,6,3,11),noise(W,H,500,70,3,12); a[:]=c3(78,82,86); a*=(1+(n1-.5)*.22+(n2-.5)*.18)[...,None]
        for z in np.arange(z0,z0+L,6.): line(a,[P(z,-B),P(z,B)],c3(50,53,56),1,.5)
        q=62.5 if kind=='ddg' else 45.5; k=W/L; p=P(q,0); w=c3(205,206,203); cv2.circle(a,(int(p[0]),int(p[1])),int((6.4 if kind=='ddg' else 5)*k),tuple(float(v) for v in w),3,cv2.LINE_AA); line(a,[P(q-12,0),P(q+11,0)],w,2); line(a,[P(q,-B*.46),P(q,B*.46)],w,2); s_=1.9; [line(a,[P(q+e,-s_),P(q+e,s_)],w,4) for e in (-1.3,1.3)]; line(a,[P(q-1.3,0),P(q+1.3,0)],w,4)
    # hull sides: welded plates that sag a little between the frames, rust below the scuppers, the dark line at the water
    for n,yhi,span in (('hull',22.,25.),('hul2',13.,15.)):
        a=im[reg(n)]; H,W=a.shape[:2]; v=yhi-np.arange(H)/H*span; n1,n2,n3=noise(W,H,40,6,3,21),noise(W,H,420,30,3,22),noise(W,H,700,5,3,23); a[:]=c3(142,149,154); a*=(1+(n1-.5)*.14+(n2-.5)*.08)[...,None]; px=46 if n=='hull' else 52; py=H/10
        for x in np.arange(0,W,px*2): line(a,[(x,0),(x,H)],c3(112,118,123),1,.6)
        for y in np.arange(0,H,py): line(a,[(0,y),(W,y)],c3(112,118,123),1,.6)
        rust=np.clip((n3-.60)/.25,0,1)*np.clip(noise(W,H,8,10,2,24)*1.6-.3,0,1); a[:]=a*(1-.55*rust[...,None])+c3(118,78,52)*.55*rust[...,None]
        for _ in range(170): x,y=rng.integers(0,W),rng.integers(0,int(H*.6)); l=rng.integers(20,int(H*.4)); k=np.linspace(.5,0,l)[:,None,None]; sl=a[y:y+l,x:x+rng.integers(1,4)]; sl[:]=sl*(1-k[:len(sl)])+c3(104,72,52)*k[:len(sl)]
        wl=np.clip((.9+.25*(n2[0]-.5)[None,:]-v[:,None])/.12,0,1)[...,None]; a[:]=a*(1-wl)+c3(28,29,31)*wl; bt=np.clip((-.1-v[:,None])/.1,0,1)[...,None]; a[:]=a*(1-bt)+c3(96,40,34)*bt; sc=np.clip(1-np.abs(v-1.5)/1.3,0,1)[:,None]*(.4+n2)*.35; a*=(1-sc)[...,None]
        gx=np.abs(((np.arange(W)%px)/px)-.5)*2; gy=np.abs(((np.arange(H)%py)/py)-.5)*2; h[reg(n)]=(gx[None,:]**6*1.0+gy[:,None]**6*.8)*(.7+n1*.9)
    a=im[reg('hul2')]; W=a.shape[1]; text(a,'17',W*.145,118,120,c3(210,212,210),0,.0)
    # superstructure plating: one plain sheet, one with doors, pipes, ladders and portholes
    for n in ('plain','plate'):
        a=im[reg(n)]; H,W=a.shape[:2]; n1,n2=noise(W,H,10*W//1024,10,3,31),noise(W,H,90*W//1024,90,3,32); a[:]=c3(150,156,160); a*=(1+(n1-.5)*.13+(n2-.5)*.07)[...,None]; hh=np.zeros((H,W),np.float32)
        for x in np.arange(0,W,64): line(a,[(x,0),(x,H)],c3(122,128,132),1,.7); hh[:,max(0,x-1):x+1]-=.8
        for y in np.arange(0,H,72): line(a,[(0,y),(W,y)],c3(122,128,132),1,.7); hh[max(0,y-1):y+1]-=.8
        st=np.clip((noise(W,H,260*W//1024,5,3,33)-.60)/.25,0,1)*.28; a[:]=a*(1-st[...,None])+c3(112,92,76)*st[...,None]
        if n=='plate':
            for _ in range(95):
                x,y=rng.integers(10,W-70),rng.integers(0,14)*72+18; t=rng.integers(6)
                if t<=1: cv2.rectangle(a,(x,y),(x+20,y+46),(112.,118.,122.),-1); cv2.rectangle(a,(x,y),(x+20,y+46),(88.,93.,97.),1); cv2.circle(a,(x+16,y+24),2,(60.,60.,60.),-1); hh[y:y+46,x:x+20]-=1.2
                elif t==2: [cv2.circle(a,(x+k*26,y+14),5,(34.,40.,46.),-1,cv2.LINE_AA) for k in range(rng.integers(2,5))]
                elif t==3: cv2.rectangle(a,(x,y),(x+44,y+26),(104.,109.,113.),-1); [cv2.line(a,(x+3,y+q),(x+41,y+q),(66.,70.,74.),1) for q in range(4,26,4)]; hh[y:y+26,x:x+44]+=1.
                elif t==4: l=rng.integers(80,260); cv2.line(a,(x,y),(x,min(H-1,y+l)),(120.,126.,130.),3); cv2.line(a,(x+3,y),(x+3,min(H-1,y+l)),(92.,97.,101.),2); hh[y:y+l,x-1:x+3]+=1.6
                else: l=rng.integers(60,200); [cv2.line(a,(x,y+q),(x+12,y+q),(96.,101.,105.),1) for q in range(0,l,7) if y+q<H]; cv2.line(a,(x,y),(x,min(H-1,y+l)),(96.,101.,105.),1); cv2.line(a,(x+12,y),(x+12,min(H-1,y+l)),(96.,101.,105.),1)
        h[reg(n)]=hh
    a=im[reg('win')]; H,W=a.shape[:2]; a[:]=c3(138,144,148)
    for x in range(0,W,36): cv2.rectangle(a,(x+3,20),(x+32,108),(26.,34.,42.),-1); cv2.rectangle(a,(x+3,20),(x+32,108),(96.,101.,105.),2); g=np.linspace(1.5,.8,86)[:,None,None]; a[21:107,x+5:x+31]*=g
    a=im[reg('rad')]; a[:]=c3(132,138,141); cv2.fillConvexPoly(a,np.array([(64,20),(192,20),(236,64),(236,192),(192,236),(64,236),(20,192),(20,64)]),(116.,121.,123.)); cv2.polylines(a,[np.array([(64,20),(192,20),(236,64),(236,192),(192,236),(64,236),(20,192),(20,64)])],True,(84.,89.,92.),4,cv2.LINE_AA); [cv2.line(a,(40,q),(216,q),(108.,113.,115.),1) for q in range(44,216,14)]; [cv2.line(a,(q,40),(q,216),(108.,113.,115.),1) for q in range(44,216,14)]
    a=im[reg('vls')]; a[:]=c3(96,100,103); [cv2.rectangle(a,(x+5,y+5),(x+58,y+58),(128.,133.,136.),-1) for x in range(0,512,64) for y in range(0,256,64)]; [cv2.rectangle(a,(x+5,y+5),(x+58,y+58),(62.,66.,69.),2) for x in range(0,512,64) for y in range(0,256,64)]; [cv2.circle(a,(x+32,y+32),4,(70.,74.,77.),-1) for x in range(0,512,64) for y in range(0,256,64)]
    a=im[reg('door')]; a[:]=c3(138,143,147); [cv2.line(a,(0,y),(256,y),(96.,100.,104.),2) for y in range(0,256,16)]; cv2.rectangle(a,(2,2),(253,253),(80.,84.,88.),5)
    a=im[reg('vent')]; a[:]=c3(70,74,77); [cv2.rectangle(a,(6,y),(250,y+8),(118.,123.,127.),-1) for y in range(6,250,18)]; cv2.rectangle(a,(1,1),(254,254),(126.,131.,135.),6)
    a=im[reg('open')]; H,W=a.shape[:2]; a[:]=c3(20,22,24); g=np.linspace(0,1,H)[:,None,None]; a+=g*c3(30,27,22); [cv2.rectangle(a,(x,0),(x+8,H),(40.,42.,44.),-1) for x in range(0,W,64)]; [cv2.rectangle(a,(x,14),(x+22,22),(222.,205.,160.),-1) for x in range(20,W,64)]; cv2.ellipse(a,(170,200),(90,22),0,0,360,(54.,58.,62.),-1); cv2.fillConvexPoly(a,np.array([(120,200),(150,120),(175,120),(170,200)]),(58.,62.,66.)); cv2.ellipse(a,(390,206),(80,20),0,0,360,(50.,54.,58.),-1); cv2.rectangle(a,(0,0),(W-1,H-1),(112.,117.,121.),7)
    a=im[reg('deck')]; H,W=a.shape[:2]; a[:]=c3(92,96,99); a*=(1+(noise(W,H,50,12,3,41)-.5)*.22+(noise(W,H,400,100,2,42)-.5)*.2)[...,None]
    a=im[reg('sw')]
    for i,cl in enumerate((c3(44,47,50),c3(22,22,23),c3(196,200,202),c3(196,152,40),c3(196,92,40),c3(150,38,32),c3(24,34,42),c3(122,128,132))): a[:,i*128:(i+1)*128]=cl
    nr=h; gx=cv2.Sobel(cv2.GaussianBlur(nr,(0,0),.8),cv2.CV_32F,1,0,ksize=3); gy=cv2.Sobel(cv2.GaussianBlur(nr,(0,0),.8),cv2.CV_32F,0,1,ksize=3); n=np.dstack([np.clip(128-gx*30,20,236),np.clip(128+gy*30,20,236),np.full((A,A),250.)])
    return np.clip(im,0,255).astype(np.uint8),n.astype(np.uint8)
# ---------------------------------------------------------------------------------------------------------------- file
def glb(M,path):
    B=b''; V=[]; Ac=[]; nodes=[]; meshes=[]
    def put(a,ct,ty,norm=False,tgt=34962,mm=False):
        nonlocal B; b=a.tobytes(); b+=b'\0'*(-len(b)%4); V.append(dict(buffer=0,byteOffset=len(B),byteLength=len(b),target=tgt,**({'byteStride':a.shape[1]*a.itemsize} if ty!='SCALAR' else {}))); B+=b; q=dict(bufferView=len(V)-1,componentType=ct,count=len(a),type=ty); 
        if norm: q['normalized']=True
        if mm: q['min']=a.min(0).tolist(); q['max']=a.max(0).tolist()
        Ac.append(q); return len(Ac)-1
    for name,(parts,info) in M.items():
        for k,(P,N,U,C) in parts.items():
            key=np.c_[np.round(P.reshape(-1,3)*256),np.round(N.reshape(-1,3)*100),np.round(U.reshape(-1,2)*A*2),np.round(C.reshape(-1)*255)].astype(np.int32); _,i,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); p=P.reshape(-1,3)[i].astype(np.float32); n=np.c_[np.round(N.reshape(-1,3)[i]*127),np.zeros(len(i))].astype(np.int8); u=np.round(U.reshape(-1,2)[i]*65535).astype(np.uint16); c=np.repeat(np.round(C.reshape(-1)[i]*255).astype(np.uint8)[:,None],4,1); c[:,3]=255
            at=dict(POSITION=put(p,5126,'VEC3',mm=True),NORMAL=put(n,5120,'VEC3',True),TEXCOORD_0=put(u,5123,'VEC2',True),COLOR_0=put(c,5121,'VEC4',True)); ix=put(inv.astype(np.uint32)[:,None] if len(i)>65535 else inv.astype(np.uint16)[:,None],5125 if len(i)>65535 else 5123,'SCALAR',tgt=34963); meshes.append(dict(primitives=[dict(attributes=at,indices=ix)])); nodes.append(dict(name=f'{name}_{k}',mesh=len(meshes)-1,extras=info if k=='main' else {})); print(name,k,len(P),'triangles',len(i),'corners')
    for a in Ac:
        if a['type']=='VEC3' and a['componentType']==5120: pass
    j=dict(asset=dict(version='2.0',generator='WARSTRIKE tools/ships.py'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],scene=0,scenes=[dict(nodes=list(range(len(nodes))))],nodes=nodes,meshes=meshes,accessors=Ac,bufferViews=V,buffers=[dict(byteLength=len(B))]); js=json.dumps(j).encode(); js+=b' '*(-len(js)%4); open(path,'wb').write(b'glTF'+struct.pack('<II',2,28+len(js)+len(B))+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(B))+b'BIN\0'+B)
if __name__=='__main__':
    out=sys.argv[1]; what=sys.argv[2] if len(sys.argv)>2 else 'all'
    if what in('all','paint'): a,n=paint(); cv2.imwrite(f'{out}/ships.c.png',a[...,::-1]); cv2.imwrite(f'{out}/ships.n.png',n[...,::-1])
    if what in('all','mesh'):
        M={}
        for k,f in (('cvn',carrier),('cvk',carrier),('ddg',warship),('ffg',warship)):
            s,info=f(k); T,N,U,F=finish(s); C=shade(T,N); info['lights']=[[round(float(q),2) for q in l] for l in s.lights]; info={q:(v if isinstance(v,list) else round(float(v),2)) for q,v in info.items()}; M[k]=({'main':(T[F==0],N[F==0],U[F==0],C[F==0]),'fine':(T[F==1],N[F==1],U[F==1],C[F==1])},info)
        glb(M,f'{out}/ships.glb')
