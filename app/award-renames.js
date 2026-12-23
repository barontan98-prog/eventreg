import {canonicalField,catalogValue,findCorps,splitList} from './awards-model';
const key=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
export const renameKinds={awards:['Awards'],promotions:['Promotion'],teams:['Team Awards','Team Award Representative']};
export function applyCatalogRename(catalog,change){
 const {corps,kind,from}=change;
 const to=String(change.to??'').trim().replace(/\s+/g,' ');
 const group=findCorps(catalog,corps);
 if(!group||!Object.hasOwn(renameKinds,kind)||!group[kind].some(x=>key(x)===key(from)))throw Error('Award to rename no longer exists. Reload the workspace.');
 if(!to||to.length>160||/[;|\n]/.test(to))throw Error('Enter a valid new name (maximum 160 characters, without ; or |).');
 if(group[kind].some(x=>key(x)===key(to)&&key(x)!==key(from)))throw Error('That name is already in this list.');
 return {...catalog,corps:catalog.corps.map(g=>g===group?{...g,[kind]:g[kind].map(x=>key(x)===key(from)?to:x)}:g)};
}
export function planAwardRenames(previous,next,changes,rows){
 if(!Array.isArray(changes)||changes.length>500)throw Error('Invalid award renames');
 let catalog=previous;
 const steps=[];
 for(const c of changes){
  const original=findCorps(catalog,c.corps);
  const updated=applyCatalogRename(catalog,c);
  const to=String(c.to).trim().replace(/\s+/g,' ');
  steps.push({corps:original.name,kind:c.kind,from:original[c.kind].find(x=>key(x)===key(c.from)),to});
  catalog=updated;
 }
 // A queued rename must still exist in the final draft (including chained renames).
 for(const step of steps){let name=step.to;for(const later of steps.slice(steps.indexOf(step)+1))if(key(later.corps)===key(step.corps)&&later.kind===step.kind&&key(later.from)===key(name))name=later.to;
  if(!findCorps(next,step.corps)?.[step.kind]?.some(x=>x===name))throw Error('A renamed award was changed or removed again. Reset the draft and use Rename.');
 }
 const result=rows.map(row=>{
  const details={...row.details}; const corps=catalogValue(details,'UG')||row.category;
  for(const step of steps){if(key(corps)!==key(step.corps))continue;
   for(const field of Object.keys(details)){if(!renameKinds[step.kind].includes(canonicalField(field)))continue;
    const values=splitList(details[field]);if(values.some(x=>key(x)===key(step.from)))details[field]=[...new Set(values.map(x=>key(x)===key(step.from)?step.to:x))].join(' | ');
   }
  }
  // Block removing a still-assigned name from an active list. Existing unknown legacy values are not affected.
  if(previous.enabled&&next.enabled){
   const oldGroup=findCorps(catalog,corps),newGroup=findCorps(next,corps);
   if(oldGroup)for(const [kind,fields] of Object.entries(renameKinds))for(const field of fields)for(const name of splitList(catalogValue(details,field))){
    if(oldGroup[kind].some(x=>key(x)===key(name))&&!newGroup?.[kind]?.some(x=>x===oldGroup[kind].find(v=>key(v)===key(name))))throw Error('“'+name+'” is assigned in the nominal roll. Use Rename to change its name, or remove the assignments first.');
   }
  }
  return {id:row.id,before:row.details??null,after:details,changed:JSON.stringify(row.details||{})!==JSON.stringify(details)};
 });
 return {steps,rows:result};
}
export function renameSitrep(settings,steps){
 if(!settings)return settings;
 const out={...settings};
 if(settings.awardsLayout)out.awardsLayout=settings.awardsLayout.map(g=>({...g,metrics:g.metrics?.map(n=>steps.reduce((v,s)=>key(s.corps)===key(g.name)&&s.kind!=='teams'&&key(v)===key(s.from)?s.to:v,n)),teams:g.teams?.map(n=>steps.reduce((v,s)=>key(s.corps)===key(g.name)&&s.kind==='teams'&&key(v)===key(s.from)?s.to:v,n))}));
 if(settings.reportFormats)out.reportFormats=Object.fromEntries(Object.entries(settings.reportFormats).map(([type,format])=>[type,steps.reduce((f,s)=>f.replace(/\{\{([^{}]+)\}\}/g,(token,id)=>{const parts=id.split(':');if(parts.length!==4||parts[0]!=='corps')return token;const team=parts[2]==='team',index=team?3:2;try{if(key(decodeURIComponent(parts[1]))===key(s.corps)&&key(decodeURIComponent(parts[index]))===key(s.from)&&team===(s.kind==='teams')){parts[index]=encodeURIComponent(s.to);return '{{'+parts.join(':')+'}}'}}catch{}return token}),format)]));
 return out;
}

// Direct edits to a bulk list can also be reviewed as a single rename.
export function awardChanges(previous,next,explicit,infer=true){
 if(!infer||!previous.enabled||!next.enabled)return explicit;
 const current=explicit.reduce(applyCatalogRename,previous),changes=[...explicit];
 for(const group of current.corps){
  const target=findCorps(next,group.name);
  if(!target)continue;
  for(const kind of Object.keys(renameKinds)){
   const old=group[kind],values=target[kind];
   const removed=old.filter(v=>!values.some(w=>key(v)===key(w)));
   const added=values.filter(v=>!old.some(w=>key(v)===key(w)));
   for(const from of old){
    const to=values.find(v=>key(v)===key(from)&&v!==from)||
      (removed.length===1&&added.length===1&&removed[0]===from?added[0]:null);
    if(to)changes.push({corps:group.name,kind,from,to});
   }
  }
 }
 return changes;
}
