'use client';
import {useState} from 'react';
import {workspaceConfig,workspaceModules,workspaceTypes,workspacePreset,defaultModuleName,validateWorkspaceConfig,typeName} from './workspace-config';

const descriptions={
 'Overview':'Event dashboard and navigation',
 'SITREP':'Live attendance and registration reports',
 'Trainees':'Inviter nominal roll and guest allocations',
 'Guests':'Guest registry and imports',
 'QR Generator':'Registration links, forms, QR codes and ticket artwork',
 'E-Ticket Readiness Check':'Validate personalised ticket artwork',
 'Attendance':'Registration and check-in desks',
 'Registration Counters':'Counter configuration and monitoring',
 'Seating Management':'Seat and zone assignment',
 'Reports':'Data export and audit reports'
};
export default function WorkspaceSettings({event,call,onSaved}){
 const [draft,D]=useState(()=>workspaceConfig(event)),[type,P]=useState(()=>workspaceConfig(event).type),[applyAttendance,A]=useState(false),[busy,B]=useState(false),[error,E]=useState(''),[note,N]=useState('');
 const disabled=workspaceModules.filter(m=>!draft.modules.includes(m));
 const order=[...draft.modules,...disabled];
 function toggle(m){D(d=>({...d,modules:d.modules.includes(m)?d.modules.filter(x=>x!==m):[...d.modules,m]}));N('')}
 function move(m,delta){D(d=>{const list=[...d.modules],i=list.indexOf(m),j=i+delta;if(i<1||j<1||j>=list.length)return d;[list[i],list[j]]=[list[j],list[i]];return {...d,modules:list}});N('')}
 async function save(){
  E('');N('');B(true);
  try{const config=validateWorkspaceConfig(draft,event);const r=await call('workspaceSave',{config,applyAttendance});onSaved(r);D(workspaceConfig(r));A(false);N('Workspace saved. The selected event now uses this configuration.')}catch(e){E(e.message)}finally{B(false)}
 }
 return <><section><h2>Event type</h2><p className="muted">Configure the sidebar and dashboard for {event.name}. Other events are unaffected.</p><div className="fields"><label>Event workspace template<select value={type} onChange={e=>P(e.target.value)}>{workspaceTypes.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div><button className="secondary" disabled={busy} onClick={()=>{D(workspacePreset(type));A(false);N('Template loaded. Review the modules and save.');E('')}}>Load workspace template</button><p className="muted">Current selection: {typeName(draft.type)}.</p></section><section><h2>Event workspace modules</h2><p className="muted">Enable, rename and reorder sidebar modules. Hidden modules retain their records and settings. Account permissions and active registration or counter links are not changed.</p><div className="workspace-config-list">{order.map(m=>{
 const enabled=draft.modules.includes(m),i=draft.modules.indexOf(m),fixed=m==='Overview';
 return <div className={'workspace-config-row '+(!enabled?'module-hidden':'')} key={m}><label className="check workspace-config-toggle"><input aria-label={'Show '+defaultModuleName(m,event)} type="checkbox" checked={enabled} disabled={fixed||busy} onChange={()=>toggle(m)}/><span><b>{defaultModuleName(m,event)}</b><small>{descriptions[m]}</small></span></label><label className="workspace-config-name">Sidebar label<input aria-label={'Rename '+defaultModuleName(m,event)} placeholder={defaultModuleName(m,event)} maxLength={60} value={draft.labels[m]||''} disabled={!enabled||busy} onChange={e=>D(d=>({...d,labels:{...d.labels,[m]:e.target.value}}))}/></label><div className="workspace-config-order">{fixed?<span className="muted">Always visible</span>:enabled?<><button className="secondary" aria-label={'Move '+defaultModuleName(m,event)+' up'} title="Move up" disabled={i<=1||busy} onClick={()=>move(m,-1)}>↑</button><button className="secondary" aria-label={'Move '+defaultModuleName(m,event)+' down'} title="Move down" disabled={i===draft.modules.length-1||busy} onClick={()=>move(m,1)}>↓</button></>:<span className="muted">Hidden</span>}</div></div>
 })}</div></section><section><h2>Apply configuration</h2>{draft.type!=='custom'&&<label className="check"><input type="checkbox" checked={applyAttendance} disabled={busy} onChange={e=>A(e.target.checked)}/> Also apply the selected event's attendance template (replaces the current attendance group and verification settings)</label>}<div className="toolbar"><button disabled={busy} onClick={save}>{busy?'Saving…':'Save workspace'}</button><button className="secondary" disabled={busy} onClick={()=>{D(workspaceConfig(event));P(workspaceConfig(event).type);A(false);E('');N('Unsaved changes discarded.')}}>Reset unsaved changes</button></div>{error&&<p className="error" role="alert">{error}</p>}{note&&<p role="status" className="success">{note}</p>}</section></>
}
