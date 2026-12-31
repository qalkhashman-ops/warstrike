# Texture compression for the graphics chip: ETC2 (the ETC1 subset) for phones and tablets, BC1 for desktops. Four bits a texel, with all mip levels.
import numpy as np, numba as nb, cv2, struct, gzip
TB=np.array([[2,8],[5,17],[9,29],[13,42],[18,60],[24,80],[33,106],[47,183]],np.int32)
@nb.njit(fastmath=True)
def _sub(px,idx,n,b,TB):  # best table and selectors for eight texels round one base colour
    be=1<<60; bt=0; bs=0
    for t in range(8):
        a,c=TB[t,0],TB[t,1]; e=0; s=0
        for k in range(n):
            q=idx[k]; m=1<<60; w=0
            for z in range(4):
                d=a if z==0 else c if z==1 else -a if z==2 else -c; r=min(255,max(0,b[0]+d))-px[q,0]; g=min(255,max(0,b[1]+d))-px[q,1]; l=min(255,max(0,b[2]+d))-px[q,2]; v=3*r*r+6*g*g+l*l
                if v<m: m=v; w=z
            e+=m; s|=((w>>1)&1)<<(q+16)|(w&1)<<q
            if e>=be: break
        if e<be: be=e; bt=t; bs=s
    return be,bt,bs
