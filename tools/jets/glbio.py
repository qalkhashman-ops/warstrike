import json,struct,numpy as np,io
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def load(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); m=struct.unpack('<I',b[20+n:24+n])[0]; return j,bytearray(b[28+n:28+n+m])
def acc(j,B,i):
    a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; t=CT[a['componentType']]; c=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); s=v.get('byteStride',0) or c*t().itemsize
    r=np.stack([np.frombuffer(B,t,c,o+k*s) for k in range(a['count'])]).astype(np.float64) if s!=c*t().itemsize else np.frombuffer(B,t,c*a['count'],o).reshape(-1,c).astype(np.float64)
    if a.get('normalized'): r=np.maximum(r/np.iinfo(t).max,-1)
    return r
def mat(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
    T=np.eye(4); T[:3,3]=n.get('translation',[0,0,0]); x,y,z,w=n.get('rotation',[0,0,0,1]); R=np.eye(4); R[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]; S=np.diag(n.get('scale',[1,1,1])+[1]); return T@R@S
def prims(j,B):
    out=[]
    def go(i,M):
        n=j['nodes'][i]; M=M@mat(n)
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                P=acc(j,B,p['attributes']['POSITION']); N=acc(j,B,p['attributes']['NORMAL']); U=acc(j,B,p['attributes']['TEXCOORD_0']); I=acc(j,B,p['indices']).astype(int).reshape(-1,3); P=(M@np.c_[P,np.ones(len(P))].T).T[:,:3]; N=N@np.linalg.inv(M[:3,:3]); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-9; out.append((n.get('name'),j['materials'][p['material']]['name'],P,N,U,I))
        for c in n.get('children',[]): go(c,M)
    for r in j['scenes'][0]['nodes']: go(r,np.eye(4))
    return out
def image(j,B,i): v=j['bufferViews'][j['images'][i]['bufferView']]; return bytes(B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])
