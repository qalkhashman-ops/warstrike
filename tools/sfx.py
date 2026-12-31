# Every sound effect in the game, made from scratch. No recordings.
# Blasts are Friedlander shock waves with ground echoes; the afterburner is skewed noise, which is what makes a real one crackle; guns are built shot by shot;
# thunder adds up the shock from every bend of a random lightning channel, each arriving when sound would. Cockpit tones follow the pitch, rhythm and overtones of F/A-18 warning-receiver audio.
import numpy as np, os, subprocess, sys
from scipy import signal as sg
SR=44100; O=sys.argv[1] if len(sys.argv)>1 else '/home/claude/warstrike-repo/sound'; os.makedirs(O,exist_ok=True); R=np.random.default_rng(7); T=lambda d:np.arange(int(d*SR))/SR; db=lambda v:10**(v/20)
def shape(d,fn,loop=False,seed=None):
    """Noise painted from a picture of loudness over time and pitch: fn(t, f) -> gain."""
    r=np.random.default_rng(seed) if seed is not None else R; n=int(d*SR); N=1024; H=256; m=n+(0 if loop else 2*N); x=r.standard_normal(m); idx=np.arange(0,m,H); w=np.hanning(N+1)[:N]; f=np.fft.rfftfreq(N,1/SR); y=np.zeros(m+N); pad=np.concatenate([x,x[:N]]) if loop else np.concatenate([x,np.zeros(N)])
    for i in idx:
        s=np.fft.rfft(pad[i:i+N]*w)*fn((i+N/2)/SR-(0 if loop else N/SR),f); q=np.fft.irfft(s)*w
        y[i:i+N]+=q
    if loop: y[:N]+=y[m:m+N]; return y[:m]/1.5
    return y[N:N+n]/1.5
band=lambda f,a,b,s=2:1/(1+(a/np.maximum(f,1))**(2*s))**.5/(1+(f/b)**(2*s))**.5
lp=lambda x,f,o=2:sg.sosfilt(sg.butter(o,f/(SR/2),output='sos'),x); hp=lambda x,f,o=2:sg.sosfilt(sg.butter(o,f/(SR/2),'high',output='sos'),x); bp=lambda x,a,b,o=2:sg.sosfilt(sg.butter(o,[a/(SR/2),b/(SR/2)],'band',output='sos'),x)
def slow(n,f,seed,loop=True): # smooth random control signal, seamless
    r=np.random.default_rng(seed); k=max(2,int(n/SR*f)); p=r.standard_normal(k); u=np.arange(n)/n*k; i=u.astype(int); a=u-i; a=a*a*(3-2*a); return p[i%k]*(1-a)+p[(i+1)%k]*a
def echo(x,d=2.4,wet=.35,cut=1400,seed=3): # open country: a few hard slaps, then a dull diffuse tail
    n=int(d*SR); t=np.arange(n)/SR; r=np.random.default_rng(seed); h=r.standard_normal(n)*np.exp(-t*3.2/d*1.6)*np.clip(t/.06,0,1); h=lp(h,cut); h/=np.sqrt((h**2).sum()); h2=h*wet; h2[0]+=1
    for _ in range(5): h2[int(r.uniform(.018,.19)*SR)]+=r.uniform(.12,.34)*r.choice([-1,1])
    return sg.fftconvolve(x,h2)[:len(x)+n]
def fade(x,a=.002,b=.03): n=len(x); e=np.ones(n); i=int(a*SR); j=int(b*SR); e[:i]=np.linspace(0,1,i); e[-j:]*=np.linspace(1,0,j)**1.5; return (x.T*e).T
def norm(x,pk=.9): return x/np.abs(x).max()*pk
def stereo(a,b): n=min(len(a),len(b)); return np.stack([a[:n],b[:n]],1)
def save(name,x,q='112k',loop=False):
    if loop: k=int(.12*SR); x=np.concatenate([x[-k:],x,x[:k]])  # the game loops the middle, so encoder padding never shows
    x=np.clip(x*.94,-1,1); y=(x*32767).astype('<i2'); ch=1 if y.ndim==1 else 2
    subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(SR),'-ac',str(ch),'-i','-','-c:a','libmp3lame','-b:a',q,f'{O}/{name}.mp3'],input=y.tobytes(),check=True)
def small(x,mid=1.7,lowg=.38,drive=2.2): # tablets cannot move air below about 150 Hz: keep some bass for headphones, and turn the rest into overtones the ear hears as bass
    def f(y): y=hp(y,45); lo=lp(y,140); re_=y-lo; p=np.abs(lo).max()+1e-9; ov=bp(np.tanh(lo/p*drive*2.2)+.35*np.abs(lo/p),140,620)*p; return lo*lowg+ov*1.15+re_*mid
    return f(x) if x.ndim==1 else np.stack([f(x[:,0]),f(x[:,1])],1)
