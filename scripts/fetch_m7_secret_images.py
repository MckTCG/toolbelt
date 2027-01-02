#!/usr/bin/env python3
"""Stage M7 Japanese secret printings 079-114 from individually labelled image URLs.

Never overwrite original M7 files or publish a catalogue. Requires photo QA.
"""
from __future__ import annotations
import hashlib, io, json, re, time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import Request, urlopen
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/"public/card-images/m7-secret-stage"
SOURCES=[
 "https://imperiumgrading.com/blog/aura-seeker-card-list/",
 "https://www.gdgames.com.au/blogs/news/aura-seeker-japanese-card-list",
]
EXPECTED={
79:"Bellsprout",80:"Ninetales",81:"Blastoise",82:"Buizel",83:"Oranguru",84:"Hatterene",
85:"Riolu",86:"Hawlucha",87:"Falinks",88:"Glimmet",89:"Persian",90:"Regigigas",
91:"Sceptile ex",92:"Floatzel ex",93:"Mega Absol Z ex",94:"Sigilyph ex",
95:"Mega Glimmora ex",96:"Mega Lucario Z ex",97:"Togedemaru ex",98:"Mega Garchomp Z ex",
99:"Pokegear 3.0",100:"Bonding Sash",101:"Korrina",102:"Crasher Wake",103:"Reporter",
104:"Fight Arena",105:"Telepathic Psychic Energy",106:"Shadowy Darkness Energy",
107:"Magnetic Metal Energy",108:"Mega Absol Z ex",109:"Sigilyph ex",
110:"Mega Lucario Z ex",111:"Mega Garchomp Z ex",112:"Korrina",
113:"Crasher Wake",114:"Mega Lucario Z ex",
}
class ImgParser(HTMLParser):
 def __init__(self):
  super().__init__();self.images=[]
 def handle_starttag(self,tag,attrs):
  if tag!="img":return
  a=dict(attrs)
  alt=a.get("alt","")
  m=re.search(r"(?<![0-9])(0(?:7[9]|8[0-9]|9[0-9])|1(?:0[0-9]|1[0-4]))/078(?![0-9])",alt)
  if not m:return
  n=int(m.group(1))
  urls=[a.get(k,"") for k in ("data-src","src","data-original")]
  if a.get("srcset"):
   urls += [v.strip().split()[0] for v in a["srcset"].split(",")[-2:]]
  for u in urls:
   if u.startswith(("http","/")) and not u.startswith("data:"):
    self.images.append((n,alt,u));break

def get(url):
 with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0 (compatible; TCGToolbeltArtworkQA/1.0)"}),timeout=45) as r:
  return r.read(8_000_001)

def main():
 DEST.mkdir(parents=True,exist_ok=True)
 candidates={n:[] for n in EXPECTED}
 errors=[];sources=[]
 for page in SOURCES:
  try:
   html=get(page).decode("utf-8","replace")
   parser=ImgParser();parser.feed(html)
   for n,alt,url in parser.images:
    candidates[n].append((alt,urljoin(page,url),page))
   sources.append({"page":page,"matches":len(parser.images)})
   print(f'SOURCE {page}: {len(parser.images)} matches')
  except Exception as exc:
   sources.append({"page":page,"error":str(exc)})
   print("SOURCE ERROR",page,exc)
 manifest=[]
 for n,expected in EXPECTED.items():
  successes=[]
  for alt,url,page in candidates[n]:
   try:
    data=get(url)
    if len(data)<20000 or len(data)>8_000_000:raise ValueError("Implausible image byte size")
    with Image.open(io.BytesIO(data)) as im:
     im.load();width,height=im.size;fmt=im.format
     if im.mode not in ("RGB","RGBA"): im=im.convert("RGB")
     output=io.BytesIO();im.convert("RGB").save(output,"JPEG",quality=94,optimize=True)
     jpeg=output.getvalue()
    if width<390 or height<500 or not 0.60<width/height<0.85:
     raise ValueError(f"Implausible card dimensions: {width}x{height}")
    if expected.lower().split()[0] not in alt.lower():
     # Name comparisons for irregular English transliterations are reviewed separately.
     if n not in (99,100,101,102,104,106,107,112,113):
      raise ValueError(f"Card identity mismatch: expected {expected}, alt {alt}")
    successes.append((jpeg,dict(number=f"{n:03d}",name=expected,alt=alt,
       language="ja",set_code="M7",source_page=page,source_image_url=url,
       original_dimensions=[width,height],sha256=hashlib.sha256(jpeg).hexdigest(),
       bytes=len(jpeg),quality="photo/scan status unverified",review="PENDING visual card-identity QA")))
    break
   except Exception as exc:print(f'  TRY {n:03d} {url}: {exc}')
  if not successes:
   errors.append({"number":f"{n:03d}","reason":"No verifiable labelled image retrieved","sources":len(candidates[n])})
   continue
  data,row=successes[0]
  file=DEST/f"{n:03d}.jpg"
  if file.exists() and file.read_bytes()!=data:
   errors.append({"number":f"{n:03d}","reason":"Existing file differs; refusing overwrite"})
   continue
  if not file.exists():file.write_bytes(data)
  row["file"]=str(file.relative_to(ROOT))
  manifest.append(row)
  print(f'OK {n:03d} {row["original_dimensions"]}: {row["name"]}')
 hashes=[x["sha256"] for x in manifest]
 if len(hashes)!=len(set(hashes)):errors.append({"reason":"Duplicate image hashes"})
 report=dict(schema="tcg-lab-m7-secret-staging-v1",expected=36,downloaded=len(manifest),
    sources=sources,errors=errors,cards=manifest,status="UNAPPROVED staging; visual image and proxy QA required")
 (DEST/"manifest.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
 if errors or len(manifest)!=36:raise SystemExit(f"INCOMPLETE {len(manifest)}/36; see staging manifest")
 print("STAGED 36 secret printings; main gallery 113 is separately staged too. Not approved.")
if __name__=="__main__": main()
