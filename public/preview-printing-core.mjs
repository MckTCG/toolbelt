// Shared provisional-card adapter. Identity is stable; artwork is scoped to a printing.
// Projected English and physically printed Japanese editions must never share artwork.
const setKey=v=>String(v??'').trim().toUpperCase();
const numberKey=v=>String(v??'').trim().replace(/^0+(?=\d)/,'').toLowerCase();
export function matchesPrinting(p,set,num){
 const same=(s,n)=>setKey(s)===setKey(set)&&numberKey(n)===numberKey(num);
 return same(p.set_code,p.card_number)||(p.aliases||[]).some(a=>same(a.setCode,a.number));
}
export function previewEntity(r, artwork=''){
 const pid=r.id+':printing';
 const aliases=r.printingAliases||[];
 const primary={printing_id:pid,set_code:r.setCode,card_number:r.number||'?',
   rarity:r.rarity||'Provisional',image_url:artwork||r.image||'',
   image_fallbacks:[],source_url:r.source||'',
   aliases:aliases.filter(a=>a.setCode!=='M7')};
 const jp=aliases.filter(a=>a.setCode==='M7').map(a=>{
   const number=String(a.number).padStart(3,'0');
   return {printing_id:r.id+':M7:'+number,set_code:'M7',card_number:number,
     rarity:r.rarity||'Japanese provisional',image_url:r.m7Artwork?.[number]||'',
     image_fallbacks:[],source_url:r.source||'',
     aliases:[a]};
 });
 // For Japanese-only artwork, default to the real M7 printing rather than
 // displaying an empty projected English card with the Japanese art mislabeled.
 const printings=primary.image_url?[primary,...jp]:[...jp,primary];
 return {entity_id:r.id,name:r.name,card_type:r.category,stage:r.stage||'',
   subtypes:r.category==='Trainer'&&r.stage?[r.stage]:[],pokemon_types:r.pokemonType||'',
   hp:r.hp||'',evolves_from:r.evolvesFrom||'',combined_text:r.textEN||'',
   temp:true,tempStatus:r.status,printings};
}
export function isPreviewCode(set){return /^TMP/i.test(set)||['FLO','M7'].includes(setKey(set))}
