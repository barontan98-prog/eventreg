const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const event={id:'sample',name:'Sample Awards Ceremony',inviter_label:'Awardee',categories:['Guest'],workspace_config:{version:1,type:'custom',modules:['Overview','Attendance'],labels:{},features:{qrCodes:false,queueCards:true}},attendance_config:{version:1,participant:{enabled:true,label:'Awardee',verifyFields:[]},groups:[{id:'guest',label:'Guests',fallback:true,showInviter:true,categories:[],enabled:true}]},fields:[]};
const person={id:'t1',name:'Alex Tan',phone:'90000000',category:'NPCC',designation:'HO',area:'3',unit:'Example School',rsvp:'Yes',awards:'Service | 5 Years',promotion:'Captain',team:'Team Alpha',teams:'Team Alpha | Team Beta',queue_serial:'SL-00014'};
let shared={id:null,revision:0};let present=false;
const card={serial:'SL-00014',name:person.name,ug:person.category,awards:['Captain','Service','5 Years','Team Alpha']};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const pages=await Promise.all([browser.newPage(),browser.newPage()]);const errors=[];
  for(const p of pages){
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/api/eventreg',async route=>{
    const b=route.request().postDataJSON();let data;
    if(b.action==='counterSession')data={event,queueCardSync:'2026-12-23T00:00:00Z',sharedDesk:shared.counterReset?{id:null,revision:shared.revision}:shared,counter:{name:'COUNTER 1',status:'Open'},expected:1,arrived:present?1:0,trainees:[{...person,arrived_at:present?new Date().toISOString():null}],rows:[],inviters:[]};
    else if(b.action==='counterSelectQueue'){shared={id:b.id,revision:shared.revision+1};data={status:'queue_selected'};}
    else if(b.action==='counterQueueVerify'){const status=b.token==='correct-qr'?'queue_verified':'queue_wrong';shared={...shared,status,card:status==='queue_verified'?card:null,revision:shared.revision+1};data={status,card:shared.card};}
    else if(b.action==='counterTrainee'){assert.equal(shared.status,'queue_verified');present=true;shared={...shared,completedAt:new Date().toISOString(),revision:shared.revision+1};setTimeout(()=>{shared={id:null,revision:shared.revision}},5000);data={status:'success',trainee:{...person,arrived_at:new Date().toISOString()}};}
    else throw Error('Unexpected '+b.action);
    await route.fulfill({json:data,status:200});
   });
   await p.goto((process.env.APP_URL||'http://localhost:3010')+'/#counter=c1&event=sample&key=test');
   await p.getByRole('heading',{name:'AWARDEE CHECK-IN'}).waitFor();
  }
  const [a,b]=pages;
  await a.getByPlaceholder('Full or partial name').fill('Alex');
  await a.getByRole('button',{name:/Alex Tan/}).click();
  await b.getByText('SL-00014',{exact:true}).waitFor({timeout:10000});
  assert.equal(await a.getByRole('button',{name:'Check In',exact:true}).isEnabled(),false);
  await b.getByPlaceholder('Scan physical queue card').fill('wrong');await b.getByRole('button',{name:'Verify card',exact:true}).click();
  await b.getByText(/Incorrect queue card/).first().waitFor();
  assert.equal(await b.getByRole('button',{name:'Check In',exact:true}).isEnabled(),false);
  await b.getByPlaceholder('Scan physical queue card').fill('correct-qr');await b.getByRole('button',{name:'Verify card',exact:true}).click();
  await a.getByRole('button',{name:'Check In',exact:true}).waitFor();
  await a.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(x=>x.textContent==='Check In'&&!x.disabled),{},{timeout:10000});
  await a.getByRole('button',{name:'Check In',exact:true}).click();
  await a.getByText('Present',{exact:true}).first().waitFor();
  await b.getByText('SL-00014',{exact:true}).first().waitFor({state:'hidden',timeout:11000});
  assert.deepEqual(errors,[]);console.log('Two-device selection, wrong QR, verification, check-in and automatic reset passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
