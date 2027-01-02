import {previewEntity} from './preview-printing-core.mjs';
import {normalizeName,safeURL,baseStage,isBasicEnergy,deckChecks,makePayload,payloadURL,parseTextDeck,mergeLines,sanitizePayload} from './deck-core.mjs';
import {indexedArt,localArtworkFor} from './card-art-resolver.mjs';
import {loadCentralTemp,mergeTempStores} from './temp-central-core.mjs';
const $=id=>document.getElementById(id),DB_KEY='tcg-lab-card-db-v0.1',LIB_KEY='tcg-lab-decks-v1',DRAFT_KEY='tcg-lab-deck-builder-draft-v1',SIM_URL='https://prerelease-lab.pages.dev/simulator.html';
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const fresh=()=>({id:uid(),name:'Untitled deck',size:60,mode:'practice',rows:[],updatedAt:new Date().toISOString()});
let cards=[],cardMap=new Map(),sets=[],dbStore={},standard=null,library=[],deck=fresh(),dirty=true,undo=[],redo=[],visible=60,preview=null,toastTimer,localArt=new Map();
let centralTempCatalog=null;
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),5500)}
function readJSON(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
function rememberDraft(){try{localStorage.setItem(DRAFT_KEY,JSON.stringify({deck,dirty}));return true}catch{toast('Draft could not be saved in this browser. Export JSON to keep your work.');return false}}
function persistLibrary(){try{localStorage.setItem(LIB_KEY,JSON.stringify({format:'tcg-lab-deck-library-v1',decks:library}));return true}catch{toast('Saved decks could not be stored. Export a JSON backup before closing.');return false}}
function validDeck(d){return d&&typeof d.id==='string'&&typeof d.name==='string'&&[40,60].includes(d.size)&&Array.isArray(d.rows)&&d.rows.length<=300&&d.rows.every(r=>typeof r.entityId==='string'&&typeof r.printingId==='string'&&Number.isInteger(r.qty)&&r.qty>0&&r.qty<=100)}
function restoreLibrary(){const l=readJSON(LIB_KEY,{});library=Array.isArray(l.decks)?l.decks.filter(validDeck):[];const saved=readJSON(DRAFT_KEY,null);if(validDeck(saved?.deck)){deck=saved.deck;dirty=saved.dirty!==false}}
function imageFallbacks(p){
 const code=String(p.set_code||'').toUpperCase(),num=String(p.card_number||'').padStart(3,'0');
 if(!code||code.startsWith('TMP')||num==='?')return [];
 return ['https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/','https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/'].map(base=>base+code+'/'+code+'_'+num+'_R_EN.png');
}
function imageHTML(src,alt,attrs='',fallbacks=[]){return `<img src="${esc(safeURL(src))}" alt="${esc(alt)}" data-fallbacks="${esc(JSON.stringify(fallbacks.map(safeURL).filter(Boolean)))}" ${attrs}>`}
function advanceImage(img){let candidates=[];try{candidates=JSON.parse(img.dataset.fallbacks||'[]')}catch{}const next=candidates.shift();img.dataset.fallbacks=JSON.stringify(candidates);if(next)img.src=next}
document.addEventListener('error',e=>{if(e.target.tagName==='IMG')advanceImage(e.target)},true);
function tempEntity(r){return previewEntity(r,localArtworkFor(localArt,r.id+':printing'))}
function tags(c){return (dbStore.tags?.[c.entity_id]||[]).filter(t=>t.status==='approved')}
function integrateCatalog(){
 const browserStore=readJSON(DB_KEY,{});
 dbStore=centralTempCatalog?mergeTempStores(browserStore,centralTempCatalog).view:browserStore;const tempCards=(Array.isArray(dbStore.tempCards)?dbStore.tempCards:[]).filter(r=>r&&r.setCode!=='TMPDELTAREIGN'&&typeof r.id==='string'&&typeof r.name==='string'&&Array.isArray(dbStore.tempSets)&&dbStore.tempSets.some(s=>s.code===r.setCode)).map(tempEntity);
 cards=[...standard.entities.map(c=>({...c,printings:c.printings.map(p=>({...p,image_url:localArtworkFor(localArt,p.printing_id)||p.image_url,image_fallbacks:imageFallbacks(p)}))})),...tempCards];cardMap=new Map(cards.map(c=>[c.entity_id,c]));
 sets=[...standard.sets.map(s=>({code:s.set_code,name:s.name})),...(dbStore.tempSets||[]).filter(s=>s.code!=='TMPDELTAREIGN').map(s=>({code:s.code,name:'TEMP — '+s.name}))];
 if(tempCards.some(c=>c.printings.some(p=>p.set_code==='M7'))&&!sets.some(s=>s.code==='M7'))sets.push({code:'M7',name:'Aura Seeker — Japanese printings (provisional)'});
 const setVal=$('setFilter').value,typeVal=$('typeFilter').value,tagVal=$('tagFilter').value;
 $('setFilter').innerHTML='<option value="">All Standard + TEMP</option>'+sets.map(s=>`<option value="${esc(s.code)}">${esc(s.name)} (${esc(s.code)})</option>`).join('');if(sets.some(s=>s.code===setVal))$('setFilter').value=setVal;
 const types=[...new Set(cards.flatMap(c=>String(c.pokemon_types||'').split(/[|,]/).map(x=>x.trim()).filter(Boolean)))].sort();$('typeFilter').innerHTML='<option value="">All types</option>'+types.map(t=>`<option>${esc(t)}</option>`).join('');if(types.includes(typeVal))$('typeFilter').value=typeVal;
 const labels=[...new Set(cards.flatMap(c=>tags(c).map(t=>t.label)))].sort();$('tagFilter').innerHTML='<option value="">Any approved tag</option>'+labels.map(t=>`<option>${esc(t)}</option>`).join('');if(labels.includes(tagVal))$('tagFilter').value=tagVal;
 $('catalogStatus').textContent=`${standard.entities.length.toLocaleString()} Standard records · ${tempCards.length} TEMP cards (central catalogue + browser drafts)`+(tempCards.length?'':' · Open Card DB to create or load TEMP sets.');
 renderResults();renderDeck();
}
async function loadCatalog(){
 $('refreshCatalog').disabled=true;
 try{
  const response=await fetch('./card-db.html',{cache:'no-cache'});if(!response.ok)throw Error('Card DB request failed ('+response.status+').');
  const doc=new DOMParser().parseFromString(await response.text(),'text/html'),node=doc.querySelector('script#catalog[type="application/json"]');if(!node)throw Error('Card DB catalogue was not found.');
  standard=JSON.parse(node.textContent);if(!Array.isArray(standard.entities))throw Error('Unsupported Card DB catalogue.');
  // Optional same-origin verified image registry; a failed fetch does not break the catalogue.
  try{
   const artResponse=await fetch('./data/card-art-manifest.json',{cache:'no-cache'});
   if(artResponse.ok)localArt=indexedArt(await artResponse.json());
  }catch{localArt=new Map();}
  try{centralTempCatalog=await loadCentralTemp();}
  catch(error){centralTempCatalog=null;console.warn('Central TEMP catalogue unavailable; using local TEMP only:',error.message)}
  integrateCatalog();$('loadError').classList.add('hidden');
 }catch(error){$('loadError').textContent='Could not load Card DB: '+error.message+' Your saved decks are still available. Try Refresh cards.';$('loadError').classList.remove('hidden');$('resultCount').textContent='Catalogue unavailable';renderDeck()}
 finally{$('refreshCatalog').disabled=false}
}
function chosenPrint(c){return c.printings.find(p=>p.set_code===$('setFilter').value)||c.printings[0]}
function renderResults(){
 const query=normalizeName($('search').value),set=$('setFilter').value,category=$('categoryFilter').value,type=$('typeFilter').value,tag=$('tagFilter').value;
 const found=cards.filter(c=>(!set||c.printings.some(p=>p.set_code===set))&&(!category||c.card_type===category)&&(!type||String(c.pokemon_types||'').split(/[|,]/).map(x=>x.trim()).includes(type))&&(!tag||tags(c).some(t=>t.label===tag))&&(!query||normalizeName([c.name,c.combined_text,c.pokemon_types,...tags(c).map(t=>t.label),...c.printings.filter(p=>!set||p.set_code===set).map(p=>p.set_code+' '+p.card_number)].join(' ')).includes(query)));
 $('resultCount').textContent=found.length.toLocaleString()+' gameplay cards';$('loadMore').classList.toggle('hidden',found.length<=visible);$('loadMore').textContent=`Load more (${Math.min(visible,found.length)} / ${found.length})`;
 $('cardResults').innerHTML=found.length?found.slice(0,visible).map(c=>{const p=chosenPrint(c);return `<article class="tile">${imageHTML(p.image_url,c.name,`loading="lazy" data-inspect="${esc(c.entity_id)}" data-print="${esc(p.printing_id)}"`,p.image_fallbacks||[])}<strong>${esc(c.name)}</strong><div class="micro ${c.temp?'temp':''}">${c.temp?'TEMP · ':''}${esc(p.set_code)} #${esc(p.card_number)}<br>${esc(c.pokemon_types||c.card_type)}${c.stage?' · '+esc(c.stage):''}</div><div class="tile-actions"><button type="button" data-add="${esc(c.entity_id)}" data-print="${esc(p.printing_id)}">＋ Add</button><button type="button" data-inspect="${esc(c.entity_id)}" data-print="${esc(p.printing_id)}">Details</button></div></article>`}).join(''):'<div class="empty">No cards match these filters. Try another name, effect, or set.</div>';
}
function resolveRow(row){
 const live=cardMap.get(row.entityId),c=live||row.snapshot;if(!c)return {entity_id:row.entityId,name:'Unavailable card',card_type:'Unknown',stage:'',printings:[],image:'',qty:row.qty,snapshotOnly:true,printing_id:row.printingId};
 const p=c.printings?.find(p=>p.printing_id===row.printingId)||row.snapshot?.printings?.find(p=>p.printing_id===row.printingId)||c.printings?.[0]||{};
 return {...c,printing_id:p.printing_id||row.printingId,set_code:p.set_code||'CUSTOM',card_number:p.card_number||'?',image:p.image_url||'',imageFallbacks:p.image_fallbacks||[],qty:row.qty,snapshotOnly:!live};
}
function resolvedRows(){return deck.rows.map(resolveRow)}
function rowSnapshot(c,pid){const p=c.printings.find(p=>p.printing_id===pid)||c.printings[0];return {entity_id:c.entity_id,name:c.name,card_type:c.card_type,stage:c.stage||'',subtypes:c.subtypes||[],pokemon_types:c.pokemon_types||'',hp:c.hp||'',combined_text:c.combined_text||'',basic_energy_type:c.basic_energy_type||null,temp:!!c.temp,printings:[p]}}
function edit(fn){const before=structuredClone(deck);try{fn()}catch(error){deck=before;renderDeck();toast(error.message);return}if(JSON.stringify(before)===JSON.stringify(deck))return;undo.push(before);if(undo.length>60)undo.shift();redo=[];deck.updatedAt=new Date().toISOString();dirty=true;rememberDraft();renderDeck()}
function addCard(eid,pid){const c=cardMap.get(eid);if(!c)return toast('Refresh Card DB before adding this card.');if(resolvedRows().reduce((n,r)=>n+r.qty,0)>=120)return toast('Maximum 120 cards per practice deck.');edit(()=>{const old=deck.rows.find(r=>r.entityId===eid&&r.printingId===pid);if(old)old.qty++;else deck.rows.push({entityId:eid,printingId:pid,qty:1,snapshot:rowSnapshot(c,pid)})})}
function renderDeck(){
 const rows=resolvedRows(),check=deckChecks(rows,deck.size,deck.mode);$('deckName').value=deck.name;$('deckSize').value=String(deck.size);$('deckMode').value=deck.mode;
 $('deckCount').textContent=check.total+' / '+deck.size;$('saveState').textContent=dirty?'Draft · changes not saved to library':'Saved · '+new Date(deck.updatedAt).toLocaleString();
 const counts=['Pokémon','Trainer','Energy'].map(t=>`${rows.filter(r=>r.card_type===t).reduce((n,r)=>n+r.qty,0)} ${t}`);if(check.temp)counts.push(check.temp+' TEMP');$('deckSummary').innerHTML=counts.map(x=>`<span class="pill">${esc(x)}</span>`).join('');
 $('deckList').innerHTML=rows.length?rows.map((r,i)=>`<div class="deckrow">${imageHTML(r.image,r.name,`data-deck-inspect="${i}"`,r.imageFallbacks||[])}<div><strong>${esc(r.name)} ${r.temp?'<span class="temp">TEMP</span>':''}</strong><select data-print-row="${i}" aria-label="Printing for ${esc(r.name)}">${(cardMap.get(r.entity_id)?.printings||r.printings||[]).map(p=>`<option value="${esc(p.printing_id)}" ${r.printing_id===p.printing_id?'selected':''}>${esc(p.set_code)} #${esc(p.card_number)} · ${esc(p.rarity||'Artwork')}</option>`).join('')}</select></div><div class="qty"><button type="button" data-quantity="${i}" data-delta="-1" aria-label="Remove one ${esc(r.name)}">−</button><input type="number" min="0" max="100" value="${r.qty}" data-qty-input="${i}" aria-label="Quantity of ${esc(r.name)}"><button type="button" data-quantity="${i}" data-delta="1" aria-label="Add one ${esc(r.name)}">＋</button></div></div>`).join(''):'<div class="empty">Add cards from the catalogue.<br>Use TEMP sets for unreleased proxies.</div>';
 $('checks').innerHTML=(check.ready?'<strong class="good">Ready for practice.</strong>':'<strong>Deck checks</strong>')+(check.errors.length?'<ul class="error">'+check.errors.map(e=>`<li>${esc(e)}</li>`).join('')+'</ul>':'')+(check.warnings.length?'<ul class="warning">'+check.warnings.map(e=>`<li>${esc(e)}</li>`).join('')+'</ul>':'');
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;$('sendToSim').disabled=!rows.length;$('deleteDeck').disabled=!library.some(d=>d.id===deck.id);
 const selected=$('savedDecks').value;$('savedDecks').innerHTML='<option value="">Saved decks…</option>'+[...library].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(d=>`<option value="${esc(d.id)}">${esc(d.name)} · ${d.rows.reduce((n,r)=>n+r.qty,0)}/${d.size}</option>`).join('');if(library.some(d=>d.id===selected))$('savedDecks').value=selected;
}
function saveDeck(copy=false){
 deck.name=$('deckName').value.trim()||'Untitled deck';
 const previous=library;const saved={...structuredClone(deck),id:copy?uid():deck.id,updatedAt:new Date().toISOString()};saved.rows=saved.rows.map(r=>{const c=cardMap.get(r.entityId);return {...r,snapshot:c?rowSnapshot(c,r.printingId):r.snapshot}});
 library=library.filter(d=>d.id!==saved.id);library.push(saved);if(!persistLibrary()){library=previous;return}deck=structuredClone(saved);dirty=false;rememberDraft();renderDeck();$('savedDecks').value=deck.id;toast(copy?'Deck copy saved.':'Deck saved.');
}
function replaceDraft(next){if(dirty&&deck.rows.length&&!confirm('Replace this draft? Export or save it first if you want to keep it.'))return false;deck=next;dirty=true;undo=[];redo=[];rememberDraft();renderDeck();return true}
function showCard(c,pid){if(!c)return;preview={c,pid:pid||c.printings[0]?.printing_id};$('previewTitle').textContent=c.name;$('previewMeta').textContent=[c.temp?'TEMP · provisional':'Standard snapshot',c.card_type,c.pokemon_types,c.stage,c.hp?c.hp+' HP':''].filter(Boolean).join(' · ');$('previewPrint').innerHTML=(c.printings||[]).map(p=>`<option value="${esc(p.printing_id)}">${esc(p.set_code)} #${esc(p.card_number)} · ${esc(p.rarity||'Artwork')}</option>`).join('');$('previewPrint').value=preview.pid;renderPreview();$('cardDialog').showModal()}
function renderPreview(){const p=preview.c.printings.find(p=>p.printing_id===$('previewPrint').value)||preview.c.printings[0];preview.pid=p?.printing_id;$('previewImage').dataset.fallbacks=JSON.stringify(p?.image_fallbacks||[]);$('previewImage').src=safeURL(p?.image_url);$('previewImage').alt=preview.c.name;$('previewSource').hidden=!safeURL(p?.source_url);$('previewSource').href=safeURL(p?.source_url)||'#';$('previewText').textContent=preview.c.combined_text||(isBasicEnergy(preview.c)?'Basic Energy — no printed effect text.':'No English mechanics text entered yet.');$('previewAdd').disabled=!cardMap.has(preview.c.entity_id)}
function download(name,data,type='application/json'){const blob=new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
const filename=()=>deck.name.replace(/[^a-z0-9_-]+/gi,'_').slice(0,70)||'Deck';
function currentPayload(launch='quick'){return makePayload(deck,resolvedRows(),location.origin+location.pathname,launch)}
function deckText(){const rows=resolvedRows(),out=[];for(const type of ['Pokémon','Trainer','Energy','Unknown']){const group=rows.filter(r=>r.card_type===type);if(!group.length)continue;out.push(type+': '+group.reduce((n,r)=>n+r.qty,0));for(const r of group)out.push(`${r.qty} ${r.name} ${r.set_code} ${r.card_number}`);out.push('')}out.push('Total Cards: '+rows.reduce((n,r)=>n+r.qty,0));return out.join('\n')}
function importPayload(x){const next=sanitizePayload(x);if(next.rows.reduce((n,r)=>n+r.qty,0)>120)throw Error('Maximum 120 cards per imported deck.');if(replaceDraft({...fresh(),...next,id:uid()})){$('importDialog').close();toast('Deck imported. Save it to keep it in your library.')}}
function exportLibrary(){return {format:'tcg-lab-deck-library-v1',exportedAt:new Date().toISOString(),decks:library.map(d=>({id:d.id,updatedAt:d.updatedAt,payload:makePayload(d,d.rows.map(resolveRow),location.origin+location.pathname)}))}}
function importLibrary(x){
 if(!Array.isArray(x.decks)||x.decks.length>200)throw Error('Invalid deck backup.');const parsed=x.decks.map(r=>({id:typeof r.id==='string'?r.id.slice(0,120):uid(),updatedAt:new Date().toISOString(),...sanitizePayload(r.payload)}));if(!confirm(`Import ${parsed.length} saved decks? Existing decks with the same IDs will be kept; imported copies receive new IDs.`))return;
 const old=library;library=[...library,...parsed.map(d=>({...d,id:library.some(x=>x.id===d.id)?uid():d.id}))];if(!persistLibrary()){library=old;return}renderDeck();$('importDialog').close();toast('Saved deck backup imported.');
}
function openPrintSheets(){
 let rows=resolvedRows();if($('printScope').value==='temp')rows=rows.filter(r=>r.temp);
 if(!rows.length)return toast('No cards to print for this selection.');
 const payload=makePayload(deck,rows,location.origin+location.pathname,'print');
 const url=payloadURL(payload,new URL('./proxy-print.html',location.href).href);
 window.open(url,'_blank','noopener');$('printDialog').close();
}
// UI handlers keep all mutations in this app's draft/library keys.
$('refreshCatalog').onclick=()=>{visible=60;loadCatalog()};for(const id of ['search','setFilter','categoryFilter','typeFilter','tagFilter'])$(id).addEventListener(id==='search'?'input':'change',()=>{visible=60;renderResults()});
$('clearFilters').onclick=()=>{for(const id of ['search','setFilter','categoryFilter','typeFilter','tagFilter'])$(id).value='';visible=60;renderResults()};$('loadMore').onclick=()=>{visible+=60;renderResults()};
$('cardResults').onclick=e=>{const add=e.target.closest('[data-add]'),inspect=e.target.closest('[data-inspect]');if(add)addCard(add.dataset.add,add.dataset.print);else if(inspect)showCard(cardMap.get(inspect.dataset.inspect),inspect.dataset.print)};
$('deckList').onclick=e=>{const q=e.target.closest('[data-quantity]');if(q){const i=Number(q.dataset.quantity),qty=deck.rows[i].qty+Number(q.dataset.delta);if(qty>100||resolvedRows().reduce((n,r)=>n+r.qty,0)+Number(q.dataset.delta)>120)return toast('Maximum 120 cards per deck, 100 per printing.');edit(()=>{if(qty<=0)deck.rows.splice(i,1);else deck.rows[i].qty=qty})}const view=e.target.closest('[data-deck-inspect]');if(view){const row=deck.rows[Number(view.dataset.deckInspect)];showCard(cardMap.get(row.entityId)||row.snapshot,row.printingId)}};
$('deckList').onchange=e=>{const i=Number(e.target.dataset.qtyInput??e.target.dataset.printRow);if(!Number.isInteger(i)||!deck.rows[i])return;if(e.target.hasAttribute('data-qty-input')){const qty=Number(e.target.value);if(!Number.isInteger(qty)||qty<0||qty>100||resolvedRows().reduce((n,r)=>n+r.qty,0)-deck.rows[i].qty+qty>120){toast('Enter a whole quantity from 0–100, with at most 120 cards total.');renderDeck();return}edit(()=>{if(!qty)deck.rows.splice(i,1);else deck.rows[i].qty=qty})}else if(e.target.hasAttribute('data-print-row'))edit(()=>{deck.rows[i].printingId=e.target.value;const c=cardMap.get(deck.rows[i].entityId);if(c)deck.rows[i].snapshot=rowSnapshot(c,e.target.value);deck.rows=mergeLines(deck.rows)})};
$('deckName').oninput=()=>{deck.name=$('deckName').value.trim()||'Untitled deck';deck.updatedAt=new Date().toISOString();dirty=true;rememberDraft();$('saveState').textContent='Draft · changes not saved to library'};$('deckSize').onchange=()=>edit(()=>{deck.size=Number($('deckSize').value)});$('deckMode').onchange=()=>edit(()=>{deck.mode=$('deckMode').value});
$('saveDeck').onclick=()=>saveDeck();$('duplicateDeck').onclick=()=>saveDeck(true);$('newDeck').onclick=()=>replaceDraft(fresh());$('loadDeck').onclick=()=>{const d=library.find(d=>d.id===$('savedDecks').value);if(!d)return toast('Choose a saved deck first.');if(replaceDraft(structuredClone(d))){dirty=false;rememberDraft();renderDeck()}};
$('deleteDeck').onclick=()=>{if(!library.some(d=>d.id===deck.id)||!confirm('Delete this saved deck? The current draft remains open and can be saved again.'))return;const old=library;library=library.filter(d=>d.id!==deck.id);if(!persistLibrary()){library=old;return}dirty=true;rememberDraft();renderDeck();toast('Saved entry deleted. Current draft kept.')};
$('undo').onclick=()=>{if(!undo.length)return;redo.push(structuredClone(deck));deck=undo.pop();dirty=true;rememberDraft();renderDeck()};$('redo').onclick=()=>{if(!redo.length)return;undo.push(structuredClone(deck));deck=redo.pop();dirty=true;rememberDraft();renderDeck()};document.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||e.altKey||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;if(e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}else if(e.key.toLowerCase()==='y'){e.preventDefault();$('redo').click()}});
$('previewPrint').onchange=renderPreview;$('previewAdd').onclick=()=>{addCard(preview.c.entity_id,preview.pid);toast(preview.c.name+' added.')};document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
$('sendToSim').onclick=()=>{const check=deckChecks(resolvedRows(),deck.size,deck.mode);if(check.errors.length)return toast('Finish the deck checks first:\n'+check.errors.slice(0,3).join('\n'));rememberDraft();const url=payloadURL(currentPayload($('simMode').value),SIM_URL),win=window.open(url,'_blank','noopener');toast('Deck sent to Simulator. If no tab opened, allow pop-ups for this site.');};
$('exportJSON').onclick=()=>{try{download(filename()+'.json',currentPayload())}catch(e){toast(e.message)}};$('exportText').onclick=()=>{$('textExport').value=deckText();$('textDialog').showModal()};$('copyText').onclick=async()=>{try{await navigator.clipboard.writeText($('textExport').value);toast('Deck text copied.')}catch{$('textExport').select();toast('Select and copy the text manually.')}};$('downloadText').onclick=()=>download(filename()+'.txt',deckText(),'text/plain');
$('backupDecks').onclick=()=>{try{download('TCG_Lab_Deck_Backup.json',exportLibrary())}catch(e){toast(e.message)}};$('importDeck').onclick=()=>{$('importError').classList.add('hidden');$('importDialog').showModal()};
$('applyTextImport').onclick=()=>{try{const text=$('importText').value;if(text.trim().startsWith('{')){importPayload(JSON.parse(text));return}const rows=parseTextDeck(text,cards);if(rows.reduce((n,r)=>n+r.qty,0)>120)throw Error('Maximum 120 cards per deck.');const next={...fresh(),rows:rows.map(r=>({...r,snapshot:rowSnapshot(cardMap.get(r.entityId),r.printingId)}))};if(replaceDraft(next)){$('importDialog').close();toast('List imported. Choose its name and deck size.')}}catch(e){$('importError').textContent=e.message;$('importError').classList.remove('hidden')}};
$('chooseImportFile').onclick=()=>$('importFile').click();$('importFile').onchange=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>10000000)throw Error('JSON file is too large.');const x=JSON.parse(await f.text());if(x.format==='tcg-lab-deck-library-v1')importLibrary(x);else importPayload(x)}catch(e){$('importError').textContent=e.message;$('importError').classList.remove('hidden')}};
$('printProxies').onclick=()=>$('printDialog').showModal();$('openPrint').onclick=openPrintSheets;
window.addEventListener('storage',e=>{if(e.key===DB_KEY&&standard){integrateCatalog();toast('Card DB updates loaded.')}});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&standard)integrateCatalog()});
restoreLibrary();renderDeck();await loadCatalog();
// Card DB can open the builder with one selected card, preserving an existing draft.
if(location.hash.startsWith('#add=')){try{const x=JSON.parse(decodeURIComponent(location.hash.slice(5)));const c=cardMap.get(x.entityId);if(c&&c.printings.some(p=>p.printing_id===x.printingId)){addCard(x.entityId,x.printingId);toast(c.name+' added to your draft.')}else toast('Card not found. Open Card DB in this browser and refresh cards.')}catch{toast('Could not read the card link.')}history.replaceState(null,'',location.pathname+location.search)}
