# Guns, missile launches, hits and explosions. Made from scratch like the rest: no recordings. Uses the helpers at the top of sfx.py.
# Guns are built shot by shot at the real firing rate. What makes a cannon go "brrrt" is that every shot is a separate bang with a dip before the next one, 65 times a second, so the dips are kept.
import os,sys
H=os.path.dirname(os.path.abspath(__file__)); exec(open(H+'/sfx.py').read().split('# ---------- cockpit tones')[0])
only=set(sys.argv[2].split(',')) if len(sys.argv)>2 else None; LOUD={}
def kw(x): # loudness as the ear hears it (ITU K-weighting), on a tablet: nothing below 130 Hz counts
    if x.ndim>1: x=x.mean(1)
    x=hp(x,130,2); b,a=sg.bilinear([1.53512485958697*1.0,0,0],[1,0,0],1) if 0 else ([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585]); return sg.lfilter(b,a,x)
def loud(x,win=.4): y=kw(x)**2; w=int(win*SR); c=np.cumsum(np.concatenate([[0],y])); return 10*np.log10(max((c[w:]-c[:-w]).max()/w if len(y)>w else y.mean(),1e-9))-.69
def comp(x,drive): return np.tanh(x*drive)/np.tanh(drive)
def fit(x,target,win=.4): # louder without losing the punch: gentle limiting until the loudness is reached
    x=norm(x,1)
    for d in np.linspace(.6,9,43):
        y=norm(comp(x,d),.97)
        if loud(y,win)>=target: break
    return y*min(1,10**((target-loud(y,win))/20))
gap=lambda d:np.zeros(int(d*SR))
def put(name,x,q='128k',loop=False):
    LOUD[name]=round(float(loud(x)),1)
    if only is None or name in only: save(name,x,q,loop)
# ---------- guns
def shot(r,tp,gas,body,low,ring,bright,length=.05,zap=0):
    m=int(length*SR); q=np.arange(m)/SR; p=(1-q/tp)*np.exp(-q/tp*1.15); x=lp(p,bright)*1.6; nz=r.standard_normal(m+400); x+=(bp(nz,320,min(bright*1.5,9000))[400:]*np.exp(-q/gas))*.95
    x+=np.sin(2*np.pi*(body*q-body*3.2*q*q))*np.exp(-q/(tp*4.2))*low; x+=sum(np.sin(2*np.pi*f*q+k)*np.exp(-q/(.0022+.0016*k))*ring/(1+k) for k,f in enumerate((1130,2270,3610)))
    if zap: x+=np.sin(2*np.pi*(5200*(.012)*(1-np.exp(-q/.012))+420*q))*np.exp(-q/.009)*zap
    return x
rate_dip=lambda r:np.interp(r,[27,65,110],[3.2,2.7,2.0]) # how far the sound falls between two shots
def gun(name,rate,seconds,tp,gas,body,low,ring,bright,target,length=.05,dip=1.,zap=0,tail=2.6,cut=1100):
    k=int(round(rate*seconds)); n=int(round(k/rate*SR)); out=[]
    for ch in (0,1):
        r=np.random.default_rng(900+ch); common=np.random.default_rng(77); x=np.zeros(n+int(length*SR)+10); S=[shot(r,tp*(1+.05*(i%3-1)),gas,body*(1+.03*(i%4-1.5)),low,ring,bright,length,zap) for i in range(11)]
        for i in range(k): j=int((i+np.clip(common.normal(0,.018),-.05,.05)+.06)/rate*SR); g=common.uniform(.84,1.12); s=S[(i*7+ch)%11]; x[j:j+len(s)]+=s*g
        x[:len(x)-n]+=x[n:]; out.append(x[:n])
    a,b=out; x=np.stack([a*.8+b*.2,b*.8+a*.2],1); t=np.concatenate([x,x]); pr=sg.sosfilt(sg.butter(1,[260/(SR/2),1500/(SR/2)],'band',output='sos'),t,axis=0)[-n:]; x=small(np.concatenate([x,x]),mid=1.35,lowg=.55,drive=2.4)[-n:]+pr*.9 # the throat of it
    e=np.abs(x).max(1); w=max(1,int(SR/rate*.22)); env=np.convolve(np.concatenate([e,e,e]),np.ones(w)/w,'same')[n:2*n]; env/=env.max(); x*=(env[:,None]**(.35*dip)); y=fit(x,target); ph=((np.arange(n)/SR*rate-.06)%1); sw=np.exp(-ph*rate_dip(rate)*dip); y=y*(.30+.70*sw)[:,None]; y=norm(y,.97); y=y*min(1,10**((target-loud(y))/20)) if loud(y)>target else y; put(name,y,'160k',True)
    b_=np.concatenate([y[:min(n,int(.30*SR))].mean(1)*np.linspace(.4,1,min(n,int(.30*SR))),gap(.05)]); e_=echo(b_,tail,1.25,cut,31)[int(.28*SR):]; cl=metal_(int(.12*SR)); e_[:len(cl)]+=cl*np.abs(e_).max()*.6; e2=echo(b_,tail,1.25,cut,32)[int(.28*SR):]; m=min(len(e_),len(e2)); put(name+'t',fade(fit(np.stack([e_[:m],e2[:m]],1),target-9,.3),.003,1.2),'96k')
