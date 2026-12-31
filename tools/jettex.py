# Colour and surface maps of the light jet models, in the graphics chip's own format (a quarter to an eighth of the memory), plus small ordinary pictures for machines without it.
import sys,cv2; sys.path.insert(0,sys.path[0]); from etc import pack
src,out=sys.argv[1],sys.argv[2]
for id in sys.argv[3].split(','):
    for k,f,s in (('c','albedo',2048),('o','orm',1024)):
        im=cv2.cvtColor(cv2.imread(f'{src}/{id}.{f}.png')[...,:3],cv2.COLOR_BGR2RGB); im=cv2.resize(im,(s,s),interpolation=cv2.INTER_AREA); pack(im,f'{out}/{id}.{k}.etc'); cv2.imwrite(f'{out}/{id}.{k}.webp',cv2.cvtColor(cv2.resize(im,(s//2,s//2),interpolation=cv2.INTER_AREA),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_WEBP_QUALITY,82])
