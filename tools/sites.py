# x east, z south, metres. r: flattened radius. S: side of the detailed ground map.
SITES=[
 dict(id='marsa',name='PORT ALDER',type='city',team=0,x=-10900,z=4300,r=2500,S=5200,seed=3,ang=.06,cell=(0,0,2)),
 dict(id='salim',name='NORTHMERE',type='city',team=0,x=-12700,z=-15600,r=1900,S=5200,seed=9,ang=-.35,cell=(2,0,2)),
 dict(id='saqr',name='GREENFIELD AIR BASE',type='base',team=0,x=-9300,z=14300,r=2300,S=5000,seed=5,ang=.0,cell=(0,2,2)),
 dict(id='karn',name='KARN AIRFIELD',type='base',team=1,x=20800,z=13000,r=2300,S=5000,seed=6,ang=.0,cell=(2,2,1)),
 dict(id='forge',name='VARKA MUNITIONS PLANT',type='plant',team=1,x=11200,z=-5200,r=1250,S=2600,seed=12,ang=.3,cell=(3,2,1)),
 dict(id='depot',name='ZUBR MISSILE DEPOT',type='plant',team=1,x=15600,z=-25300,r=1150,S=2600,seed=17,ang=-.2,cell=(2,3,1)),
 dict(id='works',name='ORLOK HEAVY WORKS',type='plant',team=1,x=23500,z=22500,r=1200,S=2600,seed=21,ang=.12,cell=(3,3,1)),
]
# launcher and SAM positions: small level pads
PADS=[(2300,-1200),(9700,4100),(17300,-7600),(13800,14300),(6900,-17200),(20500,-17000),(24800,3000),(9000,24500),(4200,9800),(-1500,18500)]
SUN=(-.80,.335,.46)
# hand-placed water. Fjords are arms of the sea between mountain walls; rivers run downhill along the list.
FJORDS=[([(-25000,-24200),(-16500,-24800),(-11500,-22600),(-6500,-24300),(-1800,-22300),(2600,-24600),(6200,-23200)],620),([(-25000,24600),(-15500,23600),(-10500,25600),(-5500,23300),(-600,24900)],680)]
RIVER=[(-250,2350),(-1500,2500),(-3300,1700),(-5600,3300),(-7600,2600),(-8900,3500),(-10300,3350),(-11600,3900),(-13000,3500),(-14600,4600),(-16500,4300),(-19500,4600)]
