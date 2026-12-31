# Tree pictures. Each tree is grown from thousands of leaf clumps and drawn from three heights, so it looks right from the ground, from a shallow dive and from above.
# Red and green: surface direction. Blue: brightness and self-shadow. Alpha: coverage.
import numpy as np, cv2
C=256; COL=8; ROW=3; A=np.zeros((ROW*C,COL*C,4),np.float32); EL=[8,38,72]
def grow(k):
    r=np.random.default_rng(300+k); P=[]; N=[]; S=[]; B=[]
    if k<4:                                                   # broadleaf: a few big limbs, each a cloud of leaves
        n=r.integers(9,14); c=[]; wide=[.40,.34,.44,.30][k]; top=[.86,.92,.80,.95][k]
        for i in range(n): a=r.uniform(0,6.28); t=r.uniform(0,1); q=wide*np.sqrt(r.uniform(.05,1))*(1-abs(t-.42)*.9); c.append((np.cos(a)*q,.30+t*(top-.36),np.sin(a)*q,r.uniform(.13,.21)))
        for (x,y,z,R) in c:
            m=900; v=r.standard_normal((m,3)); v/=np.linalg.norm(v,axis=1)[:,None]; rr=R*(r.uniform(.55,1.06,m)**.5)[:,None]*(1+.18*np.sin(v[:,:1]*9+k)*np.cos(v[:,1:2]*8)); p=np.array([x,y,z])+v*rr*np.array([1,.86,1]); P.append(p); ctr=np.array([0,.55,0]); o=p-ctr; o/=np.linalg.norm(o,axis=1)[:,None]; q=v*.62+o*.5+r.standard_normal((m,3))*.22; N.append(q/np.linalg.norm(q,axis=1)[:,None]); S.append(r.uniform(.010,.021,m)); B.append(np.clip(.55+.35*v[:,1]+.25*(p[:,1]-.5)+r.normal(0,.10,m),.12,1.1))
        P.append(np.stack([r.normal(0,.012,300),r.uniform(0,.45,300),r.normal(0,.012,300)],1)); N.append(np.tile([0,.2,1.],(300,1))); S.append(np.full(300,.013)); B.append(np.full(300,.22))
    else:                                                     # conifers: whorls of drooping branches
        H=[.98,.96,.90,.98][k-4]; W=[.17,.21,.25,.13][k-4]; lay=[30,24,18,34][k-4]
        for i in range(lay):
            t=(i+r.uniform(-.3,.3))/lay; y=.08+t*(H-.08); R=W*(1-t)**.85+.012
            for b in range(int(9-4*t)):
                a=r.uniform(0,6.28); m=int(70*(1-t)+16); q=r.uniform(.05,1,m); sp=r.normal(0,.13,m)*q; p=np.stack([np.cos(a+sp)*R*q,y-q*R*.42+r.normal(0,.006,m)+np.abs(sp)*-.03,np.sin(a+sp)*R*q],1); P.append(p); v=np.stack([np.cos(a+sp*2.2),np.full(m,.75),np.sin(a+sp*2.2)],1)+r.standard_normal((m,3))*.28; N.append(v/np.linalg.norm(v,axis=1)[:,None]); S.append(r.uniform(.0065,.013,m)); B.append(np.clip(.28+.62*q+r.normal(0,.10,m)+.12*t,.1,1.1))
        P.append(np.stack([r.normal(0,.006,200),r.uniform(0,.9,200),r.normal(0,.006,200)],1)); N.append(np.tile([0,.2,1.],(200,1))); S.append(np.full(200,.008)); B.append(np.full(200,.18))
    return [np.concatenate(q) for q in (P,N,S,B)]
SS=3
for k in range(COL):
    P,N,S,B=grow(k); P=P-np.array([0,.5,0])
    for row,e in enumerate(EL):
        e=np.radians(e); f=np.array([0,-np.sin(e),-np.cos(e)]); u=np.array([0,np.cos(e),-np.sin(e)]); X=P[:,0]; Y=P@u; D=P@f; nx,ny,nz=N[:,0],N@u,-(N@f); R=C*SS; ord_=np.argsort(-D); img=np.zeros((R,R,4),np.float32)
        occ=np.clip((D-D.min())/(np.ptp(D)+1e-6),0,1)
        for i in ord_:
            cx,cy=int((X[i]+.5)*R*16),int((.5-Y[i])*R*16); rad=max(1,int(S[i]*R*16)); an=(i*37)%180; cv2.ellipse(img,(cx,cy),(rad,int(rad*.55)),an,0,360,(float(nx[i]*.5+.5),float(ny[i]*.5+.5),float(B[i]*(1-.45*occ[i])),1.),-1,cv2.LINE_8,4)
        al=img[...,3:]; s=cv2.resize(img*al,(C,C),interpolation=cv2.INTER_AREA); a=s[...,3:]; m=s[...,:3]/np.maximum(a,1e-3)
        # bleed colour outwards so small mips do not turn dark
        fil=s[...,:3].copy(); wa=a[...,0].copy(); tot=fil.copy(); tw=wa.copy()
        for q in (2,5,12,30): tot+=cv2.GaussianBlur(fil,(0,0),q)*.05; tw+=cv2.GaussianBlur(wa,(0,0),q)*.05
        A[row*C:(row+1)*C,k*C:(k+1)*C]=np.dstack([np.where(a>.4,m,tot/np.maximum(tw,1e-4)[...,None]),a[...,0]])
A=np.clip(A,0,1); np.save('trees.npy',(A*255).astype(np.uint8)); bg=np.array([.35,.45,.25]); L=np.array([.6,.6,.5]); n=np.dstack([A[...,0]*2-1,A[...,1]*2-1]); nz=np.sqrt(np.clip(1-(n**2).sum(-1),0,1)); l=np.clip(n[...,0]*L[0]+n[...,1]*L[1]+nz*L[2],0,1); col=np.zeros(A.shape[:2]+(3,)); col[...,:]=np.array([.20,.30,.10]); col[:,4*C:]=np.array([.10,.19,.10]); im=col*(A[...,2:3])*(l[...,None]*2.6+.6); im=im*A[...,3:]+bg*(1-A[...,3:]); cv2.imwrite('v_tree.png',(np.clip(im[...,::-1],0,1)**(1/2.2)*255).astype(np.uint8))
