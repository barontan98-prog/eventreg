'use client';
const presets=[['NPCC','Area','Unit'],['NCDCC','Division','Unit'],['St John','District','Corps']];
export function OrganisationListsEditor({value,onChange}){const groups=value?.groups||[],set=groups=>onChange({groups}),change=(i,patch)=>set(groups.map((g,n)=>n===i?{...g,...patch}:g)),area=(i,j,patch)=>change(i,{areas:groups[i].areas.map((a,n)=>n===j?{...a,...patch}:a)});
 return <section><h2>Organisation Lists</h2><p className="muted">Enter the division/area/district accordingly and add the units in, one per line.</p><div className="toolbar">{[...presets,['','Area','Unit']].map(([name,areaLabel,unitLabel])=><button key={name} className="secondary" disabled={!!name&&groups.some(g=>g.name.toLowerCase()===name.toLowerCase())} onClick={()=>set([...groups,{name,areaLabel,unitLabel,areas:[]}])}>+ {name||'Custom organisation'}</button>)}</div>{groups.map((g,i)=><div className="sub" key={i}><div className="fields"><label>UG / organisation<input value={g.name} onChange={e=>change(i,{name:e.target.value})}/></label><label>Parent label<input value={g.areaLabel} onChange={e=>change(i,{areaLabel:e.target.value})}/></label><label>Unit label<input value={g.unitLabel} onChange={e=>change(i,{unitLabel:e.target.value})}/></label></div><label>Designation List<textarea rows={4} placeholder="One designation per line" value={(g.designations||[]).join('\n')} onChange={e=>change(i,{designations:e.target.value.split('\n')})}/></label><div className="toolbar"><button className="secondary" onClick={()=>change(i,{areas:[...g.areas,{name:'',units:[]}]})}>+ Add {g.areaLabel}</button><button className="danger" onClick={()=>{if(confirm('Remove this organisation from the master list? Existing attendee records are retained.'))set(groups.filter((_,n)=>n!==i))}}>Delete organisation</button></div>{g.areas.map((a,j)=><div className="organisation-area" key={j}><label>{g.areaLabel}<input value={a.name} onChange={e=>area(i,j,{name:e.target.value})}/></label><label>{g.unitLabel} list<textarea rows={4} value={a.units.join('\n')} onChange={e=>area(i,j,{units:e.target.value.split('\n')})}/></label><button className="danger" onClick={()=>{if(confirm('Remove this list entry? Attendee records will not be deleted.'))change(i,{areas:g.areas.filter((_,n)=>n!==j)})}}>Delete</button></div>)}</div>)}</section>
}
export function Replacements({groups,items,set,autoMatch,toggle}){
 function update(i,patch){set(items.map((v,n)=>n===i?{...v,...patch}:v))}
 return <section>
  <h2>Nominal roll updates</h2>
  <label className="check"><input type="checkbox" checked={autoMatch} onChange={e=>toggle(e.target.checked)}/> Match renamed entries automatically</label>
  <p className="muted">Change one name per list to match it automatically. Review replacements before saving. Turn this off for unrelated additions and removals. Removing an organisation entry keeps existing records.</p>
  <h3>Replace existing values</h3>
  <p className="muted">For several changes or older spellings, enter the value on the roll and choose its replacement. For units, select the destination area.</p>
  {items.map((item,i)=>{
   const {ug,field,parent,from,to}=item;
   const group=groups.find(g=>g.name===ug),areas=group?.areas||[];
   const values=field==='Designation'?group?.designations:field==='Unit'?areas.find(a=>a.name===parent)?.units:areas.map(a=>a.name);
   return <div className="sub" key={i}><div className="fields">
    <label>Organisation<select value={ug} onChange={e=>update(i,{ug:e.target.value,parent:'',to:''})}><option value="">Choose UG</option>{groups.map((g,n)=><option key={n}>{g.name}</option>)}</select></label>
    <label>Field<select value={field} onChange={e=>update(i,{field:e.target.value,parent:'',to:''})}><option>Designation</option><option value="Area / Division">{group?.areaLabel||'Area / Division / District'}</option><option value="Unit">{group?.unitLabel||'Unit / School / Corps'}</option></select></label>
    {field==='Unit'&&<label>{group?.areaLabel||'Area'}<select value={parent} onChange={e=>update(i,{parent:e.target.value,to:''})}><option value="">Choose area</option>{areas.map((a,n)=><option key={n}>{a.name}</option>)}</select></label>}
    <label>Current value<input maxLength={160} value={from} onChange={e=>update(i,{from:e.target.value})}/></label>
    <label>Replace with<select value={to} onChange={e=>update(i,{to:e.target.value})}><option value="">Choose value</option>{(values||[]).filter(v=>v.trim()).map((v,n)=><option key={n}>{v.trim()}</option>)}</select></label>
   </div><button className="secondary" onClick={()=>set(items.filter((_,n)=>n!==i))}>Remove replacement</button></div>
  })}
  <button className="secondary" disabled={!groups.length} onClick={()=>set([...items,{ug:groups[0].name,field:'Designation',parent:'',from:'',to:''}])}>+ Add replacement</button>
 </section>
}
