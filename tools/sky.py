# Atmosphere: spherical Rayleigh + dust + ozone with multiple scattering (after Hillaire 2020), for one fixed sun.
import numpy as np, json
L=json.load(open('layout.json')); sun=np.array(L['sun']); mu=sun[1]; Rg,Rt=6360.,6460.; hr,hm=8.,1.6
import sys; V=sys.argv[1]; m_=dict(clear=.24,haze=2.3)[V]
bR=np.array([5.802,13.558,33.1])*1e-3; bM=np.array([6.3,6.2,6.0])*1e-3*m_; aM=np.array([.30,.55,1.05])*1e-3*m_; bO=np.array([.65,1.881,.085])*1e-3
def ext(h): r=np.exp(-h/hr)[...,None]; m=np.exp(-h/hm)[...,None]; o=np.maximum(0,1-np.abs(h-25)/15)[...,None]; return r,m,r*bR+m*(bM+aM)+o*bO
def dist(r,c): d=r*r*(c*c-1)+Rt*Rt; g=r*r*(c*c-1)+Rg*Rg; t=-r*c+np.sqrt(np.maximum(d,0)); hit=(c<0)&(g>0); return np.where(hit,-r*c-np.sqrt(np.maximum(g,0)),t),hit
def trans(r,c,n=48): D,hit=dist(r,c); t=(np.arange(n)+.5)/n*D[...,None]; h=np.sqrt(r[...,None]**2+t*t+2*r[...,None]*t*c[...,None])-Rg; e=ext(np.maximum(h,0))[2].sum(-2)*(D/n)[...,None]; return np.exp(-e)*(~hit)[...,None]
# isotropic multiple scattering table over height and sun angle
hs=np.linspace(.05,60,24); ms=np.linspace(-.3,1,28); H,M=np.meshgrid(hs,ms,indexing='ij'); ct=np.linspace(-.98,.98,12); ph=np.linspace(0,2*np.pi,12,endpoint=False); L2=np.zeros(H.shape+(3,)); fm=np.zeros_like(L2)
for c in ct:
    for p in ph:
        r=Rg+H; D,hit=dist(r,np.full_like(r,c)); n=20; t=(np.arange(n)+.5)/n*D[...,None]; R=np.sqrt(r[...,None]**2+t*t+2*r[...,None]*t*c); cs=(r[...,None]*M[...,None]+t*(c*M[...,None]+np.sqrt(1-c*c)*np.sqrt(np.maximum(1-M[...,None]**2,0))*np.cos(p)))/R
        a,b,e=ext(np.maximum(R-Rg,0)); dt=(D/n)[...,None,None]; T=np.exp(-np.cumsum(e*dt,-2)+e*dt*.5); s=a*bR+b*bM; Ts=trans(R,np.clip(cs,-1,1),16); L2+=(T*s*Ts*dt).sum(-2)/(4*np.pi)+np.where(hit[...,None],T[...,-1,:]*trans(np.full_like(r,Rg+.01),np.clip(M,-1,1),16)*np.maximum(M,0)[...,None]*.3/np.pi,0); fm+=(T*s*dt).sum(-2)
k=len(ct)*len(ph); L2/=k; fm/=k; psi=L2/(1-fm)
from scipy.ndimage import map_coordinates as mc
def msl(h,c): x=np.clip((h-hs[0])/(hs[-1]-hs[0])*23,0,23); y=np.clip((c+.3)/1.3*27,0,27); return np.stack([mc(psi[...,i],[x,y],order=1) for i in range(3)],-1)
def sky(el,az,h0=1.5,n=72):
    c=np.sin(el); s=np.cos(el); r=np.full_like(c,Rg+h0); D,hit=dist(r,c); D=np.where(hit,np.minimum(D,400),D); q=((np.arange(n)+.5)/n)**2; w=np.diff(np.concatenate([[0],((np.arange(1,n+1))/n)**2])); t=q*D[...,None]; dt=w*D[...,None]
    R=np.sqrt(r[...,None]**2+t*t+2*r[...,None]*t*c[...,None]); cv=c*mu+s*np.sqrt(1-mu*mu)*np.cos(az); cs=(r[...,None]*mu+t*cv[...,None])/R; hh=np.maximum(R-Rg,0); a,b,e=ext(hh); dt=dt[...,None]; T=np.exp(-np.cumsum(e*dt,-2)+e*dt*.5); Ts=trans(R,cs,24)
    pr=3/(16*np.pi)*(1+cv*cv); g=.76; pm=(1-g*g)/(4*np.pi)*(.85/(1+g*g-2*g*cv)**1.5)+.15*(1-.25)/(4*np.pi)/(1.25+1*.5*cv*2*.5)**1.5
    return (T*(Ts*(a*bR*pr[...,None,None]+b*bM*pm[...,None,None])+(a*bR+b*bM)*msl(hh,cs))*dt).sum(-2)
W,Hh=64,96; v=(np.arange(Hh)+.5)/Hh; el=np.where(v<.2,-(1-v/.2)**2*.25,((v-.2)/.8)**2*np.pi/2); az=np.linspace(0,np.pi,W); A,E=np.meshgrid(az,el); S=sky(E,A); Ts=trans(np.array([Rg+.3]),np.array([mu]))[0]
k=11.; S*=k; print('scale',k,'sun colour',Ts/Ts.max(),Ts); 
for n_,e_,a_ in (('zenith',1.5,1),('30 side',.5,1.57),('horizon sun',.03,0),('horizon side',.03,1.57),('horizon anti',.03,3.1)): print(n_,(sky(np.array([e_]),np.array([a_]))[0]*k).round(3))
o=np.ones((Hh,W,4),np.float32); o[...,:3]=S; o.astype(np.float16).tofile('sky_'+V+'.bin'); json.dump(dict(w=W,h=Hh,sun=(Ts*k).tolist(),sunRel=(Ts/Ts.max()).tolist()),open('sky_'+V+'.json','w'))
import cv2; im=S*1.6; im=im*(2.51*im+.03)/(im*(2.43*im+.59)+.14); cv2.imwrite('v_sky_'+V+'.png',cv2.resize((np.clip(im[::-1,:,::-1],0,1)**(1/2.2)*255).astype(np.uint8),(640,480),interpolation=cv2.INTER_CUBIC))
