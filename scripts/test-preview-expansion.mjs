import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseCentralTemp,mergeTempStores} from '../public/temp-central-core.mjs';
import {previewEntity,matchesPrinting} from '../public/preview-printing-core.mjs';
import {parseTextDeck,makePayload,deckChecks,sanitizePayload} from '../public/deck-core.mjs';
import {parseViewerDeck} from '../public/deck-viewer-import.mjs';
import {combineCatalog,loadDeckDocument,imageCandidates} from '../public/proxy-import-core.mjs';
import {expandRows,deckMetrics} from '../public/opening-hand-core.mjs';
const raw=JSON.parse(fs.readFileSync(new URL('../public/data/temp-catalog-v1.json',import.meta.url),'utf8'));
const central=parseCentralTemp(raw);
const flo=central.cards.filter(c=>c.setCode==='TMPFLO');
const jps=central.cards.flatMap(c=>c.printingAliases.filter(a=>a.setCode==='M7').map(a=>Number(a.number)));
assert.deepEqual(flo.map(c=>Number(c.number)).sort((a,b)=>a-b),Array.from({length:115},(_,i)=>i+1));
assert.deepEqual(jps.sort((a,b)=>a-b),Array.from({length:114},(_,i)=>i+1));
assert.equal(flo.filter(c=>c.printingAliases.some(a=>a.status==='confirmed-preview')).length,6);
const master=JSON.parse(fs.readFileSync(new URL('../public/card-db.html',import.meta.url),'utf8').match(/<script id="catalog" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const {view}=mergeTempStores({tempSets:[],tempCards:[]},central);
const {cards}=combineCatalog(master,view);
for(const c of flo){
 const projected=previewEntity(c),p=projected.printings.find(p=>p.printing_id===c.id+':printing');
 assert(p,'Stable legacy TEMP printing retained');
 assert.equal(projected.temp,true);assert.equal(p.printing_id,c.id+':printing');assert.equal(projected.combined_text,c.textEN);
 assert.equal(c.status,'provisional');assert.equal(c.category==='Pokémon'?['Basic','Stage 1','Stage 2'].includes(c.stage):!!c.stage,true);
 // Every alias must round-trip through EACH text deck import path.
 for(const a of c.printingAliases){
  const line='1 '+c.name+' '+a.setCode+' '+Number(a.number);
  const selected=projected.printings.find(p=>matchesPrinting(p,a.setCode,a.number));
  assert(selected,'Alias resolves '+line);
  if(a.setCode==='M7'){
   const num=String(a.number).padStart(3,'0');
   assert.equal(selected.set_code,'M7',line);
   assert.equal(selected.card_number,num,line);
   assert(selected.image_url.endsWith('/'+num+'.jpg'),line);
   assert.equal(selected.image_url,c.m7Artwork[num],line);
   assert(imageCandidates(selected).length>0,'Japanese card has real indexed art '+line);
  }
  assert.equal(parseTextDeck(line,cards)[0].entityId,c.id,line);
  const viewer=parseViewerDeck(line,cards);
  assert.equal(viewer.rows[0].entityId,c.id,line);assert(viewer.rows[0].snapshot.temp,line);
  assert.equal(loadDeckDocument(line,cards)[0].entityId,c.id,line);
 }
 if(!c.image)assert.deepEqual(imageCandidates(p),[], 'No invented artwork '+c.name);
}
const legacy=central.cards.filter(c=>c.setCode==='TMPFLOLEAK');
assert.equal(legacy.length,2);assert(legacy.every(c=>c.image&&!c.printingAliases.length));
assert.equal(parseViewerDeck("1 Mega Absol Z ex FLO 110",cards).rows[0].snapshot.importFallback,true);
assert.equal(parseViewerDeck("1 Mega Absol Z ex FLO 110",cards).rows[0].snapshot.temp,true);
assert.equal(parseTextDeck('1 Mega Absol Z ex FLO 109',cards)[0].entityId,flo.find(c=>Number(c.number)===109).id);
assert.throws(()=>parseTextDeck('1 Mega Absol Z ex FLO 110',cards),/Not found/);
assert.throws(()=>parseCentralTemp({...raw,cards:[...raw.cards,{...raw.cards[0],id:'temp:duplicate-alias',number:'999'}]}),/Duplicate TEMP alias/);
const basic=cards.find(c=>c.entity_id===flo[0].id);
const energy=cards.find(c=>c.basic_energy_type==='Grass');
const row=(c,qty)=>({...c,qty,image:c.printings[0].image_url,printing_id:c.printings[0].printing_id,set_code:c.printings[0].set_code,card_number:c.printings[0].card_number});
const rows=[row(basic,4),row(energy,56)];
assert(deckChecks(rows,60,'practice').ready);assert(!deckChecks(rows,60,'standard').ready);
assert.equal(deckMetrics(expandRows(rows)).basics,4);
const payload=makePayload({id:'preview',name:'Preview',size:60,mode:'practice'},rows,'https://example.test','full');
assert.equal(payload.cards[0].temp,true);assert.equal(payload.cards[0].stage,'Basic');assert.match(payload.cards[0].image,/\/card-images\/m7-official\/001\.jpg$/);
assert.equal(sanitizePayload(payload).rows[0].entityId,basic.entity_id);
console.log('PASS: 115 projected FLO records, all 114 JP aliases with exact artwork URLs, cross-module imports, stable original printing IDs, distinct English/Japanese printings, practice-only legality and opening-hand handoff.');
