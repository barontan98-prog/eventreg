'use client';
import {useState,useRef} from 'react';
import {fieldToken,renderReportFormat} from './report-format';
import {splitReportLine,joinReportLine,moveReportLine,fieldLine,expandReportLine,updateReportLines} from './report-editor-model';

export default function ReportVisualEditor({value,onChange,fields,expansions={},disabled=false}){
 const [query,Q]=useState(''),[active,A]=useState(null),[drag,D]=useState(null),[hover,H]=useState(null),[error,E]=useState(''),[picked,P]=useState(new Set()),[history,History]=useState([]),[future,Future]=useState([]);
 const list=useRef(null),lines=value.split('\n'),lookup=new Map(fields.map(f=>[f.key,f])),matches=fields.filter(f=>f.label.toLowerCase().includes(query.toLowerCase()));
 function apply(next){try{const updated=updateReportLines(next);if(updated!==value){History(old=>[...old.slice(-59),value]);Future([]);onChange(updated)}E('');return true}catch(e){E(e.message);return false}}
 function undo(){if(history.length){Future(old=>[value,...old]);onChange(history.at(-1));History(old=>old.slice(0,-1));A(null);E('')}}
 function redo(){if(future.length){History(old=>[...old,value]);onChange(future[0]);Future(old=>old.slice(1));A(null);E('')}}
 function move(from,to){if(disabled)return;if(apply(moveReportLine(lines,from,to)))A(null);D(null);H(null)}
 function replace(i,next){apply(lines.map((l,j)=>j===i?next:l))}
 function addLines(items){if(!items.length)return;const index=active===null?lines.length:active+1;if(apply([...lines.slice(0,index),...items,...lines.slice(index)])){A(null);P(new Set());requestAnimationFrame(()=>list.current?.querySelector('[data-report-index="'+index+'"]')?.scrollIntoView({block:'nearest'}))}}
 function changePart(i,parts,j,text){replace(i,joinReportLine(parts.map((p,k)=>k===j?{text}:p)))}
 function expand(i,items){if(apply([...lines.slice(0,i),...items,...lines.slice(i+1)]))A(null)}
 return <div className="report-builder">
  <div className="report-builder-intro"><p className="muted">Drag lines into order or use the arrows. Select a line to change its wording. Live figures stay connected to your event.</p><div className="toolbar"><button type="button" className="secondary" disabled={disabled} onClick={()=>addLines(['New heading'])}>+ Text line</button><button type="button" className="secondary" disabled={disabled} onClick={()=>addLines([''])}>+ Blank line</button><button type="button" className="secondary" disabled={disabled||!history.length} onClick={undo}>Undo</button><button type="button" className="secondary" disabled={disabled||!future.length} onClick={redo}>Redo</button></div></div>
  {error&&<p role="alert" className="error">{error}</p>}
  <div className="report-builder-grid">
   <div className="report-lines" ref={list} aria-label="Report lines">
    {lines.map((line,i)=>{const parts=splitReportLine(line),expanded=expandReportLine(line,expansions),rendered=renderReportFormat(line,fields),shown=rendered.split('\n'),isOpen=active===i;return <div key={i} data-report-index={i} className={'report-line '+(isOpen?' selected':'')+(hover===i?' drop-target':'')} onDragOver={e=>{if(!disabled&&drag!==null){e.preventDefault();H(i)}}} onDrop={e=>{e.preventDefault();if(drag!==null)move(drag,i)}}>
     <div className="report-line-head">
      <button type="button" className="secondary report-grip" draggable={!disabled} aria-label={'Drag line '+(i+1)} title="Drag to reorder" disabled={disabled} onDragStart={e=>{D(i);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i))}} onDragEnd={()=>{D(null);H(null)}}>⠿</button>
      <button type="button" className="report-line-content" aria-label={'Edit line '+(i+1)} aria-expanded={isOpen} disabled={disabled} onClick={()=>A(isOpen?null:i)}>
       {line?<><span>{shown.slice(0,3).join('\n')||'—'}</span>{shown.length>3&&<small>{shown.length-3} more lines</small>}{parts.some(p=>p.key)&&<small className="report-live-label">Live field</small>}</>:<span className="muted">Blank line</span>}
      </button>
      <div className="report-line-actions">
       {expanded&&<button type="button" className="secondary" disabled={disabled} title="Make each item separately editable" onClick={()=>expand(i,expanded)}>Split</button>}
       <button type="button" className="secondary" aria-label={'Move line '+(i+1)+' up'} disabled={disabled||i===0} onClick={()=>move(i,i-1)}>↑</button>
       <button type="button" className="secondary" aria-label={'Move line '+(i+1)+' down'} disabled={disabled||i===lines.length-1} onClick={()=>move(i,i+1)}>↓</button>
       <button type="button" className="danger" aria-label={'Delete line '+(i+1)} disabled={disabled} onClick={()=>{if(apply(lines.filter((_,j)=>j!==i)))A(null)}}>×</button>
      </div>
     </div>
     {isOpen&&<div className="report-line-edit"><p className="muted">Edit wording around live fields.</p>{parts.map((p,j)=>p.key?<div className="report-field-chip" key={j}><span><b>{lookup.get(p.key)?.label||'Unavailable field'}</b><small>{lookup.get(p.key)?.value||'—'}</small></span><button type="button" className="secondary" disabled={disabled} aria-label="Remove live field" onClick={()=>replace(i,joinReportLine(parts.filter((_,k)=>k!==j)))}>×</button></div>:<input key={j} aria-label={'Wording '+(j+1)} placeholder={parts.length===1?'Type your text':'Optional wording'} value={p.text} disabled={disabled} onChange={e=>changePart(i,parts,j,e.target.value)}/>)}<div className="toolbar"><button type="button" className="secondary" onClick={()=>A(null)}>Done</button></div></div>}
    </div>})}
   </div>
   <aside className="report-library" aria-label="Live fields">
    <h4>Add live fields</h4><input value={query} onChange={e=>Q(e.target.value)} placeholder="Search awards, groups, totals…" aria-label="Search live fields"/>
    <div className="toolbar"><button type="button" disabled={disabled||!picked.size} onClick={()=>addLines(fields.filter(f=>picked.has(f.key)).map(fieldLine))}>Add selected ({picked.size})</button>{picked.size>0&&<button type="button" className="secondary" onClick={()=>P(new Set())}>Clear</button>}</div>
    <div className="report-library-fields">{matches.map(f=><div key={f.key} className="report-library-item"><label><input type="checkbox" checked={picked.has(f.key)} disabled={disabled} onChange={e=>P(old=>{const next=new Set(old);e.target.checked?next.add(f.key):next.delete(f.key);return next})}/><span>{f.label}<small>{String(f.value).split('\n')[0]||'—'}</small></span></label><button type="button" className="secondary" aria-label={'Add '+f.label} disabled={disabled} onClick={()=>addLines([fieldLine(f)])}>+</button>{active!==null&&<button type="button" className="secondary" title="Append field to current line" aria-label={'Append '+f.label+' to selected line'} disabled={disabled} onClick={()=>replace(active,lines[active]+(lines[active]?' ':'')+fieldToken(f.key))}>↵</button>}</div>)}{!matches.length&&<p className="muted">No matching fields.</p>}</div>
   </aside>
  </div>
 </div>
}
