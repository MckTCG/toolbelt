#!/usr/bin/env python3
"""Stage 78 M7 main-set images plus 113/078 from documented Japanese gallery.
Do not modify live TEMP catalogue or overwrite existing artwork.
"""
from __future__ import annotations
import hashlib, io, json, time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "public/card-images/m7-official"
NUMBERS = [*range(1, 79), 113]
BASE = "https://www.monzaptcg.com/assets/releases/aura-seeker/cards/{:03d}.jpg"

def fetch(n):
    url = BASE.format(n)
    last = None
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent":"MckTCG-Artwork-Audit/1.0"}),timeout=35) as resp:
                kind=resp.headers.get("Content-Type","").lower()
                data=resp.read(6_000_001)
            if len(data)>6_000_000 or len(data)<8_000 or ("image/" not in kind and not data.startswith(b"\xff\xd8")):
                raise ValueError("Unexpected response size/type")
            with Image.open(io.BytesIO(data)) as im: im.verify()
            with Image.open(io.BytesIO(data)) as im: width,height,fmt=*im.size,im.format
            if fmt!="JPEG" or width<350 or height<480 or not 0.6<width/height<0.85:
                raise ValueError(f"Invalid card image: {fmt} {width}x{height}")
            return data, dict(number=f"{n:03d}",set_code="M7",language="ja",url=url,
                width=width,height=height,sha256=hashlib.sha256(data).hexdigest(),
                bytes=len(data),review="PENDING visual identity and render verification")
        except (HTTPError,URLError,TimeoutError,ValueError,OSError) as exc:
            last=exc
            if attempt<2: time.sleep(1+2*attempt)
    raise RuntimeError(f"{n:03d}: {last}")

def main():
    DEST.mkdir(parents=True,exist_ok=True)
    records,errors=[],[]
    for n in NUMBERS:
        try:
            data,row=fetch(n)
            path=DEST/f"{n:03d}.jpg"
            if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest()!=row["sha256"]:
                raise ValueError("Existing staged image differs; refusing overwrite")
            if not path.exists(): path.write_bytes(data)
            row["file"]=f"public/card-images/m7-official/{n:03d}.jpg"
            records.append(row)
            print(f'OK {n:03d}: {row["width"]}x{row["height"]}, {row["bytes"]} bytes')
        except Exception as exc:
            errors.append(dict(number=n,error=str(exc)))
            print(f"FAIL {n:03d}: {exc}")
    if len(set(r["sha256"] for r in records))!=len(records):
        errors.append(dict(error="Duplicate images detected: possible placeholders"))
    manifest=dict(schema="tcg-lab-m7-image-staging-v1",source="MonZap Japanese artwork gallery",
        expected=79,downloaded=len(records),errors=errors,cards=records,
        status="NOT APPROVED: identity/image QA and Toolbelt tests pending")
    (DEST/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
    if errors or len(records)!=79: raise SystemExit(f"INCOMPLETE {len(records)}/79; live catalogue unchanged")
    print("STAGED 79/79; still requires visual and cross-tool testing")

if __name__=="__main__": main()
