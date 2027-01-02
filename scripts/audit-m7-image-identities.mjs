#!/usr/bin/env node
// Review-only image source audit. Never approves artwork or alters card catalogue.
// Fail closed if any expected M7 number is missing, mismapped, duplicated or untracked.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import crypto from 'node:crypto';
const root=new URL('../',import.meta.url);
const json=p=>JSON.parse(fs.readFileSync(new URL(p,root),'utf8'));
const catalogue=json('public/data/temp-catalog-v1.json');
const base=json('public/card-images/m7-official/manifest.json');
const secret=json('public/card-images/m7-secret-stage/manifest.json');
const byNumber=new Map();
const issues=[],warnings=[],report=[];
const first=t=>String(t||'').normalize('NFKC').replace(/[^a-z0-9]+/ig,' ').trim().toLowerCase();
const norm=n=>String(Number(n)).padStart(3,'0');
for(const c of catalogue.cards){
 for(const alias of c.printingAliases||[]){
  if(alias.setCode!=='M7')continue;
  const n=norm(alias.number);
  if(byNumber.has(n))issues.push('Duplicate M7 alias '+n);
  byNumber.set(n,c);
 }
}
assert.equal(byNumber.size,114,'Catalogue does not contain 114 M7 aliases');
const staged=new Map();
for(const [manifest,kind] of [[base,'main-gallery'],[secret,'secret-gallery']]){
 for(const x of manifest.cards){
  const n=norm(x.number);
  const file=new URL(x.file,root);
  if(!fs.existsSync(file)){issues.push('Missing asset '+n+' '+x.file);continue}
  const data=fs.readFileSync(file),hash=crypto.createHash('sha256').update(data).digest('hex');
  if(hash!==x.sha256)issues.push('Image hash does not match manifest '+n);
  if(data.length!==x.bytes)issues.push('Image file size differs from manifest '+n);
  if(!x.source_image_url&&!x.url)issues.push('Missing source URL '+n);
  if(staged.has(n)){warnings.push('Overlapping gallery source for '+n+'; priority secret-gallery for secret number');}
  if(kind==='secret-gallery'||!staged.has(n))staged.set(n,{...x,kind});
 }
}
if(byNumber.size!==staged.size)issues.push('Alias/image number count mismatch: '+byNumber.size+' vs '+staged.size);
for(let n=1;n<=114;n++){
 const num=norm(n),c=byNumber.get(num),img=staged.get(num);
 if(!c||!img){issues.push('Missing mapped card or image '+num);continue}
 if(n<=78&&img.kind!=='main-gallery')issues.push('Main set sourced incorrectly '+num);
 if(n>=79&&img.kind!=='secret-gallery')issues.push('Secret set sourced incorrectly '+num);
 const name=first(c.name),label=first(img.alt||img.name||'');
 // The source's alt text supplies name + exact number. Whitelisted naming variants reviewed explicitly.
 const exceptions={
  '100':'Bond Sash vs Bonding Sash',
  '101':"Korrina's Full Force vs Korrina's Seriousness",
  '104':'Fight Arena vs Fighting Arena',
  '112':"Korrina's Full Force vs Korrina's Seriousness",
 };
 const exact=label.includes(name);
 let outcome='number-and-label-match';
 if(!exact){
  if(exceptions[num]){outcome='named-translation-discrepancy';warnings.push(num+': '+exceptions[num]);}
  else if(img.kind==='main-gallery'){outcome='number-only; gallery does not provide per-image label';warnings.push(num+': identity supported by URL number only (visual check required)');}
  else {outcome='unresolved-label-mismatch';issues.push(num+': catalogue '+c.name+' vs source label '+(img.alt||img.name));}
 }
 report.push({m7_number:num,temp_id:c.id,catalogue_name:c.name,source_label:img.alt||img.name||'',file:img.file,
  sha256:img.sha256,source_image_url:img.source_image_url||img.url,
  mapping_result:outcome,visual_review:'PENDING',tool_display_review:'PENDING'});
}
const out={schema:'tcg-lab-m7-image-identity-audit-v1',created_from:'review-branch snapshots',
 expected:114,mapped:report.length,errors:issues,warnings,main_downloaded:base.downloaded,
 secret_downloaded:secret.downloaded,artwork_verified:false,tool_display_verified:false,
 note:'File hashes, source labels, and alias numbers only. Actual artwork identity and rendering require visual/browser QA.',cards:report};
fs.writeFileSync(new URL('public/data/m7-image-identity-audit.json',root),JSON.stringify(out,null,2)+'\n');
console.log('M7 REVIEW '+JSON.stringify({mapped:report.length,errors:issues.length,warnings:warnings.length,
 numberAndLabelMatch:report.filter(x=>x.mapping_result==='number-and-label-match').length,
 discrepancies:report.filter(x=>x.mapping_result==='named-translation-discrepancy').map(x=>x.m7_number)}));
if(issues.length){console.error(issues.slice(0,20));process.exitCode=1}
