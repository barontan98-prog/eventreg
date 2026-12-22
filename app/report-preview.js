'use client';
import {useEffect,useRef,useState} from 'react';
import {renderReportFormat,missingReportFields,REPORT_FORMAT_LIMIT} from './report-format';
import ReportVisualEditor from './report-visual-editor';

export default function ReportPreview({report,text='',editable=false,onSave,filename='SITREP.txt',copyLabel='Copy WhatsApp SITREP',title='Report preview',children}){
 const [draft,setDraft]=useState(null),[previous,setPrevious]=useState(null),[note,setNote]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const live=!!report,editing=editable&&draft!==null;
 const fields=report?.fields||[],format=report?.savedFormat||report?.defaultFormat||'';
 const output=editing?(live?renderReportFormat(draft,fields):draft):live?renderReportFormat(format,fields):text;
 const missing=live?missingReportFields(editing?draft:format,fields):[];
 const begin=()=>{setPrevious(report?.savedFormat??null);setDraft(live?format:text);setError('');setNote('')};
 const cancel=()=>{setDraft(null);setError('');setNote('')};
 async function save(value,expected=previous){if(!onSave||busy)return;setBusy(true);setError('');setNote('');try{await onSave(value,expected);setDraft(null);setNote(value===null?'Default report format restored.':'Report format saved for this event.')}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function copy(){try{await navigator.clipboard.writeText(output);setNote('Report copied.')}catch(e){setError(e.message)}}
 function download(){const url=URL.createObjectURL(new Blob([output],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 return <><h3>{title}</h3>{live&&<p className="muted">{report.savedFormat?'Saved event format':'Default event format'} · Live figures</p>}{editing?<><div className="toolbar report-save-toolbar">{live&&onSave&&<button type="button" disabled={busy||!draft.trim()} onClick={()=>save(draft)}>{busy?'Saving…':'Save report format'}</button>}<button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel edit</button>{live&&<button type="button" className="secondary" disabled={busy} onClick={()=>{if(confirm('Replace the current draft with the default layout?'))setDraft(report.defaultFormat)}}>Use default layout</button>}</div>{live?<><ReportVisualEditor value={draft} onChange={v=>{setDraft(v);setError('');setNote('')}} fields={fields} expansions={report.expansions} disabled={busy}/><h4>Live preview</h4><pre className="sitrep-preview">{output}</pre></>:<textarea aria-label="Edit report preview" className="sitrep-preview report-preview-editor" rows={12} maxLength={REPORT_FORMAT_LIMIT} disabled={busy} value={draft} onChange={e=>setDraft(e.target.value)}/>}</>:<pre className="sitrep-preview">{output}</pre>}{missing.length>0&&<p className="muted">Some live fields are unavailable for this report or role and appear as —. Review the format if the event configuration has changed.</p>}<div className="toolbar">{editable&&!editing&&<><button type="button" className="secondary" onClick={begin}>Edit report preview</button>{live&&report.savedFormat&&onSave&&<button type="button" className="secondary" disabled={busy} onClick={()=>{if(confirm('Restore the default report format for everyone in this event?'))save(null,report.savedFormat)}}>Reset to default format</button>}</>}<button type="button" onClick={copy}>{copyLabel}</button><button type="button" className="secondary" onClick={download}>Export text</button>{children}</div>{error&&<p role="alert" className="error">{error}</p>}{note&&<p role="status">{note}</p>}</>
}

// Admin previews use the same event-scoped server report as other staff, ensuring shared formats and figures.
export function EventReportPreview({call,type='Attendance',editable,onSaved,children,...props}){
 const [report,setReport]=useState(null),[error,setError]=useState('');const callRef=useRef(call),sequence=useRef(0);callRef.current=call;
 async function poll(){const seq=++sequence.current;try{const r=await callRef.current('staffSummary');if(seq!==sequence.current)return;const next=r.sitreps?.[type]?.report;if(!next)throw Error('Report unavailable.');setReport(next);setError('')}catch(e){if(seq===sequence.current){setReport(null);setError(e.message)}}}
 useEffect(()=>{poll();const timer=setInterval(poll,5000);return()=>{sequence.current++;clearInterval(timer)}},[type]);
 async function save(format,previous){const saved=await callRef.current('sitrepFormatSave',{type,format,previous});sequence.current++;setReport(old=>old?{...old,savedFormat:saved.reportFormats?.[type]||null}:old);onSaved?.(saved);await poll()}
 return <>{report?<ReportPreview {...props} report={report} editable={editable} onSave={save}>{children}</ReportPreview>:<><h3>Report preview</h3><p role={error?'alert':'status'} className={error?'error':'muted'}>{error||'Loading live report…'}</p>{error&&<button type="button" className="secondary" onClick={poll}>Retry</button>}{children}</>}</>
}
