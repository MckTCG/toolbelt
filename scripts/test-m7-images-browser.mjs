#!/usr/bin/env node
// Browser-level check of every real Japanese M7 asset used by the preview adapter.
// This intentionally does not claim visual card-ID verification by a human.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','public');
const srv=http.createServer((req,res)=>{
  try{
    const pathname=new URL(req.url,'http://local.test').pathname;
    const target=path.resolve(ROOT,'.'+decodeURIComponent(pathname));
    if(target!==ROOT&&!target.startsWith(ROOT+path.sep)){res.writeHead(403);res.end();return}
    if(!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);res.end();return}
    const ext=path.extname(target).toLowerCase();
    const ct=ext==='.jpg'?'image/jpeg':ext==='.json'?'application/json':ext==='.mjs'?'text/javascript':'text/html';
    res.setHeader('Content-Type',ct);
    fs.createReadStream(target).pipe(res);
  }catch(e){res.writeHead(500);res.end(String(e))}
});
await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+srv.address().port;
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1200,height:800}});
 await page.goto(base+'/deck-builder.html',{waitUntil:'domcontentloaded'});
 const result=await page.evaluate(async()=>{
   const [{parseCentralTemp},{previewEntity}]=await Promise.all([
     import('/temp-central-core.mjs'),import('/preview-printing-core.mjs')]);
   const raw=await(await fetch('/data/temp-catalog-v1.json')).json();
   const records=parseCentralTemp(raw).cards;
   const images=records.flatMap(r=>previewEntity(r).printings.filter(p=>p.set_code==='M7'));
   const failures=[],rendered=[];
   await Promise.all(images.map(p=>new Promise(resolve=>{
     const el=new Image();el.alt=p.card_number;
     el.onload=()=>{if(el.naturalWidth<350||el.naturalHeight<480)failures.push(p.card_number+': too small');
       else rendered.push({number:p.card_number,width:el.naturalWidth,height:el.naturalHeight});resolve()};
     el.onerror=()=>{failures.push(p.card_number+': image load error');resolve()};
     const u=new URL(p.image_url);el.src=window.location.origin+u.pathname;
     document.body.appendChild(el);
   })));
   return {count:images.length,failures,rendered:rendered.length,
     duplicatePrintingIds:new Set(images.map(x=>x.printing_id)).size!==images.length,
     sample:images.filter(x=>['001','057','079','114'].includes(x.card_number)).map(x=>({number:x.card_number,id:x.printing_id}))};
 });
 if(result.count!==114||result.failures.length||result.duplicatePrintingIds||result.rendered!==114)
   throw Error('M7 browser image validation failed: '+JSON.stringify(result));
 console.log('PASS 114/114 actual Japanese M7 images decoded in Chromium with exact printing IDs '+JSON.stringify(result.sample));
}finally{await browser.close();await new Promise(resolve=>srv.close(resolve))}
