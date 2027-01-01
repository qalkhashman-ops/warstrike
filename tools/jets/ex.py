import sys; W=sys.argv[1]; sys.argv=['x','none','none']; exec(open('/home/claude/bake/b2.py').read().split("if __name__")[0]); exec(open('/home/claude/bake/cut.py').read().split("if __name__")[0]); import cv2
M=pickle.load(open(f'out/{W}.raw.pkl','rb')); M={k:m for k,m in M.items() if len(m['I'])}
def take(m,keep):
    I=m['I'][keep]; u=np.unique(I); mp=np.full(len(m['P']),-1); mp[u]=np.arange(len(u)); return dict(P=m['P'][u].copy(),N=m['N'][u].copy(),U=m['U'][u].copy(),I=mp[I])
def missile(L,r,x,y,z0,body,nose,fins,uv):   # body: [(z,r)], fins: [(z root front, z root back, z tip front, z tip back, span)]
    P,N,U,I=[],[],[],[]; S=12
    for z,q in body:
        for k in range(S+1): a=k/S*2*np.pi; P.append([x+np.cos(a)*q*r,y+np.sin(a)*q*r,z0+z*L]); N.append([np.cos(a),np.sin(a),-.5 if z<.1 else 0]); U.append(uv[1] if z<=nose else uv[0])
    for j in range(len(body)-1):
        for k in range(S): a=j*(S+1)+k; I+=[[a,a+S+1,a+1],[a+1,a+S+1,a+S+2]]
    for zf,zb,tf,tb,sp in fins:
        for q in range(4):
            a=q*np.pi/2+np.pi/4; d=np.array([np.cos(a),np.sin(a)]); n=np.array([-d[1],d[0]]); o=len(P); 
            for s in (1,-1):
                for (zz,rr) in ((zf,r*.8),(zb,r*.8),(tf,r+sp),(tb,r+sp)): P.append([x+d[0]*rr+n[0]*s*.006,y+d[1]*rr+n[1]*s*.006,z0+zz*L]); N.append([n[0]*s,n[1]*s,0]); U.append(uv[0])
            I+=[[o,o+2,o+1],[o+1,o+2,o+3],[o+4,o+5,o+6],[o+5,o+7,o+6]]
    m=dict(P=np.float32(P),N=np.float32(N),U=np.float32(U),I=np.int64(I)); f=np.cross(m['P'][m['I'][:,1]]-m['P'][m['I'][:,0]],m['P'][m['I'][:,2]]-m['P'][m['I'][:,0]]); bad=(f*m['N'][m['I']].mean(1)).sum(1)<0; m['I'][bad]=m['I'][bad][:,::-1]; m['N']/=np.linalg.norm(m['N'],axis=1,keepdims=True); return m
def atlas(boxes,N=4096):
    al=np.full((N,N,3),118,np.uint8); nr=np.full((N,N,3),(255,128,128),np.uint8); orm=np.full((N,N,3),(10,140,255),np.uint8); u=N//16
    for (x,y,w,h),c,mr,n,col in boxes:
        s=np.s_[y*u:(y+h)*u,x*u:(x+w)*u]; f=lambda i:cv2.resize(cv2.imread(f'tx/{W}{i}.png',cv2.IMREAD_COLOR),(w*u,h*u),interpolation=cv2.INTER_LANCZOS4)
        if c is None: al[s]=col; continue
        al[s]=f(c); nr[s]=f(n); orm[s]=f(mr)
    return al,nr,orm
if W=='f15ex':
    st=M['body|store']; c=st['U'][st['I']].mean(1); k=(c[:,0]>.75)&(c[:,1]>.5)&(c[:,1]<.75)&(st['P'][st['I']].mean(1)[:,0]>0); A=take(st,k); lo,hi=A['P'].min(0),A['P'].max(0); print('AMRAAM',len(A['I']),lo.round(2),hi.round(2)); ce=(lo+hi)/2
    sk=M['body|skin']
    for x in (1.2,1.35,1.5,1.65,1.8,1.95,2.05): print(x,[round(float(under(sk,x,z,-1.35)),2) for z in np.arange(-2,7,1.)])
    spots=[(1.88,0),(1.88,1),(1.50,0),(1.50,1)]
    for x,t in spots:
        z=.05 if t==0 else 3.95; y=np.nanmin([float(under(sk,x,z+d,-1.35)) for d in (-1.0,0,1.2)])-.105
        for s in (1,-1): B=dict(P=(A['P']-ce)*np.float32([s,1,1])+np.float32([x*s,y,z]),N=A['N']*np.float32([s,1,1]),U=A['U'],I=A['I'] if s>0 else A['I'][:,::-1]); st=join(st,B)
        print('  hung at',x,round(y,2),z)
    M['body|store']=st
    al,nr,orm=atlas([((0,0,12,12),24,25,26,0),((12,0,4,4),27,28,29,0),((12,4,4,4),21,22,23,0),((12,8,4,4),3,4,5,0),((0,12,4,2),0,1,2,0),((4,12,4,2),15,16,17,0),((0,14,4,2),6,7,8,0),((4,14,4,2),12,13,14,0),((8,12,2,2),18,19,20,0),((10,12,2,2),30,31,32,0),((8,14,1,1),9,10,11,0),((9,14,1,1),None,0,0,(34,30,12)),((10,14,1,1),None,0,0,(96,142,152)),((9,15,1,1),None,0,0,(40,40,40)),((10,15,1,1),None,0,0,(20,20,20)),((11,14,1,2),None,0,0,(60,50,50))])
    B={'skin':30000,'dark':5500,'glass':700,'metal':8500,'store':7500}
else:
    al,nr,orm=[cv2.imread(f'tx/f18{i}.png',cv2.IMREAD_COLOR) for i in (0,2,1)]; print('mr means',orm.reshape(-1,3).mean(0)); G=cv2.blur(al.astype(np.float32),(41,41)); print([al[int(v*4096),int(u*4096)] for u,v in ((.05,.5),(.924,.15),(.06,.85))])
    uv=[[.05,.5],[.924,.15]]; B120=[(0,0),(.02,.35),(.06,.72),(.11,1),(.97,1),(1,.8)]; B9=[(0,0),(.012,.55),(.03,.9),(.06,1),(1,1)]; st=None
    for s in (1,-1):
        for x,y,z in ((3.90,-.70,-1.15),(3.09,-.70,-1.15),(4.365,-.66,-.55)): st=join(st,missile(3.66,.089,s*x,y,z,B120,.0,[(.55,.66,.63,.66,.13),(.90,.99,.94,.99,.14)],uv))
        st=join(st,missile(3.02,.064,s*6.63,.075,1.0,B9,.03,[(.13,.17,.155,.17,.08),(.90,1.0,.945,1.0,.14)],uv))
    M['body|store']=st; B={'skin':32000,'dark':6500,'glass':1100,'metal':5000,'store':4000}
    if orm[...,2].mean()<30: orm[...,2]=255
for nm,im in (('albedo',al),('normal',nr),('orm',orm)): cv2.imwrite(f'out/{W}.{nm}.png',im,[cv2.IMWRITE_PNG_COMPRESSION,3])
for k,m in M.items(): print(k,len(m['I']),m['P'].min(0).round(2),m['P'].max(0).round(2))
pickle.dump(M,open(f'out/{W}.cut.pkl','wb')); put(W,M,{'budget':B})
