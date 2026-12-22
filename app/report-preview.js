'use client';
import {useState} from 'react';

export default function ReportPreview({text,editable=false,filename='SITREP.txt',copyLabel='Copy WhatsApp SITREP',title='Report preview',children}){
 const [draft,setDraft]=useState(null),[note,setNote]=useState('');
 const editing=editable&&draft!==null,output=editing?draft:text;
 async function copy(){try{await navigator.clipboard.writeText(output);setNote('Report copied.')}catch(e){setNote(e.message)}}
 function download(){
  const url=URL.createObjectURL(new Blob([output],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <><h3>{title}</h3>{editing?<><p className="muted">Rearrange, cut and paste, or edit the text below. This is a snapshot; live attendance figures are unchanged. Reset to use the latest live report.</p><textarea aria-label="Edit report preview" className="sitrep-preview report-preview-editor" rows={Math.min(30,Math.max(12,output.split('\n').length+1))} value={output} onChange={e=>{setDraft(e.target.value);setNote('')}}/></>:<pre className="sitrep-preview">{output}</pre>}<div className="toolbar">{editable&&(editing?<button type="button" className="secondary" onClick={()=>{setDraft(null);setNote('Live report restored.')}}>Reset to live report</button>:<button type="button" className="secondary" onClick={()=>{setDraft(text);setNote('')}}>Edit report preview</button>)}<button type="button" onClick={copy}>{copyLabel}</button><button type="button" className="secondary" onClick={download}>Export text</button>{children}</div>{note&&<p role="status">{note}</p>}</>
}