def metal_(m): q=np.arange(m)/SR; return (np.sin(2*np.pi*740*q)+np.sin(2*np.pi*1310*q)*.6+np.sin(2*np.pi*2170*q)*.35)*np.exp(-q*70)*.5
gun('m61',100,1.0,.0016,.0036,190,.55,.10,5200,-10.5,.034,1.1)                         # 20 mm, six barrels, 100 a second: a rip
gun('m61b',110,1.0,.0015,.0030,215,.45,.16,6600,-10.5,.030,1.1,tail=2.0,cut=1500)      # the light one in the F-22: thinner and quicker
gun('gau22',55,1.0,.0021,.0050,165,.80,.12,4600,-9.5,.045,1.2)                          # 25 mm, four barrels
gun('gau8',65,1.0,.0030,.0052,118,1.35,.07,3000,-7.6,.046,.72,tail=3.6,cut=900)        # 30 mm, seven barrels: BRRRT
gun('gsh',27.5,1.0909,.0034,.0105,104,1.5,.10,3300,-9.0,.085,1.3,tail=3.2,cut=850)      # 30 mm, one barrel: every shot a hammer blow
gun('bk27',28.333,1.0588,.0024,.0080,150,.95,.26,5600,-9.0,.070,1.35,tail=2.8,cut=1200) # 27 mm revolver: hard, metallic
gun('etc30',40,1.0,.0026,.0062,128,1.2,.06,4200,-8.6,.060,1.3,zap=.8,tail=3.4,cut=1000) # electrothermal 30 mm: a snap of current before every bang
# ---------- explosions
def rnd(sd): return np.random.default_rng(sd)
def layer_crack(n,r,w,br): q=np.arange(n)/SR; x=np.where(q<w,1-2*q/w,0.); x=lp(x,br)*1.5; return x+hp(r.standard_normal(n),900)*np.exp(-q/.011)*.9+bp(r.standard_normal(n),300,3800)*np.exp(-q/.034)*.9
def layer_roar(d,sd,top,fall,decay,rise=.03,flut=.5,lo=55):
    n=int(d*SR); m=1+flut*np.clip(slow(n,11,sd+1),-1.2,1.6)+flut*.6*np.clip(slow(n,27,sd+2),-1,1.5); return shape(d,lambda q,f:band(f,lo,max(150,top*np.exp(-q*fall)+150),1)*np.clip(q/rise,0,1)*np.exp(-q*decay),seed=sd)*np.clip(m,.1,3)
def layer_pops(n,r,k,first,spread,lo,hi,amp):
    x=np.zeros(n)
    for _ in range(k):
        i=int((first+r.exponential(spread))*SR); m=int(r.uniform(.002,.016)*SR)
        if i+m<n: x[i:i+m]+=bp(r.standard_normal(m+300),lo,hi)[300:]*np.exp(-np.arange(m)/m*4.5)*min(3.,r.lognormal(-.6,.8))*amp*np.exp(-(i/SR-first)*.5)
    return x
def layer_metal(n,r,k,first,spread,amp,lo=260,hi=3100): # pieces of skin and engine ringing as they fly off
    x=np.zeros(n)
    for _ in range(k):
        i=int((first+r.exponential(spread))*SR); m=int(r.uniform(.05,.28)*SR)
        if i+m>=n: continue
        q=np.arange(m)/SR; f=r.uniform(lo,hi,5); x[i:i+m]+=sum(np.sin(2*np.pi*g*q*(1-.25*q)+r.uniform(0,6)) for g in f)/5*np.exp(-q*r.uniform(14,40))*r.uniform(.3,1)*amp
    return x
