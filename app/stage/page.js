'use client'
import {useEffect,useState} from 'react'
import {AccountGate} from '../accounts-ui'

const stage='https://stagemanagement.vercel.app'
const labels={promotions:'Promotions',awards:'Awards',teams:'Team representatives only'}
export default function Stage(){
 return <AccountGate render={(session,logout)=><Picker key={session.key} session={session} logout={logout}/>}/>
}
function Picker({session,logout}){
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
   window.opener.postMessage({type:'stage-import-v1',data},stage)
   say('Return to Stage Management to review '+data.rows.length+' recipients. No cards have been saved yet.')
   window.opener.focus()
  }catch(e){say(e.message)}finally{setBusy(false)}
 }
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
  <p role="status">{busy?'Loading…':msg}</p>
  <button disabled={busy||!selected.length} onClick={send}>Retrieve selected ({selected.length})</button>
 </main>
}