@nb.njit(parallel=True,fastmath=True)
def etc1(im,TB):
    H,W=im.shape[0]//4,im.shape[1]//4; out=np.zeros((H,W,8),np.uint8)
    for y in nb.prange(H):
        px=np.zeros((16,3),np.int32); ids=np.zeros((2,8),np.int32); av=np.zeros((2,3)); b1=np.zeros(3,np.int32); b2=np.zeros(3,np.int32); th=np.zeros(3)
        for x in range(W):
            for i in range(4):
                for j in range(4):
                    for c in range(3): px[i*4+j,c]=im[y*4+j,x*4+i,c]          # column by column, as the format wants it
            best=1<<60; word=np.zeros(8,np.uint8)
            for c in range(3): th[c]=.5+(((x*(3+c)+y*5+((x^y)&3)*2+c*3)&7)/7.-.5)*.62   # dither between blocks, or flat colours drift
            for flip in range(2):
                n0=n1=0
                for q in range(16):
                    s=(q//4>=2) if flip==0 else (q%4>=2)
                    if s: ids[1,n1]=q; n1+=1
                    else: ids[0,n0]=q; n0+=1
                for s in range(2):
                    for c in range(3):
                        t=0.
                        for k in range(8): t+=px[ids[s,k],c]
                        av[s,c]=t/8
                for mode in range(2):
                    if mode==1:
                        c5=np.zeros((2,3),np.int32); ok=True
                        for c in range(3):
                            c5[0,c]=min(31,int(av[0,c]*31/255+th[c])); c5[1,c]=min(31,int(av[1,c]*31/255+th[c])); d=c5[1,c]-c5[0,c]
                            if d<-4 or d>3: ok=False
                        if not ok: continue
                        for c in range(3): b1[c]=c5[0,c]<<3|c5[0,c]>>2; b2[c]=c5[1,c]<<3|c5[1,c]>>2
                    else:
                        c5=np.zeros((2,3),np.int32)
                        for c in range(3): c5[0,c]=int(av[0,c]*15/255+.5); c5[1,c]=int(av[1,c]*15/255+.5); b1[c]=c5[0,c]*17; b2[c]=c5[1,c]*17
                    e1,t1,s1=_sub(px,ids[0],8,b1,TB)
                    if e1>=best: continue
                    e2,t2,s2=_sub(px,ids[1],8,b2,TB)
                    if e1+e2<best:
                        best=e1+e2; s_=s1|s2
                        for c in range(3): word[c]=(c5[0,c]<<3|((c5[1,c]-c5[0,c])&7)) if mode==1 else (c5[0,c]<<4|c5[1,c])
                        word[3]=t1<<5|t2<<2|mode<<1|flip; word[4]=(s_>>24)&255; word[5]=(s_>>16)&255; word[6]=(s_>>8)&255; word[7]=s_&255
            out[y,x]=word
    return out
def unetc(b,H,W):  # plain decoder, only to check the encoder
    b=b.reshape(H//4,W//4,8).astype(np.int64); o=np.zeros((H,W,3),np.int64); md=(b[...,3]>>1)&1; fl=b[...,3]&1; sel=b[...,4]<<24|b[...,5]<<16|b[...,6]<<8|b[...,7]; cw=np.stack([b[...,3]>>5,(b[...,3]>>2)&7],-1); C=np.zeros(b.shape[:2]+(2,3),np.int64)
    for c in range(3):
        v=b[...,c]; a=v>>3; d=v&7; d=np.where(d>3,d-8,d); e=a+d; C[...,0,c]=np.where(md==1,a<<3|a>>2,(v>>4)*17); C[...,1,c]=np.where(md==1,e<<3|e>>2,(v&15)*17)
    for i in range(4):
        for j in range(4):
            q=i*4+j; s=np.where(fl==0,i>=2,j>=2).astype(int); hi=(sel>>(q+16))&1; lo=(sel>>q)&1; t=np.take_along_axis(cw,s[...,None],-1)[...,0]; m=TB[t,lo]*np.where(hi==1,-1,1)
            for c in range(3): o[j::4,i::4,c]=np.clip(np.take_along_axis(C[...,c],s[...,None],-1)[...,0]+m,0,255)
    return o.astype(np.uint8)
@nb.njit(parallel=True,fastmath=True)
def bc1(im):
    H,W=im.shape[0]//4,im.shape[1]//4; out=np.zeros((H,W,8),np.uint8)
    for y in nb.prange(H):
        for x in range(W):
            lo=np.full(3,255); hi=np.zeros(3,np.int64)
            for j in range(4):
                for i in range(4):
                    for c in range(3): v=int(im[y*4+j,x*4+i,c]); lo[c]=min(lo[c],v); hi[c]=max(hi[c],v)
            q=lambda a:(a[0]*31//255)<<11|(a[1]*63//255)<<5|(a[2]*31//255); a,b=q(hi),q(lo)
            if a<b: a,b=b,a
            u=np.array([(a>>11)*255//31,((a>>5)&63)*255//63,(a&31)*255//31]); w=np.array([(b>>11)*255//31,((b>>5)&63)*255//63,(b&31)*255//31]); s=0
            for j in range(4):
                for i in range(4):
                    m=1<<60; z=0
                    for k in range(4):
                        e=0
                        for c in range(3): p=u[c] if k==0 else w[c] if k==1 else (2*u[c]+w[c])//3 if k==2 else (u[c]+2*w[c])//3; e+=(p-int(im[y*4+j,x*4+i,c]))**2
                        if e<m: m=e; z=k
                    s|=(z if a!=b else 0)<<(2*(j*4+i))
            o=out[y,x]; o[0]=a&255; o[1]=a>>8; o[2]=b&255; o[3]=b>>8; o[4]=s&255; o[5]=(s>>8)&255; o[6]=(s>>16)&255; o[7]=(s>>24)&255
    return out
def pack(im,path,kind='etc'):
    lin=im; parts=[]; W=im.shape[1]; H=im.shape[0]; n=0
    while True:
        a=lin
        if min(a.shape[:2])<4: a=cv2.resize(a,(max(4,a.shape[1]),max(4,a.shape[0])),interpolation=cv2.INTER_NEAREST)
        parts.append((etc1(a,TB) if kind=='etc' else bc1(a)).tobytes()); n+=1
        if max(lin.shape[:2])==1: break
        lin=cv2.resize(lin,(max(1,lin.shape[1]//2),max(1,lin.shape[0]//2)),interpolation=cv2.INTER_AREA)
    halves=[h for p in parts for a in [np.frombuffer(p,np.uint8).reshape(-1,8)] for h in (a[:,:4].tobytes(),a[:,4:].tobytes())]   # colours first, then patterns: packs a tenth smaller
    open(path,'wb').write(gzip.compress(struct.pack('<4sIII',b'WTX2',W,H,n)+b''.join(halves),9,mtime=0)); return parts[0]
if __name__=='__main__':
    import time
    im=np.load('sat8.npy')[3000:4024,1500:2524]; t=time.time(); b=etc1(im,TB); print('encode s per 1024^2',round(time.time()-t,2)); t=time.time(); etc1(im,TB); print(round(time.time()-t,2)); d=unetc(b,1024,1024); print('error rms',np.sqrt(((d.astype(float)-im)**2).mean()).round(2)); cv2.imwrite('/tmp/etc.png',np.hstack([cv2.resize(im[200:500,200:500],(900,900),interpolation=cv2.INTER_NEAREST),cv2.resize(d[200:500,200:500],(900,900),interpolation=cv2.INTER_NEAREST)])[...,::-1])
