import numpy as np, json, sys; V=sys.argv[1]
W,Hh=64,96; S=np.frombuffer(open('sky_'+V+'.bin','rb').read(),np.float16).reshape(Hh,W,4)[...,:3].astype(float); J=json.load(open('sky_'+V+'.json')); sun=np.array(json.load(open('layout.json'))['sun'])
v=(np.arange(Hh)+.5)/Hh; el=np.where(v<.2,-(1-v/.2)**2*.25,((v-.2)/.8)**2*np.pi/2); az=np.linspace(0,np.pi,W); A,E=np.meshgrid(az,el); mu=np.cos(E)*np.cos(A)*np.sqrt(1-sun[1]**2)+np.sin(E)*sun[1]
m=(el>=0)&(el<.62); y=np.sin(E[m]); x=np.cos(A[m]); c=mu[m]; T=S[m]
def basis(x,y,c): s=np.sqrt(np.clip(y,0,1)); return np.stack([np.ones_like(x),x,x*x,s,s*x,s*x*x,y,y*x,y*s,np.exp((c-1)*7),np.exp((c-1)*40)],-1)
B=basis(x,y,c).reshape(-1,11); w=(1/(.12+T.mean(-1))*np.exp(-y*2.2)).reshape(-1); C=np.stack([np.linalg.lstsq(B*w[:,None],T[...,k].reshape(-1)*w,rcond=None)[0] for k in range(3)],-1); P=(B@C).reshape(T.shape); e=np.abs(P-T)/(T+.03); print('fit err by elevation',[(round(float(np.degrees(a)),1),round(float(b),3)) for a,b in zip(el[m][::6],e.mean((1,2))[::6])])
for i,r in enumerate(C): print('vec3(%.4f,%.4f,%.4f)'%tuple(r))
q=el>=0; dw=np.gradient(el)[:,None]*np.cos(E)*np.sin(E)*(az[1]-az[0])*2; I=(S*dw[...,None])[q].sum((0,1))/np.pi; print('mean cos-weighted sky radiance',I,'sun E',J['sun'])

J['fit']=[[round(float(v),4) for v in r] for r in C]; J['amb']=[float(v) for v in I]; json.dump(J,open('sky_'+V+'.json','w'))
