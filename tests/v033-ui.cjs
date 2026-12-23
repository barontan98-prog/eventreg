const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const event={id:'sample',name:'Sample Awards Ceremony',inviter_label:'Awardee',categories:['Guest'],workspace_config:{version:1,type:'custom',modules:['Overview','Attendance'],labels:{},features:{qrCodes:false,queueCards:true}},attendance_config:{version:1,participant:{enabled:true,label:'Awardee',verifyFields:[]},groups:[{id:'guest',label:'Guests',fallback:true,showInviter:true,categories:[],enabled:true}]},fields:[]};
const person={id:'t1',name:'Alex Tan',phone:'90000000',category:'NPCC',designation:'HO',area:'3',unit:'Example School',rsvp:'Yes',awards:'Service | 5 Years',promotion:'Captain',team:'Team Alpha',teams:'Team Alpha | Team Beta',queue_serial:'SL-00014'};
let shared={id:null,revision:0};let present=false,fullReads=0,pulseReads=0;
const card={serial:'SL-00014',name:person.name,ug:person.category,awards:['Captain','Service','5 Years','Team Alpha']};
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eventreg-camera-'));
 const file=process.env.QR_VIDEO||path.join(dir,'queue.y4m');
 if(!process.env.QR_VIDEO){const png=path.join(dir,'queue.png');await require('qrcode').toFile(png,'correct-qr',{width:360,margin:4});execFileSync('ffmpeg',['-loglevel','error','-y','-loop','1','-i',png,'-vf','pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p','-t','3','-r','15','-f','yuv4mpegpipe',file])}
 let browser;
 try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+file]});
  const pages=await Promise.all([browser.newPage({viewport:{width:1150,height:800}}),browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,permissions:['camera']})]);const errors=[];
  for(const p of pages){
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/api/eventreg',async route=>{
    const b=route.request().postDataJSON();let data;
    const pulse=()=>({queueEnabled:true,queueCardSync:'2026-12-23T00:00:00Z',sharedDesk:shared,counter:{name:'COUNTER 1',status:'Open',categories:[]},trainee:shared.id?{...person,arrived_at:present?new Date().toISOString():null}:null});
    if(b.action==='counterSession'){if(b.pulse){pulseReads++;data=pulse()}else{fullReads++;data={...pulse(),event,expected:1,arrived:present?1:0,trainees:[{...person,arrived_at:present?new Date().toISOString():null}],rows:[],inviters:[]}}}
    else if(b.action==='counterSelectQueue'){shared={id:b.id,revision:shared.revision+1};data={status:'queue_selected',deskUpdate:pulse()};}
    else if(b.action==='counterQueueVerify'){const status=b.token==='correct-qr'?'queue_verified':'queue_wrong';shared={...shared,status,card:status==='queue_verified'?card:null,revision:shared.revision+1};data={status,card:shared.card,deskUpdate:pulse()};}
    else if(b.action==='counterTrainee'){assert.equal(shared.status,'queue_verified');present=true;shared={...shared,completedAt:new Date().toISOString(),revision:shared.revision+1};setTimeout(()=>{shared={id:null,revision:shared.revision}},5000);data={status:'success',trainee:{...person,arrived_at:new Date().toISOString()}};}
    else throw Error('Unexpected '+b.action);
    await route.fulfill({json:data,status:200});
   });
   await p.goto((process.env.APP_URL||'http://localhost:3010')+'/#counter=c1&event=sample&key=test');
   await p.getByRole('heading',{name:'AWARDEE CHECK-IN'}).waitFor();
  }
  const [a,b]=pages;
  await a.getByPlaceholder('Full or partial name').fill('Alex');
  const start=Date.now();await a.getByRole('button',{name:/Alex Tan/}).click();
  await b.getByText('SL-00014',{exact:true}).waitFor({timeout:4000});
  const syncMs=Date.now()-start;console.log('Shared selection appeared in '+syncMs+'ms (mocked local API)');assert(syncMs<4000);
  assert(pulseReads>0);
  const input=await a.getByPlaceholder('Scan physical queue card').boundingBox(),button=await a.getByRole('button',{name:'Verify card',exact:true}).boundingBox(),camera=await a.getByRole('button',{name:'Use phone camera'}).boundingBox();assert(Math.abs(input.y-button.y)<2&&Math.abs(input.y-camera.y)<2);assert(Math.abs(input.height-button.height)<2);
  assert(await b.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Mobile page must not overflow horizontally');
  assert.equal(await a.getByRole('button',{name:'Check In',exact:true}).isEnabled(),false);
  await b.getByPlaceholder('Scan physical queue card').fill('wrong');await b.getByRole('button',{name:'Verify card',exact:true}).click();
  await b.getByText(/Incorrect queue card/).first().waitFor();
  assert.equal(await b.getByRole('button',{name:'Check In',exact:true}).isEnabled(),false);
  // The phone camera must work even with ordinary attendee QR tools off.
  await b.evaluate(()=>{const devices=navigator.mediaDevices,original=devices.getUserMedia.bind(devices);devices.getUserMedia=()=>Promise.reject(new DOMException('Denied','NotAllowedError'));window.restoreCamera=()=>{devices.getUserMedia=async(...args)=>{const stream=await original(...args);window.queueCameraTracks=stream.getTracks();return stream}}});
  await b.getByRole('button',{name:'Use phone camera'}).click();
  await b.getByText(/Camera permission was denied/).waitFor();
  await b.getByRole('button',{name:'Close camera'}).click();
  await b.evaluate(()=>window.restoreCamera());
  await b.getByRole('button',{name:'Use phone camera'}).click();
  await b.getByText('Queue card matched.',{exact:false}).first().waitFor({timeout:15000});
  await b.locator('.desk-camera video').waitFor({state:'detached'});
  assert(await b.evaluate(()=>window.queueCameraTracks?.length&&window.queueCameraTracks.every(t=>t.readyState==='ended')),'Camera released after scan');

  await a.getByRole('button',{name:'Check In',exact:true}).waitFor();
  await a.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(x=>x.textContent==='Check In'&&!x.disabled),{},{timeout:10000});
  await a.getByRole('button',{name:'Check In',exact:true}).click();
  await a.getByText('Present',{exact:true}).first().waitFor();
  await b.getByText('SL-00014',{exact:true}).first().waitFor({state:'hidden',timeout:11000});
  assert.deepEqual(errors,[]);console.log('Phone camera QR decoding, two-device selection, wrong QR, alignment, check-in and automatic reset passed. Full reads: '+fullReads+'; light reads: '+pulseReads);
 }finally{await browser?.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
