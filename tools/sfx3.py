# The sounds of doing well: kills, medals, finished orders, promotions. Struck metal and low brass instead of game-machine beeps. Made from scratch. Uses the helpers at the top of sfx.py.
import os,sys
H=os.path.dirname(os.path.abspath(__file__)); exec(open(H+'/sfx.py').read().split('# ---------- cockpit tones')[0])
def room(x,d=1.6,wet=.28,bright=5200,seed=5): # a hall, left and right a little different
    out=[]
    for ch in (0,1):
        n=int(d*SR); t=np.arange(n)/SR; r=np.random.default_rng(seed+ch); h=lp(r.standard_normal(n),bright)*np.exp(-t*5.2/d)*np.clip(t/.012,0,1); h/=np.sqrt((h**2).sum()); y=sg.fftconvolve(np.concatenate([x,np.zeros(n)]),h)[:len(x)+n]*wet; y[:len(x)]+=x; out.append(y)
    return np.stack(out,1)
def bar(f,d,hard=1.,soft=0.): # a struck metal bar: its overtones are not in tune with each other, and the high ones die first
    t=T(d); x=np.zeros(len(t))
    for k,(q,a,c) in enumerate(((1,1,3.2),(2.756,.42*hard,7.),(5.404,.20*hard,13.),(8.933,.10*hard,24.),(2.01,.10,5.))): x+=np.sin(2*np.pi*f*q*t+k)*a*np.exp(-t*c*(f/900)**.45)
    r=np.random.default_rng(int(f)); x+=bp(r.standard_normal(len(t)),2200,9000)*np.exp(-t*190)*.55*hard; e=np.clip(t/(.0012+soft),0,1); return x*e
def brass(f,d,a=.10,r=.5,bright=1.): # many slightly detuned horns whose brightness follows their loudness
    t=T(d); x=np.zeros(len(t)); env=np.clip(t/a,0,1)**1.2*np.exp(-np.clip(t-a,0,9)*.55)*np.clip((d-t)/r,0,1)
    for v,c in enumerate((-.0042,.0,.0036,-.0017)):
        ph=2*np.pi*f*(1+c)*t+.05*np.sin(2*np.pi*(4.6+v*.3)*t+v)
        for h in range(1,13): x+=np.sin(ph*h+v*h)/h**1.05*np.exp(-h*.34*(1.5-env*bright))
    return x*env/4
def drum(f,d,bite=.5): t=T(d); r=np.random.default_rng(int(f*9)); return np.sin(2*np.pi*(f*t+f*.35*(1-np.exp(-t*22))/22))*np.exp(-t*4.6)+lp(r.standard_normal(len(t)),900)*np.exp(-t*34)*bite
def at(x,s,n): y=np.zeros(n); i=int(s*SR); m=min(len(x),n-i); y[i:i+m]=x[:m]; return y
def mixd(d,*l): n=int(d*SR); return sum(at(x,s,n)*g for x,s,g in l)
N=lambda k:440*2**(k/12)
# a kill: a short low blow with a bright bar on top. The game plays it higher with every link of the chain
x=mixd(.9,(drum(92,.5,.8),0,.9),(bar(N(3),.9,.9),.004,.55),(bar(N(10),.9,.7),.055,.38)); save('kill',norm(fade(room(x,1.1,.22),.0008,.4),.8),'112k')
# a medal: two soft bars a fifth apart and a breath of shimmer
t=T(1.3); r=np.random.default_rng(3); sh=sum(np.sin(2*np.pi*f*t+k)*np.exp(-t*(3.4+k*.5))*np.clip(t/.05,0,1)*.05 for k,f in enumerate((N(22),N(27),N(34),N(39)))); x=mixd(1.3,(bar(N(10),1.3,.45,.002),0,.6),(bar(N(17),1.3,.4,.002),.085,.55),(sh,.06,1)); save('medal',norm(fade(room(x,1.5,.30),.001,.5),.62),'112k')
# a finished order: three steps up over a warm chord
x=mixd(1.7,*[(bar(N(k),1.3,.6,.001),s,.5) for k,s in ((5,0),(10,.10),(14,.20))],(brass(N(-19),1.5,.16,.8,.7),.16,.55),(brass(N(-12),1.5,.16,.8,.6),.16,.40),(brass(N(-8),1.5,.16,.8,.5),.16,.28)); save('order',norm(fade(room(x,1.5,.26),.001,.5),.72),'112k')
# a promotion: two drum blows, then horns open up
x=mixd(3.6,(drum(62,1.2,.9),0,1.1),(drum(62,1.2,.9),.34,1.2),*[(brass(N(k),1.0,.05,.3,.9),.34,g) for k,g in ((-24,.9),(-17,.7),(-12,.6))],*[(brass(N(k),2.5,.12,1.2,1.25),.82,g) for k,g in ((-24,1.1),(-17,.8),(-12,.8),(-8,.62),(-5,.55),(0,.40))],(drum(55,1.6,1.),.82,1.3),*[(bar(N(k),1.6,.5,.002),.84+i*.05,.20) for i,k in enumerate((12,16,19,24))]); save('rank',norm(fade(room(np.tanh(x*.8),2.2,.30),.001,1.1),.86),'128k')
# a part fitted: a ratchet, a clunk, a bar
c=T(.05); tk=lambda k:(bp(np.random.default_rng(k).standard_normal(len(c)),1400,6500)*np.exp(-c*210)+np.sin(2*np.pi*2100*c)*np.exp(-c*260)*.5); q=T(.35); cl=np.sin(2*np.pi*170*q)*np.exp(-q*30)+bp(np.random.default_rng(8).standard_normal(len(q)),500,2600)*np.exp(-q*70)*1.1
x=mixd(1.2,*[(tk(20+i),i*.048,.55) for i in range(5)],(cl,.27,1.1),(bar(N(7),.8,.6,.001),.30,.42),(bar(N(14),.8,.5,.001),.36,.25)); save('fit',norm(fade(room(x,.9,.18),.0008,.35),.75),'112k')
# somebody arrives: low horns that lean into it, no melody
x=mixd(2.6,(drum(48,1.4,1.2),0,1.2),(brass(N(-31),2.3,.05,1.3,1.5),0,1.2),(brass(N(-30),2.3,.35,1.2,1.2),.02,.5),(brass(N(-19),2.3,.07,1.3,1.2),0,.6),(drum(48,1.2,.8),.55,.6)); save('rival',norm(fade(room(np.tanh(small(x,mid=1.5)*1.1),2.0,.30,2600),.001,1.0),.86),'112k')
# numbers running up, and the last kill in slow motion
save('tick',norm(fade(bar(N(27),.05,.5)*np.exp(-T(.05)*70),.0006,.02),.4),'64k')
t=T(2.4); sw=shape(2.4,lambda t,f:band(f,60,1500*np.exp(-t*1.5)+120,2)*np.exp(-t*1.1),seed=77); x=np.tanh(small(mixd(2.4,(drum(40,2.2,.6),0,1.5),(sw/np.abs(sw).max(),0,.8),(brass(N(-36),2.3,.02,1.4,1.1),0,.7)),mid=1.3)*1.1); save('slow',norm(fade(room(x,2.2,.3,1800),.001,1.1),.85),'112k')
