import sys,os,json
from PIL import Image
art=sys.argv[1]; out=sys.argv[2]
idx={};blob=bytearray()
for root,_,fs in os.walk(art):
  for f in fs:
    if not f.endswith('.png'): continue
    p=os.path.join(root,f); k=os.path.relpath(p,art)[:-4]
    im=Image.open(p).convert('RGBA'); b=im.tobytes()
    idx[k]=[len(blob),im.width,im.height]; blob+=b
open(out+'.bin','wb').write(blob); json.dump(idx,open(out+'.json','w'))
print(len(idx))
