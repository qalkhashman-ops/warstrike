import json,struct,numpy as np,cv2,sys
def load(p='/mnt/user-data/uploads/737115a2-f_15_c_pixy.glb'):
    b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bin_=b[28+n:]
    CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC=dict(SCALAR=1,VEC2=2,VEC3=3,VEC4=4,MAT4=16)
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; t=CT[a['componentType']]; c=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',0) or np.dtype(t).itemsize*c
        if st==np.dtype(t).itemsize*c: r=np.frombuffer(bin_,t,a['count']*c,o).reshape(-1,c)
        else: r=np.stack([np.frombuffer(bin_,t,c,o+k*st) for k in range(a['count'])])
        r=r.astype(np.float64) if a['componentType']==5126 else r
        return r/{5121:255,5123:65535,5120:127,5122:32767}[a['componentType']] if a.get('normalized') else r
    N=j['nodes']; W=[None]*len(N)
    def mat(n):
        if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
        M=np.eye(4); t=n.get('translation',[0]*3); q=n.get('rotation',[0,0,0,1]); s=n.get('scale',[1]*3); x,y,z,w=q
        R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]); M[:3,:3]=R*np.array(s); M[:3,3]=t; return M
    def rec(i,P): W[i]=P@mat(N[i]); [rec(c,W[i]) for c in N[i].get('children',[])]
    for r in j['scenes'][j.get('scene',0)]['nodes']: rec(r,np.eye(4))
    out=[]
    for i,nd in enumerate(N):
        if 'mesh' not in nd: continue
        for pr in j['meshes'][nd['mesh']]['primitives']:
            A=pr['attributes']; P=acc(A['POSITION']); Nn=acc(A['NORMAL']); U=acc(A['TEXCOORD_0']); I=acc(pr['indices']).reshape(-1,3).astype(int); jn=None
            if 'skin' in nd:
                sk=j['skins'][nd['skin']]; ib=acc(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1); JM=np.stack([W[k]@ib[q] for q,k in enumerate(sk['joints'])]); J=acc(A['JOINTS_0']).astype(int); w=acc(A['WEIGHTS_0']); M=np.einsum('vk,vkab->vab',w,JM[J]); P=np.einsum('vab,vb->va',M,np.c_[P,np.ones(len(P))])[:,:3]; Nn=np.einsum('vab,vb->va',M[:,:3,:3],Nn); jn=[N[sk['joints'][k]].get('name') for k in J[np.arange(len(J)),w.argmax(1)]]
            else: P=(W[i]@np.c_[P,np.ones(len(P))].T).T[:,:3]; Nn=Nn@W[i][:3,:3].T
            Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)+1e-9; out.append(dict(name=nd.get('name'),mat=j['materials'][pr['material']]['name'],P=P,N=Nn,U=U,I=I,j=jn))
    return j,out
if __name__=='__main__':
    j,o=load(); from collections import Counter
    for m in o: print(m['name'],m['mat'],len(m['P']),len(m['I']),m['P'].min(0).round(1),m['P'].max(0).round(1),'uv',m['U'].min(0).round(3),m['U'].max(0).round(3)); print(Counter(m['j'] or []).most_common(40))
    print(json.dumps(j['materials'])[:900]); 
    im=[cv2.imread(f'f15tex{k}.img',cv2.IMREAD_UNCHANGED) for k in range(3)]; print([a.shape for a in im]); cv2.imwrite('f15t.png',np.hstack([cv2.resize(a[...,:3],(1000,1000)) for a in im]))
    # duplicates in uv: raster coverage count
    m=o[0]; C=np.zeros((1024,1024),np.uint8)
    for t in m['I']:
        p=(m['U'][t]*1024*16).round().astype(np.int32); q=np.zeros_like(C); 
        x0,y0=np.maximum(p.min(0)//16-1,0); x1,y1=p.max(0)//16+2; s=q[y0:y1,x0:x1]; cv2.fillConvexPoly(q,p,1,8,4) if False else None
        cv2.fillConvexPoly(q,p,1,8,4); C+=q
    print('overlap frac',(C>1).sum()/(C>0).sum(),(C>0).mean()); cv2.imwrite('f15cov.png',C*60)
