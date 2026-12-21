// Imports a cross-tab (names down the left, award categories across the top).
import {canonicalField,catalogValue} from './awards-model';
const clean=v=>String(v??'').trim();
const normalized=v=>clean(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const heading=v=>normalized(v).replace(/^[-–—\s]+/,'').replace(/\s*\?$/,'').trim();
const isName=v=>['name','full name','awardee name','participant name','trainee name'].includes(heading(v));
export function findMatrixHeader(rows){return rows.slice(0,30).findIndex(row=>row.some(isName));}
export function matrixColumns(rows,header){
 const h=rows[header]||[],name=h.findIndex(isName);
 if(name<0)throw Error('Select a header row containing Name.');
 return {name,columns:h.map((v,index)=>({index,label:clean(v).replace(/^[-–—\s]+/,'')})).filter(c=>c.index!==name&&c.label)};
}
export function matrixChoices(corps){return [['Awards','awards'],['Promotion','promotions'],['Team Awards','teams'],['Team Award Representative','teams']].flatMap(([field,key])=>(corps?.[key]||[]).map(value=>({field,value,id:JSON.stringify([field,value])})));}
export function autoMatrixMap(columns,corps){
 const choices=matrixChoices(corps).filter(x=>x.field!=='Team Award Representative');
 return Object.fromEntries(columns.map(c=>{
  let matches=choices.filter(x=>heading(x.value)===heading(c.label));
  if(!matches.length&&['htc excellence','htc exc'].includes(heading(c.label)))matches=choices.filter(x=>['htc excellence','htc exc'].includes(heading(x.value)));
  return [c.index,matches.length===1?matches[0].id:''];
 }));
}
const mark=v=>{const s=normalized(v);if(['','0','false','no','-','–','—'].includes(s))return false;if(['1','true','yes','x','✓','✔','☑'].includes(s))return true;return null;};
function detailsFromNR(rows,header,cols){
 if(!rows?.length)return new Map();
 const {name}=matrixColumns(rows,header),headers=rows[header].map(heading),out=new Map();
 for(let i=header+1;i<rows.length;i++){
  const row=rows[i],person=clean(row[name]);if(!person)continue;
  const key=normalized(person),values=Object.fromEntries(headers.map((h,index)=>[h,clean(row[index])]).filter(([h])=>h));
  if(out.has(key))throw Error('Duplicate name in companion nominal roll: '+person+'. Resolve duplicates before matching.');
  const data={};for(const c of cols){
   const f=canonicalField(c);
   if(['UG','Awards','Promotion','Team Awards','Team Award Representative'].includes(f))continue;
   data[c]=catalogValue(values,f)|| (f==='Contact Number'?values.contact:f==='Area / Division'?values['area / div']:undefined)||values[heading(c)]||'';
  }
  out.set(key,data);
 }
 return out;
}
export function compileMatrix({rows,header,corps,mapping,rosterFields=[],detailRows=[],detailHeader=-1}){
 if(!corps)throw Error('Select the corps for this awards list.');
 const {name,columns}=matrixColumns(rows,header),choices=matrixChoices(corps),details=detailsFromNR(detailRows,detailHeader,rosterFields),people=new Map(),unmapped=new Set(),invalid=[],unmatched=[];
 for(let i=header+1;i<rows.length;i++){
  const row=rows[i],person=clean(row[name]);if(!person||/^(total|grand total|subtotal)$/i.test(person))continue;
  const selected=[];
  for(const c of columns){
   const val=mark(row[c.index]);if(mapping[c.index]==='ignore')continue;
   if(val===null){invalid.push('Row '+(i+1)+' · '+c.label);continue;}
   if(!val)continue;
   const choice=choices.find(x=>x.id===mapping[c.index]);if(!choice){unmapped.add(c.label);continue;}selected.push(choice);
  }
  if(!selected.length)continue;
  const k=normalized(person);
  if(!people.has(k))people.set(k,{name:person,artwork_number:'',quota:'',details:{...(details.get(k)||{}),UG:corps.name,Awards:[],Promotion:[],'Team Awards':[],'Team Award Representative':[]}});
  const p=people.get(k);
  for(const x of selected){if(!p.details[x.field].includes(x.value))p.details[x.field].push(x.value);if(x.field==='Team Award Representative'&&!p.details['Team Awards'].includes(x.value))p.details['Team Awards'].push(x.value);}
 }
 if(unmapped.size)throw Error('Map or explicitly ignore these marked columns: '+[...unmapped].join(', '));
 if(invalid.length)throw Error('Unrecognised award markers: '+invalid.slice(0,8).join('; ')+'. Use 1, Yes, X or a tick (blank/0 = no award) or ignore non-award columns.');
 const records=[...people.entries()].map(([key,p])=>{if(detailRows.length&&!details.has(key))unmatched.push(p.name);return {...p,details:Object.fromEntries(Object.entries(p.details).map(([k,v])=>[k,Array.isArray(v)?v.join(' | '):v]))}});
 if(!records.length)throw Error('No marked award recipients found.');
 if(records.length>500)throw Error('More than 500 awardees. Split the source into batches of up to 500 unique recipients.');
 return {records,unmatched};
}