u=lambda x:x/(np.abs(x).max()+1e-9)
def explosion(sd,d,size,crack=1.,punch=1.,sub=1.,roar=1.,pops=40,metal=0,second=None,dull=1.,wet=.5,groan=0,more=()):
    def one(s2):
        r=rnd(s2); n=int(d*SR); q=np.arange(n)/SR; x=u(layer_crack(n,r,.0035+.004*size,5200*dull))*crack; x+=u(shape(d,lambda t,f:band(f,80,820*dull,1)*np.clip(t/.004,0,1)*np.exp(-t*(6.2-2.4*size)),seed=s2+1))*1.15*punch; x+=np.sin(2*np.pi*(34*q+ (92-34)*.11*(1-np.exp(-q/.11))))*np.exp(-q*(3.4-1.3*size))*.95*sub
        x+=u(layer_roar(d,s2+2,(2300+500*size)*dull,3.4-.9*size,1.9-.6*size))*.62*roar+layer_pops(n,r,pops,.10,.55+.3*size,700,6000*dull,.30)
        if metal: x+=layer_metal(n,r,metal,.10,.6,.34)
        if second: # the fuel goes up a moment later: no crack, a wide deep whoomp
            t0,am=second; k=int(t0*SR); z=u(np.pad(layer_roar(d-t0,s2+5,1700*dull,1.7,1.15,.06,.6,45),(0,9))[:n-k])*1.25+np.sin(2*np.pi*(30*q[:n-k]+38*.16*(1-np.exp(-q[:n-k]/.16))))*np.exp(-q[:n-k]*1.9)*np.clip(q[:n-k]/.03,0,1)*1.05; x[k:k+len(z)]+=z[:n-k]*am
        for t1,am in more:
            k=int(t1*SR); c=u(layer_crack(n-k,rnd(s2+int(t1*999)),.004,4200*dull))*am; x[k:]+=c+u(shape(d-t1,lambda t,f:band(f,90,700*dull,1)*np.clip(t/.004,0,1)*np.exp(-np.maximum(t,0)*8),seed=s2+int(t1*777)))[:n-k]*am*.9 if len(x)-k<=int((d-t1)*SR) else c
        if groan: g=np.clip(slow(n,17,s2+8),0,3)**1.5; f0=190*np.exp(-q*.55); x+=(np.tanh(np.sin(2*np.pi*np.cumsum(f0*(1+.08*slow(n,23,s2+9)))/SR)*2.4)*.45+u(bp(r.standard_normal(n),300,4200))*1.4)*g*np.exp(-((q-.55)/.42)**2)*groan
        x=small(x,mid=1.55,lowg=.55,drive=2.3); return echo(x,2.4+size,wet,1500*dull,s2)
    a,b=one(sd),one(sd+500); m=min(len(a),len(b)); return np.stack([a[:m]*.78+b[:m]*.32,b[:m]*.78+a[:m]*.32],1)
