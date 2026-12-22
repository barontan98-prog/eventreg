import {createClient} from '@supabase/supabase-js'
import {accountActor} from '../eventreg/accounts'
import {eventAccess,isEventManager,isSuperAdmin} from '../../access-model'
import {catalogOf,splitList,catalogValue} from '../../awards-model'

const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const fail=(error,status=400)=>reply({error},status)
const key=v=>String(v||'').trim().replace(/\s+/g,' ').toLowerCase()
const ok=r=>{if(r.error)throw r.error;return r.data}
const options=e=>catalogOf(e).corps.flatMap(g=>['promotions','awards','teams'].flatMap(kind=>
 g[kind].map(label=>({ug:g.name,kind,label,id:JSON.stringify([g.name,kind,label])}))))
function project(t,selected){
 const name=String(t.name||'').replace(/[\u200B-\u200D\uFEFF]/g,'').trim()
 const ug=catalogValue(t.details,'UG')
 const has=(field,label)=>splitList(catalogValue(t.details,field)).some(v=>key(v)===key(label))
 const awards=selected.filter(x=>key(ug)===key(x.ug)&&(x.kind==='teams'
  ?has('Team Awards',x.label)&&has('Team Award Representative',x.label)
  :has(x.kind==='awards'?'Awards':'Promotion',x.label)))
 if(!awards.length)return null
 if(!name)return {blank:true}
 return {id:t.id,person:name,ug:awards[0].ug,awards:awards.map(x=>x.label)}
}
export async function POST(req){
 try{
  const token=req.headers.get('x-eventreg-key')||''
  if(!token.startsWith('acct:'))return fail('Sign in to EventReg.',401)
  const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const actor=await accountActor(db,token)
  if(!actor?.active||actor.must_change_password||!isEventManager(actor))return fail('A current EventReg Super Admin or Event Coordinator account is required.',403)
  const {action,event,selected}=await req.json()
  if(action==='events'){
   let q=db.from('events').select('id,name').order('created_at',{ascending:false})
   if(!isSuperAdmin(actor)){
    if(!actor.event_ids?.length)return reply([])
    q=q.in('id',actor.event_ids)
   }
   return reply(ok(await q).filter(e=>eventAccess(actor,e.id)))
  }
  if(!event||!eventAccess(actor,event))return fail('No access to this event.',403)
  const e=ok(await db.from('events').select('id,name,workspace_config').eq('id',event).single())
  if(!catalogOf(e).enabled)return fail('Enable and configure the awards catalogue for this event first.')
  const menu=options(e)
  if(action==='catalogue')return reply(menu)
  if(action!=='retrieve'||!Array.isArray(selected)||!selected.length)return fail('Select at least one presentation.')
  const ids=new Set(selected),chosen=menu.filter(x=>ids.has(x.id))
  if(chosen.length!==selected.length)return fail('The catalogue changed. Reopen the event.')
  if(new Set(chosen.map(x=>JSON.stringify([key(x.ug),key(x.label)]))).size!==chosen.length)return fail('Selected categories have identical names within a UG. Rename one or select only one.')
  const rows=[]
  let skipped=0
  for(let i=0;;i+=500){
   const page=ok(await db.from('trainees').select('id,name,details').eq('event_id',event).order('id').range(i,i+499))
   for(const t of page){
    const match=project(t,chosen)
    if(match?.blank)skipped++
    else if(match)rows.push(match)
   }
   if(page.length<500)break
  }
  return reply({event:e.id,title:e.name,rows,skipped,order:chosen.map(x=>[x.ug,x.label])})
 }catch{return fail('Unable to load the event. Check your session and retry.',500)}
}
