# Takes the pictures out of the F-22's .glb. Its soft shading (occlusion) goes into the colours, because the game has no separate picture for it. usage: python3 f22tex.py model.glb WORK/out
import sys,json,struct,os,cv2,numpy as np
b=open(sys.argv[1],'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); os.makedirs(sys.argv[2],exist_ok=True)
def im(i): v=j['bufferViews'][j['images'][i]['bufferView']]; o=28+n+v.get('byteOffset',0); return cv2.imdecode(np.frombuffer(b[o:o+v['byteLength']],np.uint8),1)
c,nm,orm=im(0),im(1),im(2); s=cv2.resize(orm[...,2],c.shape[1::-1]).astype(np.float32)/255
for k,v in (('albedo',np.clip(c*np.power(np.clip(s,.02,1),.55)[...,None],0,255).astype(np.uint8)),('normal',nm),('orm',orm)): cv2.imwrite(f'{sys.argv[2]}/f22.{k}.png',v)
