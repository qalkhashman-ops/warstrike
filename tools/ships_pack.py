# tools/ships.py makes the pictures, this packs them for the graphics chip: python3 tools/ships_pack.py SRC models
import sys,cv2; sys.path.insert(0,sys.path[0]); from etc import pack
src,out=sys.argv[1:3]
for k,s,w in (('c',4096,2048),('n',2048,1024)):
    im=cv2.cvtColor(cv2.imread(f'{src}/ships.{k}.png'),cv2.COLOR_BGR2RGB); im=im if im.shape[0]==s else cv2.resize(im,(s,s),interpolation=cv2.INTER_AREA); pack(im,f'{out}/ships.{k}.etc'); cv2.imwrite(f'{out}/ships.{k}.webp',cv2.cvtColor(cv2.resize(im,(w,w),interpolation=cv2.INTER_AREA),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_WEBP_QUALITY,86])