put('jet1',fade(fit(explosion(3100,3.8,.95,crack=1.5,punch=1.35,sub=1.35,roar=.8,pops=46,dull=.62,wet=.8),-10.2),.0005,1.5),'128k')                          # one enormous deep bang that rolls away over the land
put('jet2',fade(fit(explosion(3201,3.8,.30,crack=1.25,punch=.75,roar=.16,sub=.4,pops=60,metal=5,second=(.27,1.7)),-10.2),.0005,1.4),'128k')                  # a sharp crack, and a heartbeat later the fuel goes up with a wide whoomp
put('jet3',fade(fit(explosion(3302,3.4,.35,crack=1.35,punch=.95,roar=.28,sub=.6,pops=95,metal=34,groan=1.5,more=((.34,.75),(.58,.5),(.97,.62))),-10.4),.0005,1.2),'128k') # it comes apart: bang, tearing metal, three smaller bangs, pieces
for i,sd in enumerate((3400,3437,3481)): put(f'blast{i+1}',fade(fit(explosion(sd,2.2,.22,crack=1.3,pops=26,sub=.7),-11.5),.0005,.9),'112k')
for i,sd in enumerate((3500,3541,3583)): put(f'big{i+1}',fade(fit(explosion(sd,3.9,1.1,crack=1.0,punch=1.25,roar=1.15,pops=80,metal=4,second=(.12+.05*i,.7),wet=.7),-10),.0005,1.6),'128k')
for i,sd in enumerate((3600,3650)): put(f'far{i+1}',fade(fit(explosion(sd,4.2,1.0,crack=.35,punch=1.,roar=1.3,pops=0,dull=.24,wet=1.1),-12),.006,1.8),'80k')
def struck(sd): r=rnd(sd); n=int(1.9*SR); q=np.arange(n)/SR; x=u(layer_crack(n,r,.006,4200))*1.3+u(shape(1.9,lambda t,f:band(f,90,900,1)*np.exp(-t*9),seed=sd+1))*1.2+layer_metal(n,r,16,.01,.16,.8,180,1900)+np.sin(2*np.pi*71*q)*np.exp(-q*9)*1.2+u(layer_roar(1.9,sd+3,1500,2.2,2.6))*.5+layer_pops(n,r,26,.05,.3,500,5000,.3); return small(x,mid=1.6)
for i in(1,2): a=struck(3700+i*10); b=struck(3703+i*10); put(f'struck{i}',fade(fit(np.stack([a*.8+b*.3,b*.8+a*.3],1),-9.5,.25),.0005,.6),'112k')
for i in(1,2,3): r=rnd(3800+i); n=int(.22*SR); q=np.arange(n)/SR; put(f'pang{i}',fade(fit(bp(r.standard_normal(n),900,6500)*np.exp(-q*190)*1.2+sum(np.sin(2*np.pi*f*q)*np.exp(-q*r.uniform(22,55)) for f in r.uniform(650,3400,5))*.28,-14,.08),.0003,.08),'64k')
for i in(1,2,3): r=rnd(3900+i); n=int(.32*SR); q=np.arange(n)/SR; x=np.where(q<.0011,1-2*q/.0011,0.); x=lp(x,9000)*1.4+shape(.32,lambda t,f:band(f,700,max(900,5200*np.exp(-t*13)),1)*np.exp(-t*17)*.5,seed=3900+i)[:n]; put(f'snap{i}',fade(fit(x,-15,.08),.0002,.15),'64k')
# ---------- launches
def motor(d,sd,top,away,lo,crk): # a rocket leaving: bright and crackling, then duller as it goes
    n=int(d*SR); q=np.arange(n)/SR; r=rnd(sd); y=u(shape(d,lambda t,f:band(f,lo,max(240,top*np.exp(-t*away)+200),1)*np.clip(t/.012,0,1)/(1+(np.maximum(t,0)*2.1)**1.55),seed=sd)); sk=np.exp(np.clip(lp(r.standard_normal(n),900)*9.5,-3,2.4)); sk-=sk.mean(); g=1+.22*np.sin(2*np.pi*58*q+2*slow(n,9,sd+1))*np.exp(-q*1.2); return (y+u(sk)*crk*np.exp(-q*away*1.1))*g
def clunk(n,sd,f0=150,hard=1.): r=rnd(sd); q=np.arange(n)/SR; return np.sin(2*np.pi*f0*q)*np.exp(-q*36)*1.1+bp(r.standard_normal(n),600,3000)*np.exp(-q*85)*1.3*hard+np.sin(2*np.pi*f0*4.7*q)*np.exp(-q*50)*.35
def launchx(sd,d,at,top,away,lo,crk,pop,cl,f0,hard=1.,tgt=-11,wet=.35,whine=0):
    o=[]
    for s2 in (sd,sd+40):
        n=int(d*SR); k=int(at*SR); x=clunk(n,s2,f0,hard)*cl
        if k>3000: x[int(.07*SR):]+=clunk(n-int(.07*SR),s2+3,f0*1.5,hard*.7)*cl*.55
        x[k:]+=motor((n-k)/SR,s2+5,top,away,lo,crk)[:n-k]*1.25; q=np.arange(n-k)/SR; x[k:]+=(lp((1-q/.005)*np.exp(-q/.005),3600)*1.5+np.sin(2*np.pi*(44*q+46*.07*(1-np.exp(-q/.07))))*np.exp(-q*7)*1.1)*pop
        if whine: q=np.arange(n)/SR; x+=np.sin(2*np.pi*(500*q+900*(q-.5*(1-np.exp(-q/.5)))))*np.clip((q-at)/.5,0,1)*np.exp(-np.clip(q-at-.6,0,9)*1.5)*whine
        o.append(echo(small(x,mid=1.6,lowg=.5),1.6,wet,1500,s2))
    m=min(map(len,o)); a,b=o[0][:m],o[1][:m]; return fade(fit(np.stack([a*.8+b*.3,b*.8+a*.3],1),tgt),.0005,.9)
