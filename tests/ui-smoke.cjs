/* Local-only smoke test against a running EventReg app. All API calls are intercepted.
   No real guests, accounts, events or database are accessed. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const event={id:'sample-event',name:'Annual Awards Ceremony',venue:'Main Auditorium',event_date:'2026-12-04',fields:[],categories:['Guest','VIP','Family'],quota:3,inviter_label:'Awardee',organisation_mode:'optional',public_open:true,trainee_open:true,roster_fields:[]};
const trainees=[{id:'t1',name:'Sample Awardee',quota:3,artwork_number:'001',details:{}}];
const guests=[{id:'g1',name:'Sample Guest',category:'Guest',trainee_id:'t1',inviter_name:'Sample Awardee',organisation:'',seat:'A12',arrived_at:'2026-12-04T09:30:00Z',token:'mock-guest-1',details:{}},{id:'g2',name:'Sample VIP',category:'VIP',organisation:'',seat:'B01',token:'mock-guest-2',details:{}}];
const profile={id:'mock-coordinator',name:'Sample Coordinator',role:'coordinator',role_name:'Event Coordinator',permissions:[],active:true,event_id:null,counter_id:null,usher_id:null,zone_id:null,must_change_password:false};
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const exceptions=[];page.on('pageerror', e=>exceptions.push(e.message));
  await page.route('**/api/eventreg',async route=>{
   const b=route.request().postDataJSON();const responses={accountStatus:{setupRequired:false},accountLogin:{profile,key:'mock',expires_at:Math.floor(Date.now()/1000)+3600},accountMe:profile,events:[event],list:guests,trainees,publicEvent:event,inviters:trainees,inviterInfo:{remaining:3},deskSession:{event,trainees,rows:guests,expected:3,arrived:1},accountLogout:{}};
   await route.fulfill({json:responses[b.action]??[],status:200});
  });
  await page.goto(process.env.APP_URL||'http://localhost:3010');
  await page.getByRole('heading',{name:'Sign in to EventReg'}).waitFor();
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+'/sign-in.png'});
  await page.getByLabel('Username or email').fill('mock');
  await page.getByLabel('Password',{exact:true}).fill('mock-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByText('Attendance by category',{exact:true}).waitFor();
  await page.getByText('Sample Coordinator',{exact:true}).waitFor();
  await page.locator('.overview-metrics strong').last().waitFor();
  await page.waitForFunction(()=>document.querySelector('.overview-metrics strong')?.textContent==='2');
  assert.equal(await page.locator('.overview-metrics strong').first().textContent(),'2');
  assert.equal(await page.locator('.overview-metrics strong').nth(1).textContent(),'1');
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+'/overview.png',fullPage:true});
  await page.getByRole('navigation',{name:'Workspace'}).getByRole('button',{name:'Guests',exact:true}).click();
  await page.getByRole('heading',{name:'Guest Registry',exact:true}).waitFor();
  await page.getByText('Sample Guest',{exact:true}).waitFor();
  await page.getByRole('button',{name:'+ Add guest'}).click();
  await page.getByLabel('Full name').waitFor();
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+'/guest-registry.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Menu'}).click();
  await page.getByRole('navigation',{name:'Workspace'}).getByRole('button',{name:'Attendance',exact:true}).click();
  await page.getByRole('heading',{name:'Attendance Control Centre'}).waitFor();
  await page.getByLabel('Search by awardee name').fill('Sample');
  await page.getByRole('button',{name:'Sample Awardee'}).click();
  await page.getByRole('heading',{name:'Invited guests'}).waitFor();
  assert.equal(await page.getByRole('checkbox',{name:'Present'}).isChecked(),true);
  await page.getByRole('button',{name:'School leaders',exact:true}).click();
  await page.getByRole('heading',{name:'SCHOOL LEADER CHECK-IN'}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'AWARDEE CHECK-IN'}).count(),0);
  await page.getByRole('button',{name:'Participants & guests'}).click();
  assert.equal(await page.getByRole('button',{name:'Menu'}).getAttribute('aria-expanded'),'false');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile workspace overflow');
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+'/mobile-attendance.png',fullPage:true});
  await page.goto((process.env.APP_URL||'http://localhost:3010')+'/?event=sample-event&form=guest');
  await page.getByRole('heading',{name:'Guest Registration'}).waitFor();
  await page.getByLabel('Awardee',{exact:true}).selectOption('t1');
  await page.getByLabel('Full name').waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'mobile public form overflow');
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:process.env.UI_SCREENSHOTS+'/mobile-registration.png',fullPage:true});
  assert.deepEqual(exceptions,[]);
  console.log('PASS: sign-in, overview counts, guest registry/edit form, mobile menu/attendance, and mobile public registration.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