def sl(x,**k): n=len(x); return small(np.concatenate([x[-n//2:],x]),**k)[-n:]  # same for loops, without a start-up transient
# ---------- cockpit tones
OV={1:0,3:-7.5,5:-11.5,7:-7,9:-28,11:-26,13:-36}
def tone(f,d,ramp=.0022):
    t=T(d); x=sum(db(v)*np.sin(2*np.pi*f*k*t) for k,v in OV.items() if f*k<9000); i=int(ramp*SR); e=np.ones(len(t)); e[:i]=np.linspace(0,1,i); e[-i:]=np.linspace(1,0,i); return x*e/1.9
gap=lambda d:np.zeros(int(d*SR)); cat=lambda *a:np.concatenate(a)
save('new',norm(cat(tone(602,.082),tone(559,.082),tone(521,.082),tone(491,.082),gap(.04)),.5),'64k')            # someone's radar has found you
save('caution',norm(cat(tone(474.6,.335),gap(.03)),.5),'64k')
lk=cat(tone(561,.2706),tone(425.1,.2706)); save('locked',norm(np.tile(lk,3),.5),'64k',True); print('locked loop',len(lk)*3/SR)
la=cat(tone(561,.0828),tone(425.1,.0828)); save('launch',norm(np.tile(la,9),.5),'64k',True); print('launch loop',len(la)*9/SR)
save('pull',norm(cat(*[cat(tone(851,.070),gap(.052)) for _ in range(3)],gap(.02)),.5),'64k'); save('stall',norm(cat(tone(354,.11),gap(.075),tone(354,.11),gap(.03)),.42),'64k')
n=int(1.2*SR); t=np.arange(n)/SR; g=np.sign(np.sin(2*np.pi*37.5*t))*.3+np.sin(2*np.pi*75*t); no=shape(1.2,lambda t,f:band(f,250,1100),True,5); gr=np.tanh((no*2.2+np.sin(2*np.pi*340*t+2.2*np.sin(2*np.pi*37.5*t))*.7)*(.55+.45*np.sin(2*np.pi*37.5*t)))*(.85+.15*np.sin(2*np.pi*5*t)); save('growl',norm(lp(hp(gr,180),2200),.55),'64k',True)     # heat seeker searching
t=np.arange(n)/SR; hi=np.tanh((np.sin(2*np.pi*850*t+1.4*np.sin(2*np.pi*75*t))+no*.5)*1.4)*(.88+.12*np.sin(2*np.pi*75*t)); save('growl2',norm(lp(hi,3400),.5),'64k',True)                                                            # heat seeker locked
save('lock',norm(cat(tone(949,.045),gap(.035),tone(1265,.07),gap(.02)),.45),'64k'); save('no',norm(cat(tone(237,.10),gap(.02)),.4),'64k'); c=T(.05); save('click',norm(bp(np.random.default_rng(1).standard_normal(len(c))*np.exp(-c*260),900,4200)+np.sin(2*np.pi*1500*c)*np.exp(-c*190)*.25,.35),'64k')
# ---------- engine and air: seamless loops
D=6.0; n=int(D*SR); t=np.arange(n)/SR
def engine(sd):
    m=1+.10*slow(n,3,sd)+.05*slow(n,11,sd+1); low=shape(D,lambda t,f:band(f,32,150,2)*2.4+band(f,150,900,1)*.30+band(f,900,5200,1)*.055,True,sd); hum=sum(np.sin(2*np.pi*round(q*D)/D*t+p)*a for q,a,p in ((49,.55,0),(98,.32,1),(147,.12,2),(196,.05,.4))); return low*m+hum*.55*(1+.2*slow(n,2,sd+3))
a,b=engine(11),engine(23); mid=(a+b)*.5; save('engine',norm(sl(np.stack([mid*.75+a*.4,mid*.75+b*.4],1)),.6),'128k',True)
def burner(sd): # skewed pressure: sharp compressions between soft troughs, the tearing sound of an afterburner
    x=shape(D,lambda t,f:band(f,40,620,1),True,sd); x/=x.std(); g=1+.35*slow(n,7,sd+1)+.25*slow(n,23,sd+2); y=np.exp(np.clip(x*1.05*np.clip(g,.3,2),-4,2.6)); y=y-y.mean(); d=np.gradient(y); y=y/y.std()*.8+d/d.std()*.42; lowr=shape(D,lambda t,f:band(f,24,95,2),True,sd+5); return hp(np.tanh((y+lowr/lowr.std()*.9)*.62),24)
a,b=burner(31),burner(47); mid=(a+b)*.6; save('burner',norm(sl(np.stack([mid*.7+a*.45,mid*.7+b*.45],1),mid=2.3,lowg=.34),.75),'160k',True)
wv=sum(np.sin(2*np.pi*round(q*D)/D*t+k*2.1+.35*slow(n,2.5,60+k))*a for k,(q,a) in enumerate(((2870,.5),(2874,.35),(3410,.30),(5740,.16),(6820,.10),(1435,.18)))); wv=wv*(1+.15*slow(n,3,70))+shape(D,lambda t,f:band(f,2500,3700,3)*.30,True,71); save('turbine',norm(lp(wv,7500),.4),'96k',True)
def air(sd): return shape(D,lambda t,f:band(f,240,1300,1)*.9+band(f,1300,5200,1)*.16,True,sd)*(1+.22*slow(n,2.2,sd+1)+.16*slow(n,9,sd+2))
save('wind',norm(stereo(air(81),air(91)),.5),'112k',True)
def buff(sd): x=shape(D,lambda t,f:band(f,18,70,2),True,sd); x/=x.std(); e=np.clip(.35+.9*slow(n,8,sd+1),0,2.4)**1.6; rat=bp(np.random.default_rng(sd).standard_normal(n),160,900)*np.clip(slow(n,13,sd+2)-.4,0,2)**2*.30; return np.tanh(x*e*.7)+rat
save('buffet',norm(sl(stereo(buff(101),buff(111))),.75),'96k',True)
def rainy(sd):
    r=np.random.default_rng(sd); x=np.zeros(n+4000)
    for k in range(2600):
        i=r.integers(n); f0=r.uniform(900,4200); m=int(SR*r.uniform(.003,.012)); q=np.arange(m)/SR; x[i:i+m]+=np.sin(2*np.pi*f0*q)*np.exp(-q*r.uniform(350,900))*r.lognormal(-1.2,.7)
    x[:4000]+=x[n:]; x=x[:n]; return x*.55+shape(D,lambda t,f:band(f,700,6500,1)*.5+band(f,120,500,1)*.25,True,sd+1)*.34
save('rain',norm(stereo(rainy(121),rainy(131)),.5),'112k',True)
# ---------- guns, shot by shot
def shot(sd,body,crack):
    r=np.random.default_rng(sd); m=int(.09*SR); q=np.arange(m)/SR; p=(1-q/.0042)*np.exp(-q/.0042*1.1); x=lp(p,crack)*1.5+r.standard_normal(m)*np.exp(-q*120)*.95+np.sin(2*np.pi*body*q*(1-q*1.4))*np.exp(-q*42)*.85; return lp(x,crack*1.4)
def gun(rate,D_,body,crack,drive):
    k=int(round(rate*D_)); m=int(D_*SR); x=np.zeros(m+8000); S=[shot(200+i,body*(1+.03*(i%5-2)),crack) for i in range(9)]; r=np.random.default_rng(5)
    for i in range(k): j=int((i+r.normal(0,.035))/rate*SR)%m; s=S[r.integers(9)]*r.uniform(.8,1.15); x[j:j+len(s)]+=s
    x[:8000]+=x[m:]; x=x[:m]; return np.tanh(hp(x,35)*drive)
save('m61',norm(np.tanh(norm(sl(gun(100,1.0,128,3400,.62),mid=6.0,lowg=.22),1)*2.0),.8),'128k',True); save('gau8',norm(np.tanh(norm(sl(gun(65,1.0,74,2100,.85),mid=6.0,lowg=.22),1)*2.0),.95),'128k',True); save('gsh',norm(np.tanh(norm(sl(gun(27,1.0,92,2700,.80),mid=6.0,lowg=.22),1)*2.0),.85),'128k',True)
x=shot(300,80,1800); save('guntail',norm(fade(small(echo(np.concatenate([x,gap(.1)]),1.9,1.5,900,9)),.002,.5),.6),'96k')
# ---------- blasts
def blast(size,sd,far=False):
    r=np.random.default_rng(sd); d=2.6+size*1.4; t_=T(d); td=.016+.020*size; p=(1-t_/td)*np.exp(-t_/td*1.15); p=p+.62*np.roll(p,int((.012+.02*size)*SR))*(t_>.012+.02*size); x=lp(p,900 if far else 4200)*1.9
    fire=shape(d,lambda q,f:band(f,28,max(90,(420 if far else 3600)*np.exp(-q*(3.1-size*.8))+70),1)*np.clip(q/.03,0,1)*np.exp(-q*(2.3-size*.75))*(1+.6*np.sin(q*37+sd)*np.exp(-q*3)),seed=sd); x=x+fire/np.abs(fire).max()*1.15; sub=np.sin(2*np.pi*(46-10*size)*t_*np.exp(-t_*.55))*np.exp(-t_*(5.2-size*2.2)); x=x+sub*1.0
    if not far:
        for _ in range(int(30+40*size)): i=int(r.exponential(.5)*SR+.15*SR); m=int(.02*SR); 
        for _ in range(int(40+50*size)):
            i=int((.18+r.exponential(.55))*SR); m=int(r.uniform(.004,.03)*SR)
            if i+m<len(x): x[i:i+m]+=bp(r.standard_normal(m+60),500,5000)[60:]*np.exp(-np.arange(m)/m*4)*r.uniform(.03,.13)
    x=np.tanh(norm(small(x,mid=2.3 if not far else 1.5),1)*(2.6 if not far else 1.6)); x=echo(x,2.6+size,.55 if not far else .9,1500 if not far else 420,sd); return fade(x,.001 if not far else .02,.9)
for i in(1,2): L_=blast(.25,400+i); save(f'blast{i}',norm(stereo(L_,np.roll(L_,37)*.7+blast(.25,410+i)[:len(L_)]*.3),.95),'128k')
for i in(1,2): L_=blast(1.0,420+i); save(f'big{i}',norm(stereo(L_,np.roll(L_,53)*.65+blast(1.0,430+i)[:len(L_)]*.35),.97),'128k')
for i in(1,2): save(f'far{i}',norm(blast(.9,440+i,True),.9),'80k')
# ---------- missiles, rockets, bombs
def launchs(d,sd,rail=True,hiss=1.,low=1.):
    t_=T(d); r=np.random.default_rng(sd); y=shape(d,lambda q,f:band(f,70*low,max(260,5600*np.exp(-q*1.75)+240),1)*np.clip((q-.05)/.05,0,1)*np.exp(-q*1.55)*(1+.25*np.sin(q*61)*np.exp(-q*2)),seed=sd); y=y/np.abs(y).max()*hiss; sk=np.exp(np.clip(lp(r.standard_normal(len(t_)),700)*9,-3,2.2)); sk-=sk.mean(); y+=sk/np.abs(sk).max()*np.exp(-t_*3.0)*np.clip((t_-.05)/.03,0,1)*.8; pop=(1-(t_-.05)/.006)*np.exp(-np.clip(t_-.05,0,None)/.006)*(t_>.05); y+=lp(pop,2400)*1.0
    if rail: y+=(np.sin(2*np.pi*142*t_)*np.exp(-t_*38)+bp(r.standard_normal(len(t_)),700,2600)*np.exp(-t_*95)*1.3)*.75
    return np.tanh(y*1.3)
a=launchs(2.6,501); save('missile',norm(fade(stereo(a,np.roll(a,180)*.8+launchs(2.6,502)*.25),.001,.6),.9),'128k'); a=launchs(1.0,511,False,.9,1.6); save('rocket',norm(fade(hp(a,120),.001,.3),.8),'96k')
save('sam',norm(fade(echo(launchs(4.2,521,False,1.,.5)*np.exp(-T(4.2)*.05),2.4,.7,700,21),.01,1.),.85),'96k')
t_=T(.55); r=np.random.default_rng(31); save('release',norm(fade(np.sin(2*np.pi*88*t_)*np.exp(-t_*19)+bp(r.standard_normal(len(t_)),500,2300)*np.exp(-t_*70)*1.2+np.roll(bp(r.standard_normal(len(t_)),900,3200)*np.exp(-t_*120),int(.085*SR))*.6,.001,.1),.7),'96k')
def pops(k,d,sd):
    r=np.random.default_rng(sd); x=np.zeros(int(d*SR))
    for i in range(k): j=int((i*.082+r.uniform(0,.012))*SR); m=int(.5*SR); q=np.arange(m)/SR; s=(1-q/.005)*np.exp(-q/.005)*1.2+np.sin(2*np.pi*118*q)*np.exp(-q*36)*.9+bp(r.standard_normal(m),1800,7500)*np.exp(-q*8.5)*.16*np.clip(q/.02,0,1); m=min(m,len(x)-j); x[j:j+m]+=lp(s,5200)[:m]*r.uniform(.75,1.1)
    return x
save('flares',norm(fade(np.tanh(small(pops(4,1.0,41),mid=5.0,lowg=.25)*.9),.001,.25),.75),'112k')
def whoosh(d,c,sd,v): # something fast going past at close range: loudness follows distance, pitch drops as it passes
    def fn(q,f): x=(q-c)*v; rr=np.sqrt(x*x+1); th=x/rr; cut=5200*(1-.62*(th*.5+.5))/rr**.35+180; return band(f,60+120/rr,cut,1)*rr**-1.35
    return shape(d,fn,seed=sd)
save('whoosh',norm(fade(stereo(whoosh(1.1,.42,601,9),whoosh(1.1,.45,602,9)),.02,.3),.9),'96k')
a=whoosh(3.4,1.15,611,3.0); sk=np.exp(np.clip(lp(np.random.default_rng(6).standard_normal(len(a)),520)*11,-3,2.4)); sk-=sk.mean(); q=(T(3.4)-1.25)*3; sk=sk/np.abs(sk).max()*np.where(q>0,1/np.sqrt(q*q+1)**1.1,np.exp(q*3)); save('flyby',norm(fade(echo(np.tanh((a/np.abs(a).max()+sk*.8)*1.2),1.8,.4,900,13),.03,.8),.92),'112k')
def nwave(d,at,w): t_=T(d)-at; return np.where((t_>0)&(t_<w),1-2*t_/w,0.)
save('sonic',norm(fade(echo(small(lp(nwave(2.8,.03,.085)+.72*nwave(2.8,.17,.085),1900),mid=2.6),3.0,.75,520,17),.001,1.),.97),'112k')
def metal(sd,d,k,lo,hi,dec):
    r=np.random.default_rng(sd); t_=T(d); x=sum(np.sin(2*np.pi*r.uniform(lo,hi)*t_+r.uniform(0,6))*np.exp(-t_*r.uniform(dec*.5,dec*1.8))*r.uniform(.3,1) for _ in range(k)); return x/k**.5
for i in(1,2): t_=T(.6); r=np.random.default_rng(70+i); save(f'hit{i}',norm(fade(np.tanh(1.0*small(metal(700+i,.6,14,240,2600,26)*1.1+np.sin(2*np.pi*66*t_)*np.exp(-t_*17)*1.3+bp(r.standard_normal(len(t_)),400,6000)*np.exp(-t_*55)*1.8,mid=1.4)),.0005,.15),.92),'96k')
t_=T(2.6); r=np.random.default_rng(80); g_=np.clip(slow(len(t_),19,81),0,3)**1.4; rip=bp(r.standard_normal(len(t_)),260,3800)*g_*np.exp(-t_*1.5)*1.6+metal(711,2.6,22,130,1500,3.2)*(.4+.6*g_)*.8; save('tear',norm(fade(np.tanh(rip+blast(.25,450)[:len(t_)]*.8),.001,.6),.95),'112k')
# ---------- thunder: the shock from every bend of the channel
def thunder(dist,sd,d):
    r=np.random.default_rng(sd); m=3600; h=np.linspace(0,1,m)*4200; j=np.cumsum(r.standard_normal((m,2))*13,0)+np.cumsum(np.repeat(r.standard_normal((m//60,2))*2.2,60,0),0); X=dist+j[:,0]; Y=j[:,1]; br=r.random(m)<.35; rr=np.sqrt(X**2+Y**2+h**2); at=(rr-rr.min())/343; x=np.zeros(int(d*SR)+SR); NW=[np.linspace(1,-1,int((.0032+dist*8e-7)*SR*v_)) for v_ in np.linspace(.55,1.6,11)]; 
    for a,q in zip(at,rr):
        i=int(a*SR); nw=NW[r.integers(11)]; w=len(nw)
        if i<len(x)-w: x[i:i+w]+=nw*(rr.min()/q)**1.2*r.lognormal(0,.75)*r.choice([-1,1],p=[.12,.88])
    x=x[:int(d*SR)]; c=max(110,5200*np.exp(-dist/1500)); x=small(lp(x,c),mid=1.5,lowg=.6); x=echo(x,3.5,.6,max(140,c*.4),sd); return fade(np.tanh(x/np.abs(x).max()*1.7),.0005 if dist<900 else .03,2.5)
for nme,ds,d in (('thunder1',420,6),('thunder2',1500,8),('thunder3',4200,10),('thunder4',9500,11)): L_=thunder(ds,800+int(ds),d); save(nme,norm(stereo(L_,thunder(ds,801+int(ds),d)*.55+L_*.45),.97),'112k')
print(sum(os.path.getsize(f'{O}/{f}') for f in os.listdir(O))//1024,'KB',len(os.listdir(O)))
