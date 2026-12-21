'use client';
import {useState,useRef} from 'react';
import {arrange,swapItems} from './sitrep-layout';

export default function AwardsDashboard({groups=[],layout=[],onSave}){
 const [edit,E]=useState(false),[draft,D]=useState([]),[busy,B]=useState(false),[error,X]=useState('');
 const [source,Source]=useState(null),[target,Target]=useState(null);
 const drag=useRef(null);
 if(!groups.length)return null;
 const shown=arrange(groups,edit?draft:layout);
 const snapshot=()=>shown.map(g=>({name:g.name,metrics:g.metrics.map(m=>m.name),teams:g.teams.map(t=>t.name)}));
 const same=(a,b)=>!!a&&!!b&&a.kind===b.kind&&a.group===b.group&&a.name===b.name;
 const compatible=(a,b)=>!!a&&a.kind===b.kind&&a.group===b.group;
 function clearDrag(){drag.current=null;Source(null);Target(null)}
 function swap(kind,group,from,to){
  const next=snapshot();
  if(kind==='corps')D(swapItems(next.map(g=>g.name),from,to).map(n=>next.find(g=>g.name===n)));
  else D(next.map(g=>g.name===group?{...g,[kind]:swapItems(g[kind],from,to)}:g));
 }
 function start(e,item){
  if(!edit||busy){e.preventDefault();return;}
  e.stopPropagation();drag.current=item;Source(item);Target(null);
  e.dataTransfer.setData('text/plain',item.name);e.dataTransfer.effectAllowed='move';
 }
 function end(e){e.stopPropagation();clearDrag()}
 function dropProps(kind,group,name){
  if(!edit||busy)return {};
  const item={kind,group,name};
  return {
   'data-drag-source':same(source,item)||undefined,
   'data-drop-target':same(target,item)||undefined,
   onDragOver:e=>{
    if(!compatible(drag.current,item))return;
    e.preventDefault();e.stopPropagation();
    e.dataTransfer.dropEffect=same(drag.current,item)?'none':'move';
    Target(old=>same(old,item)?old:same(drag.current,item)?null:item);
   },
   onDragLeave:e=>{
    if(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget))return;
    Target(old=>same(old,item)?null:old);
   },
   onDrop:e=>{
    const d=drag.current;
    if(!compatible(d,item))return;
    e.preventDefault();e.stopPropagation();
    if(!same(d,item))swap(kind,group,d.name,name);
    clearDrag();
   }
  };
 }
 const draggableCard=(kind,group,name)=>edit&&!busy?{draggable:true,onDragStart:e=>start(e,{kind,group,name}),onDragEnd:end}:{};
 const controls=(kind,group,name,list)=>edit&&<div className="sitrep-move">
  <button type="button" className="secondary sitrep-drag" draggable={!busy} disabled={busy} onDragStart={e=>start(e,{kind,group,name})} onDragEnd={end} aria-label={'Drag '+name} title="Drag onto another card to swap">⠿</button>
  {[-1,1].map(d=><button key={d} type="button" className="secondary" aria-label={'Move '+name+(d<0?' earlier':' later')} disabled={busy||!list[list.indexOf(name)+d]} onClick={()=>swap(kind,group,name,list[list.indexOf(name)+d])}>{d<0?'↑':'↓'}</button>)}
 </div>;
 async function save(){clearDrag();B(true);X('');try{await onSave(draft);E(false)}catch(e){X(e.message)}finally{B(false)}}
 return <section>
  <div className="toolbar">
   <h2>Awards &amp; Promotions SITREP</h2>
   {onSave&&(!edit?<button className="secondary" onClick={()=>{D(snapshot());E(true)}}>Edit layout</button>:<>
    <button disabled={busy} onClick={save}>Save layout</button>
    <button className="secondary" disabled={busy} onClick={()=>{clearDrag();D([])}}>Reset layout</button>
    <button className="secondary" disabled={busy} onClick={()=>{clearDrag();E(false)}}>Cancel</button>
   </>)}
  </div>
  {edit&&<p className="muted">Drag a card onto another card to swap their positions. Drag corps by their handles. Use the arrows for keyboard or touch.</p>}
  {error&&<p role="alert" className="error">{error}</p>}
  <div className="corps-grid">
   {shown.map(g=><div className="corps-panel" key={g.name} {...dropProps('corps','',g.name)}>
    <h3 className={'corps-heading corps-'+groups.findIndex(x=>x.name===g.name)%4}>{g.name}{controls('corps','',g.name,shown.map(x=>x.name))}</h3>
    <div className="corps-metrics">
     {g.metrics.map(m=><div className="corps-card" key={m.name} {...dropProps('metrics',g.name,m.name)} {...draggableCard('metrics',g.name,m.name)}>
      <span>{m.name}</span>{controls('metrics',g.name,m.name,g.metrics.map(x=>x.name))}
      <strong>{m.arrived}<small> / {m.expected}</small></strong><span className="muted">Present</span>
     </div>)}
    </div>
    {g.teams.length>0&&<><h3>Team representatives</h3><div className="team-reps">
     {g.teams.map(t=><article key={t.name} {...dropProps('teams',g.name,t.name)} {...draggableCard('teams',g.name,t.name)}>
      <div><b>{t.name}</b><small>{t.present}/{t.members} members present</small></div>
      {controls('teams',g.name,t.name,g.teams.map(x=>x.name))}
      {t.representatives.length?t.representatives.map((r,n)=><span key={n} className={'tag '+(r.present?'green':'rep-absent')}>{r.name||'Representative'} · {r.present?'Present':'Not present'}</span>):<span className="tag rep-absent">No representative</span>}
     </article>)}
    </div></>}
   </div>)}
  </div>
 </section>
}