put('fox2',launchx(4100,2.3,.03,8200,1.75,210,.75,1.0,1.0,165))                                  # heat seeker: straight off the rail, a bright tearing hiss
put('fox3',launchx(4200,3.0,.03,6400,1.15,120,.85,1.45,.5,112),'128k')                         # radar missile, heavier. The game plays the clunk of the ejector when it drops and this when the motor lights
put('fox4',launchx(4300,4.0,.03,5200,.72,70,1.0,1.9,.5,88,tgt=-10,wet=.5),'128k')              # the big ones
put('cruise',launchx(4400,2.8,.05,1500,.9,90,.15,.3,.4,82,tgt=-12,whine=.22),'112k')             # drop, and a small jet engine spins up
for i in(1,2): put(f'rocket{i}',launchx(4500+i*9,1.0,.0,9000,4.2,320,.7,.9,.4,190,tgt=-11,wet=.25),'96k')
D_=3.0; n=int(D_*SR); mr=[]
for sd in (4600,4611): r=rnd(sd); y=u(shape(D_,lambda t,f:band(f,160,4200,1),True,sd)); x_=shape(D_,lambda t,f:band(f,60,900,1),True,sd+1); x_/=x_.std(); sk=np.exp(np.clip(x_*1.1,-3,2.5)); sk-=sk.mean(); mr.append(y+u(sk)*.9)
put('mroar',fit(sl(np.stack(mr,1),mid=1.6),-14),'112k',True)                                     # a missile motor close by
# ---------- beam weapon: a loop and its end
n=int(1.0*SR); q=np.arange(n)/SR; r=rnd(4700); z=sum(np.sin(2*np.pi*120*k*q+k*k*.7)*(1/k**.9) for k in range(1,26)); z=np.tanh(z*.9)*(.72+.28*np.sin(2*np.pi*31*q)); z+=np.sin(2*np.pi*1860*q+3.0*np.sin(2*np.pi*60*q))*.42+np.sin(2*np.pi*2790*q+2*np.sin(2*np.pi*90*q))*.2; cr=np.zeros(n)
for _ in range(95): i=r.integers(0,n-900); m=int(r.uniform(60,700)); cr[i:i+m]+=r.standard_normal(m)*np.exp(-np.arange(m)/m*5)*r.uniform(.4,1.6)
put('laser',fit(hp(np.stack([z+hp(cr,1500),z+hp(np.roll(cr,301),1500)],1).T,150).T,-12.5),'128k',True)
n=int(.7*SR); q=np.arange(n)/SR; put('lasert',fade(fit(np.sin(2*np.pi*(260*q+1500*.11*(1-np.exp(-q/.11))))*np.exp(-q*8)+bp(r.standard_normal(n),900,6000)*np.exp(-q*26)*.5,-15,.2),.001,.3),'64k')
# ---------- the catapult: a heavy clank, steam tearing along the deck for two seconds, the piston slamming into the water brake, steam dying away
D_=4.2; o=[]
for sd in (4800,4831):
    r=rnd(sd); n=int(D_*SR); q=np.arange(n)/SR; x=clunk(n,sd,92,1.)*1.1; up=np.clip(q/1.9,0,1); g=np.where(q<1.9,.25+.9*up**1.3,1.15*np.exp(-(q-1.9)*2.4)); x+=u(shape(D_,lambda t,f:band(f,260,1500+3600*np.clip(t/1.9,0,1),1)*(t>.02),seed=sd+1))*g*.62; rum=u(shape(D_,lambda t,f:band(f,45,230,1),seed=sd+2)); x+=rum*np.where(q<1.9,.4+.6*up,np.exp(-(q-1.9)*3))*.8
    k=int(1.9*SR); m=n-k; e=clunk(m,sd+5,58,1.2)*2.6; e+=(lp((1-q[:m]/.007)*np.exp(-q[:m]/.007),2400)*1.6+np.sin(2*np.pi*(36*q[:m]+30*.08*(1-np.exp(-q[:m]/.08))))*np.exp(-q[:m]*6)*1.6); x[k:]+=e; o.append(echo(small(x,mid=1.5,lowg=.7),1.8,.35,1300,sd))
m=min(map(len,o)); put('catapult',fade(fit(np.stack([o[0][:m]*.8+o[1][:m]*.3,o[1][:m]*.8+o[0][:m]*.3],1),-11.5),.001,1.1),'112k')
for k,v in LOUD.items(): print(k,v,end='  ')
print(); print(sum(os.path.getsize(f'{O}/{f}') for f in os.listdir(O))//1024,'KB',len(os.listdir(O)))
