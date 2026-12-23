import {catalogValue} from './awards-model';
import {organisationField} from './organisation-model';
const key=v=>String(v??'').trim().toLowerCase();
const area='Area / Division';
const scope=(ug,field,parent,from)=>JSON.stringify([key(ug),field,key(parent),key(from)]);

// Match within the original organisation. Never pair by row position.
export function organisationChanges(previous,next,manual=[],infer=true){
 if(!Array.isArray(manual)||manual.length>500)throw Error('Invalid replacements');
 const steps=new Map(), unresolved=[];
 function compare(ug,field,parent,before,after){
  const add=(from,to)=>{
   const id=scope(ug,field,parent,from);
   if(steps.has(id)&&steps.get(id).to!==to)throw Error('Conflicting replacements for '+from);
   steps.set(id,{ug,field,parent,from,to});
  };
  for(const c of manual.filter(c=>c.ug===ug&&c.field===field&&(c.parent||'')===parent)){
   if(typeof c.from!=='string'||!key(c.from)||c.from.length>160||!after.includes(c.to))throw Error('Choose an existing destination and enter the old value.');
   add(c.from.trim(),c.to);
  }
  if(!infer)return;
  const removed=before.filter(v=>!after.some(w=>key(w)===key(v))&&!steps.has(scope(ug,field,parent,v)));
  const added=after.filter(v=>!before.some(w=>key(w)===key(v))&&![...steps.values()].some(s=>s.ug===ug&&s.field===field&&s.parent===parent&&s.to===v));
  for(const v of before){
   const formatted=after.find(w=>key(w)===key(v)&&w!==v);
   if(formatted)add(v,formatted);
  }
  if(removed.length===1&&added.length===1)add(removed[0],added[0]);
  else if(removed.length&&added.length)unresolved.push([ug,field,parent].filter(Boolean).join(' / '));
 }
 for(const g of next.groups){
  const old=previous.groups.find(o=>key(o.name)===key(g.name));
  compare(g.name,'Designation','',old?.designations||[],g.designations||[]);
  compare(g.name,area,'',(old?.areas||[]).map(a=>a.name),g.areas.map(a=>a.name));
  for(const a of g.areas){
   const prior=old?.areas.find(x=>key(x.name)===key(a.name))||old?.areas.find(x=>steps.get(scope(g.name,area,'',x.name))?.to===a.name);
   compare(g.name,'Unit',a.name,prior?.units||[],a.units);
  }
 }
 if(manual.some(c=>!steps.has(scope(c.ug,c.field,c.parent,c.from))))throw Error('Check the organisation and area for each replacement.');
 if(unresolved.length)throw Error('Match the renamed values under Replace existing values for '+unresolved.join(', ')+', or turn off automatic matching to keep existing records.');
 return [...steps.values()];
}

export function updateOrganisationRows(rows,steps,groups){
 const lookup=new Map(steps.map(s=>[scope(s.ug,s.field,s.parent,s.from),s.to]));
 for(const row of rows){
  const d=row.after;
  const ug=catalogValue(d,'UG');
  if(!ug||!groups.some(g=>key(g.name)===key(ug)))continue;
  const original=catalogValue(d,area);
  const parent=lookup.get(scope(ug,area,'',original))??original;
  for(const [name,value] of Object.entries(d)){
   if(typeof value!=='string')continue;
   const field=organisationField(name);
   if(/^corps$/i.test(name)&&!d.UG&&!d['Uniformed Group'])continue;
   const to=lookup.get(scope(ug,field,field==='Unit'?parent:'',value));
   if(to!==undefined&&to!==value){d[name]=to;row.changed=true}
  }
 }
 return rows;
}
