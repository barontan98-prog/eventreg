'use client'
import {useEffect,useState} from 'react'
import {AccountGate} from '../accounts-ui'

const stage='https://stagemanagement.vercel.app'
const labels={promotions:'Promotions',awards:'Awards',teams:'Team representatives only'}
function openReview(data){
 const target=decodeURIComponent(window.location.hash.slice(1))||stage
 if(target!==stage){
  throw Error('Open QR Generator at stagemanagement.vercel.app and start again.')
 }
 const parent=window.opener,requestId=crypto.randomUUID()
 return new Promise((resolve,reject)=>{
  function finish(error){
   clearTimeout(timer)
   window.removeEventListener('message',receive)
   if(error)reject(error)
   else resolve()
  }
  function receive(e){
   if(e.source!==parent||e.origin!==target||e.data?.requestId!==requestId)return
   if(e.data.type==='stage-review-open')finish()
   if(e.data.type==='stage-review-error')finish(Error('Stage Management could not open the review. Check the message in QR Generator. No cards were saved.'))
  }
  const timer=setTimeout(()=>finish(Error('Review not confirmed. Check QR Generator. If no review is visible, refresh Stage Management and start again. No cards were saved.')),12000)
  window.addEventListener('message',receive)
  try{parent.postMessage({type:'stage-import-v1',data,requestId},target)}
  catch{finish(Error('Connection lost. Start again from QR Generator.'))}
 })
}
export default function Stage(){
 return <AccountGate render={(session,logout)=><Picker key={session.key} session={session} logout={logout}/>}/>
}
function Picker({session,logout}){
 const [sync,setSync]=useState(false),[manifest,setManifest]=useState(null)
 useEffect(()=>{
  if(new URLSearchParams(location.search).get('mode')!=='queue-sync')return
  setSync(true)
  const parent=window.opener
  if(!parent)return
  function receive(e){if(e.source===parent&&e.origin===stage&&e.data?.type==='queue-sync-data')setManifest(e.data.payload)}
  window.addEventListener('message',receive)
  parent.postMessage({type:'queue-sync-ready'},stage)
  return()=>window.removeEventListener('message',receive)
 },[])
 const [events,setEvents]=useState([]),[event,setEvent]=useState(''),[menu,setMenu]=useState([]),[selected,select]=useState([]),[busy,setBusy]=useState(true),[msg,say]=useState('')
 async function request(action,data={}){
  const res=await fetch('/api/stage',{method:'POST',headers:{'Content-Type':'application/json','x-eventreg-key':session.key},body:JSON.stringify({action,...data}),cache:'no-store'})
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Request failed')
  return body
 }
 useEffect(()=>{
  let active=true
  request('events').then(list=>{if(active){setEvents(list);if(!list.length)say('No accessible events.')}}).catch(e=>active&&say(e.message)).finally(()=>active&&setBusy(false))
  return ()=>{active=false}
 },[])
 async function load(id){
  setEvent(id);setMenu([]);select([]);say('')
  if(!id)return
  setBusy(true)
  try{const list=await request('catalogue',{event:id});setMenu(list);if(!list.length)say('No configured awards or promotions.')}
  catch(e){say(e.message)}finally{setBusy(false)}
 }
 async function send(){
  setBusy(true);say('')
  try{
   if(!window.opener||window.opener.closed)throw Error('Start from Stage Management → QR Generator → Retrieve from EventReg.')
   const data=await request('retrieve',{event,selected})
   if(!data.rows.length)throw Error('No eligible recipients. '+data.skipped+' blank names skipped.')
   say('Opening the review in Stage Management…')
   await openReview(data)
   say('Return to Stage Management to review '+data.rows.length+' recipients. No cards have been saved yet.')
   window.opener?.focus()
   window.close()
  }catch(e){say(e.message)}finally{setBusy(false)}
 }
 async function syncCards(){
  setBusy(true);say('')
  try{
   const cards=(manifest?.cards||[]).filter(c=>c.ref.startsWith(event+'/'))
   if(!cards.length&&!window.confirm('Clear the previous queue-card mapping for this event? No attendance will be changed.'))return
   const result=await request('syncQueueCards',{event,cards,ceremony:manifest.ceremony})
   say('Synced '+result.count+' cards. '+result.mismatches+' require Registration IC review. Re-sync after card changes.')
   window.opener?.postMessage({type:'queue-sync-complete',result},stage)
  }catch(e){say(e.message)}finally{setBusy(false)}
 }
 if(sync)return <main style={{maxWidth:760,margin:'auto',padding:24,display:'block'}}><h1>Sync queue cards to EventReg</h1><p>Choose the matching awardee event. This replaces its previous queue-card mapping with the current Stage Management snapshot. Attendance and nominal rolls are not modified.</p><select aria-label="EventReg event" value={event} onChange={e=>setEvent(e.target.value)} disabled={busy}><option value="">Select event</option>{events.filter(e=>manifest&&(e.queueCeremony===manifest.ceremony||manifest.cards.some(c=>c.ref.startsWith(e.id+'/')))).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select><p>{manifest?manifest.cards.filter(c=>c.ref.startsWith(event+'/')).length+' linked cards for selected event':'Waiting for Stage Management…'}</p><p role="status">{msg}</p><button disabled={busy||!event||!manifest} onClick={syncCards}>Confirm sync</button> <button className="secondary" onClick={()=>window.close()}>Close</button></main>
 return <main style={{maxWidth:760,margin:'auto',padding:24,display:'block'}}>
  <button style={{float:'right'}} onClick={()=>logout()}>Sign out</button>
  <h1>Queue cards</h1><p>Choose the presentations that require a card. Only matching names, UGs and selected presentations will be sent to Stage Management with a record reference for duplicate checks.</p>
  <select aria-label="EventReg event" style={{width:'100%'}} disabled={busy} value={event} onChange={e=>load(e.target.value)}><option value="">Select event</option>{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select>
  {Array.from(new Set(menu.map(x=>x.ug))).map(ug=><section key={ug} style={{margin:'20px 0',padding:18,border:'1px solid #73738466',borderRadius:12}}>
   <h2>{ug}</h2>{Object.entries(labels).map(([kind,title])=>{
    const items=menu.filter(x=>x.ug===ug&&x.kind===kind)
    if(!items.length)return null
    const ids=items.map(x=>x.id),all=ids.every(id=>selected.includes(id))
    return <div key={kind}><h3>{title} <button disabled={busy} onClick={()=>select(old=>all?old.filter(id=>!ids.includes(id)):[...new Set([...old,...ids])])}>{all?'Clear':'Select all'}</button></h3>
     {items.map(x=><label key={x.id} style={{display:'flex',alignItems:'center',gap:10,padding:'7px 0'}}><input style={{width:18,height:18,flex:'none'}} type="checkbox" disabled={busy} checked={selected.includes(x.id)} onChange={e=>select(e.target.checked?[...selected,x.id]:selected.filter(id=>id!==x.id))}/>{x.label}</label>)}</div>
   })}</section>)}
  <p role="status">{busy&&!msg?'Loading…':msg}</p>
  <button disabled={busy||!selected.length} onClick={send}>Retrieve selected ({selected.length})</button>
 </main>
}
