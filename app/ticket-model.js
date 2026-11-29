export const nameKey=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/g,' ');
export const fileKey=s=>nameKey(String(s).replace(/\.(png|jpe?g)$/i,''));
export const numberKey=s=>/^\d{1,30}$/.test(String(s??'').trim())?String(s).trim().replace(/^0+(?=\d)/,''):'';
export const artworkKey=(page,a)=>page.match==='number'?numberKey(String(a.filename||'').replace(/\.(png|jpe?g)$/i,'')):(a.key||fileKey(a.filename));
export function selectAsset(page,guest,inviter){if(page.mode==='fixed')return page.fixed;const name=page.match==='number'?inviter?.artwork_number:page.match==='holder'?guest.name:(inviter?.name||inviter||guest.name);const key=page.match==='number'?numberKey(name):nameKey(name);if(!key)throw Error('Missing trainee/awardee artwork number');const matches=page.assets.filter(a=>artworkKey(page,a)===key);if(matches.length!==1)throw Error(`Page artwork ${matches.length?'ambiguous':'missing'} for ${name}`);return matches[0].id;}
export function qrBox(w,h,qr){const size=Math.min(w*qr.size/100,w,h);return {size,x:Math.max(0,Math.min(w-size,w*qr.x/100)),y:Math.max(0,Math.min(h-size,h*qr.y/100))};}

export function checkReadiness(config,roster,guests,label='Trainee'){
 const issues=[],warnings=[],pages=[];
 const result={rosterCount:roster.length,guestCount:guests.length,issues,warnings,pages};
 if(!config){issues.push('No saved e-ticket template. Upload artwork and save the template.');return result;}
 if(!Array.isArray(config.pages)){warnings.push('Legacy template: filename matching is unavailable. Save a new artwork template to check the nominal roll.');if(!config.front||!config.back)issues.push('Legacy template artwork missing');if(![1,2].includes(config.qrPage))issues.push('No attendance QR configured');return result;}
 if(!config.pages.length)issues.push('No ticket pages configured');
 if(!config.pages.some(p=>p.qr))issues.push('No attendance QR configured');
 if(!roster.length)warnings.push('Nominal roll is empty. Import the full names before checking coverage.');
 for(const [i,p] of config.pages.entries()){
  const prefix=`Page ${i+1}: `;
  if(p.mode==='fixed'){if(!p.fixed)issues.push(prefix+'missing fixed artwork');pages.push({number:i+1,mode:'Fixed',uploaded:p.fixed?1:0,matched:'—',missing:p.fixed?0:1,qr:!!p.qr});continue;}
  const assets=p.assets||[];if(p.match==='number'){let matched=0,missing=0;const keys=new Set();for(const t of roster){const k=numberKey(t.artwork_number);if(!k){missing++;issues.push(prefix+'missing artwork number for '+t.name);continue;}if(keys.has(k))issues.push(prefix+'duplicate artwork number '+k);keys.add(k);const n=assets.filter(a=>artworkKey(p,a)===k).length;if(n===1)matched++;else{missing++;issues.push(prefix+(n?'ambiguous':'missing')+' artwork for '+t.name+' (#'+k+')');}}for(const a of assets)if(!keys.has(artworkKey(p,a)))warnings.push(prefix+'unmatched file: '+a.filename);for(const g of guests)if(!roster.some(t=>t.id===g.trainee_id))issues.push(prefix+'guest without linked inviter: '+g.name);pages.push({number:i+1,mode:'Personalised (number)',uploaded:assets.length,matched,missing,qr:!!p.qr});continue;}const names=p.match==='holder'?guests.map(g=>g.name):[...roster.map(t=>t.name),...guests.filter(g=>!g.trainee_id||!g.inviter_name).map(g=>g.name)];
  const keys=new Map();for(const name of names){const k=nameKey(name);if(!keys.has(k))keys.set(k,name);}
  let matched=0,missing=0;
  if(!assets.length)issues.push(prefix+'no personalised artwork uploaded');
  const counts=new Map();for(const a of assets){const k=a.key||fileKey(a.filename);counts.set(k,(counts.get(k)||0)+1);}
  for(const [k,name] of keys){const count=counts.get(k)||0;if(count===1)matched++;else{missing++;issues.push(prefix+(count?'ambiguous artwork for ':'missing artwork for ')+name);}}
  const seen=new Set();for(const t of (p.match==='holder'?guests:roster)){const k=nameKey(t.name);if(seen.has(k))issues.push(prefix+'duplicate '+(p.match==='holder'?'ticket holder':label.toLowerCase())+' full name: '+t.name);seen.add(k);}
  for(const a of assets){if(!keys.has(a.key||fileKey(a.filename)))warnings.push(prefix+'unmatched file: '+a.filename);}
  if(p.match==='holder')warnings.push(prefix+'uses ticket holder names rather than '+label.toLowerCase()+' names.');
  pages.push({number:i+1,mode:'Personalised',uploaded:assets.length,matched,missing,qr:!!p.qr});
 }
 return result;
}
