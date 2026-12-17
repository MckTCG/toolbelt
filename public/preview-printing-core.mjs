// Shared provisional-card adapter. Identity is the stable TEMP ID, not a guessed
// English collector number. Number aliases are explicit and never imply legality.
const setKey=v=>String(v??'').trim().toUpperCase();
const numberKey=v=>String(v??'').trim().replace(/^0+(?=\d)/,'').toLowerCase();
export function matchesPrinting(p,set,num){
 const same=(s,n)=>setKey(s)===setKey(set)&&numberKey(n)===numberKey(num);
 return same(p.set_code,p.card_number)||(p.aliases||[]).some(a=>same(a.setCode,a.number));
}
export function previewEntity(r, artwork=''){
 const pid=r.id+':printing';
 return {entity_id:r.id,name:r.name,card_type:r.category,stage:r.stage||'',
   subtypes:r.category==='Trainer'&&r.stage?[r.stage]:[],pokemon_types:r.pokemonType||'',
   hp:r.hp||'',evolves_from:r.evolvesFrom||'',combined_text:r.textEN||'',
   temp:true,tempStatus:r.status,printings:[{printing_id:pid,set_code:r.setCode,
   card_number:r.number||'?',rarity:r.rarity||'Provisional',image_url:artwork||r.image||'',
   image_fallbacks:[],source_url:r.source||'',aliases:r.printingAliases||[]}]};
}
export function isPreviewCode(set){return /^TMP/i.test(set)||['FLO','M7'].includes(setKey(set))}
