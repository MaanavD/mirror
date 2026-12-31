# python3 sheet.py out.png dir t t t ... : nib above, live below
import sys
from PIL import Image
out,d,ts=sys.argv[1],sys.argv[2],sys.argv[3:]
w,h=(400,711)
W=Image.new('RGB',(len(ts)*(w//1+6),2*(h+6)),(60,60,60))
for i,t in enumerate(ts):
  for j,k in enumerate(('nib','live')): W.paste(Image.open(f'{d}/{k}{t}.png').convert('RGB').crop((0,0,1080,1920)).resize((w,h)),(i*(w+6),j*(h+6)))
W.save(out)
