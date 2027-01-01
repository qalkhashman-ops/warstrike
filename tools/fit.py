# Works out lift (clA) and drag from lift (ki) for every jet, so that the game's flight model reaches the given sustained turn rate at sea level with full burner. Prints the result; the numbers go into js/aircraft/ by hand.
import re,math,json
import os; R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','js','aircraft')+'/'
# id: lift at 250 m/s and full angle (m/s2), g limit, sustained target deg/s
T={'f22':(190,9,23.5),'su57':(186,9,22),'su35':(176,9,21),'ngf':(200,9.5,24.5),'typhoon':(192,9,22.3),'f15ex':(132,9,16.2),'f18':(165,7.6,17.5),'f35':(132,9,16.5),'j20':(152,9,18.2),'j36':(182,9,22),'sr72':(168,9,19.5),'a10':(162,7.3,12.6),'b1b':(74,3.2,5),'f117':(100,6,7.2),'ucav':(215,11,25)}
H=1.6; S=lambda a,b,x:(lambda t:t*t*(3-2*t))(min(1,max(0,(x-a)/(b-a))))
def wave(V,pk,vmax):
    M=V/340; l=lambda a,b,t:a+(b-a)*t; return l(l(.6,pk,S(.88,1.05,M)),1,S(1.2,vmax/340,M))
out={}
for id,(L,g,sus) in T.items():
    s=open(R+id+'.js').read(); f=lambda k:float(re.search(r'\b'+k+r': ([\d.]+)',s)[1]); ab,vmax,vmil,aM=f('ab'),f('vmax'),f('vmil'),f('aMax'); noab='noAB: true' in s; th=ab; cd0=ab/(vmax/250)**2; mil=ab*(f('dry') if 'dry:' in s else .92 if noab else .6); pk=min(1.95,max(1,mil/(cd0*(vmil/250)**2)))
    if noab: th=mil
    def best(ki):
        b=(0,0,0)
        for V in range(70,400,2):
            x=(V/250)**2; av=th-cd0*wave(V,pk,vmax)*x
            if av<=0: continue
            lo,hi=0,min(g,L*x/9.81)
            def dr(n): return ki*.6*n*n/max(x,.14)*(1+H*S(.7,1,n*9.81/(L*x)))
            if dr(hi)>av:
                a,c=lo,hi
                for _ in range(40):
                    m=(a+c)/2
                    if dr(m)>av: c=m
                    else: a=m
                n=a
            else: n=hi
            if n>1:
                w=9.81*math.sqrt(n*n-1)/V*57.3
                if w>b[0]: b=(w,V,n)
        return b
    a,c=.01,3
    for _ in range(40):
        m=(a+c)/2
        if best(m)[0]>sus: a=m
        else: c=m
    ki=m; b=best(ki); Vc=250*math.sqrt(g*9.81/L); inst=g*9.81/Vc*57.3; vs=250*math.sqrt(9.81/L)
    # hold the stick fully back from cruise: speed after t seconds and how far round
    V=f('cruise'); tot=0; log=[]
    for i in range(1,1501):
        x=(V/250)**2; n=min(g,L*x/9.81*.96); d=ki*.6*n*n/max(x,.14)*(1+H*S(.7,1,n*9.81/(L*x)))+cd0*wave(V,pk,vmax)*x; V=max(V+(th-d)*.02,40); tot+=n*9.81/V*57.3*.02
        if i%100==0: log.append('%d/%d'%(V,tot))
    print('%-8s ki %.3f clA %.0f | sustained %.1f at %d m/s %.1fg | peak %.1f at %d | stall %d | pull from cruise: %s'%(id,ki,L/aM,*b,inst,Vc,vs,' '.join(log[:12]))); out[id]=(round(ki,3),round(L/aM))
