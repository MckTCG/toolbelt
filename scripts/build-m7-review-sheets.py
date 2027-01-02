#!/usr/bin/env python3
"""Build human-review contact sheets for all 114 staged Japanese M7 cards."""
import json, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parents[1]
cat=json.loads((ROOT/'public/data/temp-catalog-v1.json').read_text())
by_num={}
for card in cat['cards']:
    for alias in card.get('printingAliases',[]):
        if alias['setCode']=='M7':
            by_num[int(alias['number'])]=card['name']
out=ROOT/'review-artifacts/m7'
out.mkdir(parents=True,exist_ok=True)
w,h=185,285
cols,rows=6,5
for page in range(math.ceil(114/(cols*rows))):
    sheet=Image.new('RGB',(cols*w,rows*h),'#f4f4f4')
    draw=ImageDraw.Draw(sheet)
    for i in range(cols*rows):
        n=page*cols*rows+i+1
        if n>114:break
        f=ROOT/'public/card-images'/('m7-official' if n<79 else 'm7-secret-stage')/f'{n:03d}.jpg'
        with Image.open(f) as im: im=im.convert('RGB');im.thumbnail((167,234))
        x=(i%cols)*w+(w-im.width)//2;y=(i//cols)*h+6
        sheet.paste(im,(x,y))
        name=by_num[n][:23]
        draw.text(((i%cols)*w+8,(i//cols)*h+244),f'M7 {n:03d} {name}',fill='#111111')
    p=out/f'm7-contact-sheet-{page+1:02d}.jpg'
    sheet.save(p,quality=88)
    print(p.relative_to(ROOT))
print('Contact sheets are human-review aids, not proof of correct artwork.')
