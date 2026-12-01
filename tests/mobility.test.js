const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createMobilityService}=require('../modules/mobility-service');
const {findRedRings,speedCandidate}=require('../public/assets/vision-tools');
function fixture(options={}){
  let clock=1800000000000,fail=false,saves=0;
  const owner={id:'owner',name:'Owner',role:'driver'},driver={id:'driver',name:'Driver',role:'driver'},other={id:'other',name:'Other',role:'driver'},admin={id:'admin',name:'Admin',role:'admin'};
  const users=new Map([owner,driver,other,admin].map(x=>[x.id,x])),jobs=[];
  const service=createMobilityService({users,jobs,now:()=>clock,persist:async()=>{saves++;if(fail)throw Error('Database unreachable');},...options});
  const call=(user,path,body,query)=>service.handle({user,path,method:body===undefined?'GET':'POST',body,query:new URLSearchParams(query)});
  return {service,call,owner,driver,other,admin,jobs,clock:()=>clock,advance:n=>clock+=n,fail:v=>fail=v,saves:()=>saves};
}
test('profiles, trips and plans are scoped to the authenticated account',async()=>{
  const f=fixture();
  assert.equal((await f.call(null,'profile')).status,401);
  await f.call(f.owner,'profile',{places:{home:{label:'Home',coords:[5,52]}},settings:{theme:'mint'}});
  assert.equal((await f.call(f.other,'profile')).data.places.home,undefined);
  const t=await f.call(f.owner,'trip',{start:f.clock()-60000,end:f.clock(),meters:1000,kind:'Zakelijk',destination:'Office'});
  assert.equal(t.status,200);
  assert.equal((await f.call(f.other,'trip',{...t.data,meters:2000})).status,403);
  assert.equal((await f.call(f.other,'trip-delete',{id:t.data.id})).status,404);
  assert.deepEqual((await f.call(f.other,'trips')).data,[]);
  const plan=await f.call(f.owner,'plan',{name:'Work',stops:[{label:'A',coords:[5,52]},{label:'B',coords:[5.1,52.1]}]});
  assert.equal(plan.status,200);
  assert.equal((await f.call(f.other,'plan-delete',{id:plan.data.id})).status,404);
});
test('a company invite grants only its role, and outsiders cannot access team or fleet data',async()=>{
  const f=fixture();
  const company=(await f.call(f.owner,'company',{name:'Example team'})).data;
  const invite=(await f.call(f.owner,'invite',{companyId:company.id,role:'driver'})).data;
  assert.equal((await f.call(f.driver,'join',{code:invite.code})).status,200);
  assert.equal((await f.call(f.other,'fleet',undefined,{company:company.id})).status,403);
  assert.equal((await f.call(f.driver,'fleet',undefined,{company:company.id})).status,403);
  assert.equal((await f.call(f.driver,'invite',{companyId:company.id})).status,403);
  assert.equal((await f.call(f.other,'vehicle',{companyId:company.id,name:'Wrong',type:'van'})).status,403);
  const vehicle=await f.call(f.owner,'vehicle',{companyId:company.id,name:'Van',type:'van',plate:'TEST',odometer:12});
  assert.equal(vehicle.status,200);
  const wrong=await f.call(f.owner,'job',{companyId:company.id,driver:f.other.id,details:{Klant:'Customer','Laadadres / werkadres':'Test street'}});
  assert.equal(wrong.status,400);
  assert.equal((await f.call(f.owner,'job',{companyId:company.id,driver:f.driver.id,details:{Klant:'Customer','Laadadres / werkadres':'Test street'}})).status,200);
  assert.equal((await f.call(f.driver,'jobs')).data.length,1);
  f.advance(8*86400000);
  assert.equal((await f.call(f.other,'join',{code:invite.code})).status,400);
});
test('fleet tracking requires explicit self-consent, rejects stale fixes and stops sharing',async()=>{
  const f=fixture(),company=(await f.call(f.owner,'company',{name:'Team'})).data;
  const invite=(await f.call(f.owner,'invite',{companyId:company.id})).data;
  await f.call(f.driver,'join',{code:invite.code});
  const position={coords:[5,52],accuracy:8,timestamp:f.clock(),speed:2};
  assert.equal((await f.call(f.driver,'position',position)).status,403);
  await f.call(f.driver,'sharing',{enabled:true,companyId:company.id});
  assert.equal((await f.call(f.driver,'position',{...position,timestamp:f.clock()-100000})).status,400);
  assert.equal((await f.call(f.driver,'position',position)).status,200);
  const current=(await f.call(f.owner,'fleet',undefined,{company:company.id})).data;
  assert.equal(current.length,1);assert.equal(current[0].status,'Onderweg');
  f.advance(100000);
  assert.equal((await f.call(f.owner,'fleet',undefined,{company:company.id})).data[0].stale,true);
  await f.call(f.driver,'sharing',{enabled:false});
  assert.equal((await f.call(f.owner,'fleet',undefined,{company:company.id})).data.length,0);
});
test('normal navigation remains free and only admins may grant paid access',async()=>{
  const f=fixture();
  assert.equal((await f.call(f.owner,'admin')).status,403);
  assert.equal((await f.call(f.owner,'admin-grant',{userId:'owner',features:['vision'],expires:f.clock()+86400000})).status,403);
  assert.equal((await f.call(f.admin,'admin-catalog',{id:'basic-car',priceCents:500})).status,400);
  assert.equal((await f.call(f.admin,'admin-catalog',{id:'basic-foot',priceCents:500})).status,400);
  const grant=await f.call(f.admin,'admin-grant',{userId:f.owner.id,features:['vision','professional'],expires:f.clock()+86400000,category:'truck'});
  assert.equal(grant.status,200);
  assert.equal(f.service.allows(f.owner,'professional','truck'),true);
  assert.equal(f.service.allows(f.owner,'professional','bus'),false);
  assert.equal((await f.call(f.owner,'entitlements')).data.vision.active,true);
  f.advance(2*86400000);
  assert.equal(f.service.allows(f.owner,'professional','truck'),false);
  assert.equal((await f.call(f.owner,'entitlements')).data.vision.active,false);
});
test('activation codes cannot be redeemed twice or oversubscribed by concurrent requests',async()=>{
  const f=fixture();
  await f.call(f.admin,'admin-coupon',{code:'TRYVISION',days:7,uses:1,features:['vision']});
  const results=await Promise.all([f.call(f.owner,'redeem',{code:'TRYVISION'}),f.call(f.driver,'redeem',{code:'TRYVISION'})]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,400]);
  f.advance(4000);
  assert.equal((await f.call(f.owner,'redeem',{code:'TRYVISION'})).status,400);
});
test('configured paid business features require a grant, including the company owner grant',async()=>{
  const f=fixture(),company=(await f.call(f.owner,'company',{name:'Team'})).data;
  await f.call(f.admin,'admin-catalog',{id:'business',priceCents:999,enabled:true});
  assert.equal((await f.call(f.owner,'trip',{start:f.clock()-60000,end:f.clock(),meters:10})).status,403);
  assert.equal((await f.call(f.owner,'fleet',undefined,{company:company.id})).status,403);
  await f.call(f.admin,'admin-grant',{userId:f.owner.id,features:['fleet','business','trips'],expires:f.clock()+86400000});
  assert.equal((await f.call(f.owner,'fleet',undefined,{company:company.id})).status,200);
  assert.equal((await f.call(f.owner,'trip',{start:f.clock()-60000,end:f.clock(),meters:10})).status,200);
});
test('native address search validates coordinates and caches upstream results',async()=>{
  let calls=0;const f=fixture({fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({features:[{geometry:{coordinates:[5,52]},properties:{name:'Station',city:'Utrecht',country:'Nederland'}},{geometry:{coordinates:[999,999]},properties:{name:'Invalid'}}]})};}});
  assert.deepEqual((await f.call(null,'search',undefined,{q:'Ut'})).data.items,[]);
  const first=await f.call(null,'search',undefined,{q:'Utrecht'});assert.equal(first.status,200);assert.equal(first.data.items.length,1);
  assert.equal((await f.call(null,'search',undefined,{q:'Utrecht'})).data.items[0].label,'Station, Utrecht, Nederland');assert.equal(calls,1);
});
test('reports expire and users can only remove their own reports',async()=>{
  const f=fixture(),r=(await f.call(f.owner,'report',{type:'traffic',coords:[5,52],note:'Example'})).data;
  const list=(await f.call(null,'reports',undefined,{lon:'5',lat:'52'})).data;
  assert.equal(list.length,1);assert.equal(list[0].userId,undefined);
  assert.equal((await f.call(f.other,'report-delete',{id:r.id})).status,403);
  await f.call(f.driver,'report-confirm',{id:r.id});
  assert.equal((await f.call(null,'reports',undefined,{lon:'5',lat:'52'})).data[0].confirmed,1);
  f.advance(31*60000);
  assert.equal((await f.call(null,'reports',undefined,{lon:'5',lat:'52'})).data.length,0);
});
test('a parking timer does not claim to pay parking and cannot be duplicated',async()=>{
  const f=fixture(),p=await f.call(f.owner,'parking-start',{name:'Example parking',coords:[5,52],remindMinutes:30});
  assert.equal(p.data.payment,false);
  assert.equal((await f.call(f.owner,'parking-start',{name:'Duplicate',coords:[5,52]})).status,409);
  assert.equal((await f.call(f.other,'parking-stop',{id:p.data.id})).status,404);
  f.advance(60000);assert.equal((await f.call(f.owner,'parking-stop',{id:p.data.id})).data.end,f.clock());
});
test('database failure rolls back a write and state survives load/snapshot',async()=>{
  const f=fixture();f.fail(true);
  assert.equal((await f.call(f.owner,'company',{name:'Not saved'})).status,503);
  assert.equal((await f.call(f.owner,'companies')).data.length,0);
  f.fail(false);await f.call(f.owner,'company',{name:'Saved team'});
  const g=fixture();g.service.load(structuredClone(f.service.snapshot()));
  assert.equal((await g.call(g.owner,'companies')).data[0].name,'Saved team');
});
test('nearby requests are validated, cached, sorted and clearly lack live occupancy',async()=>{
  let requests=0;
  const f=fixture({fetchImpl:async(url)=>{if(url.includes('photon.komoot.io'))return {ok:false};requests++;return {ok:true,json:async()=>({elements:[{id:1,type:'node',lon:5.001,lat:52,tags:{name:'Public parking',fee:'yes'}},{id:2,type:'node',lon:5,lat:52,tags:{name:'Private',access:'private'}}]})};}});
  assert.equal((await f.call(null,'nearby',{coords:[999,52],category:'parking'})).status,400);
  const b={coords:[5,52],category:'parking',radius:3000};
  const one=(await f.call(null,'nearby',b)).data;
  const two=(await f.call(null,'nearby',b)).data;
  assert.equal(one.items.length,1);assert.equal(one.items[0].name,'Public parking');assert.equal(one.liveAvailability,false);assert.equal(two.cached,true);assert.equal(requests,1);
});
test('camera scan finds a red-ring candidate and never accepts arbitrary OCR digits',()=>{
  const width=160,height=160,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const n=(y*width+x)*4,r=Math.hypot(x-80,y-80),color=r>35&&r<43?[230,20,25]:[240,240,240];data.set([...color,255],n);}
  assert.equal(findRedRings({data,width,height}).length,1);
  assert.deepEqual(speedCandidate(' 50\n',90),{value:50,confidence:90});
  assert.equal(speedCandidate('500',99),null);assert.equal(speedCandidate('50 80',99),null);assert.equal(speedCandidate('80',30),null);
});

const proofImage='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
async function teamFixture(){
  const f=fixture(),company=(await f.call(f.owner,'company',{name:'Team'})).data;
  const invite=(await f.call(f.owner,'invite',{companyId:company.id})).data;
  await f.call(f.driver,'join',{code:invite.code});
  const job=(await f.call(f.owner,'job',{companyId:company.id,driver:f.driver.id,details:{Klant:'Customer','Laadadres / werkadres':'Test street',Referentie:'REF1'}})).data;
  return {...f,company,job};
}
test('work-order steps are sequential, audited and require the assigned driver and proof',async()=>{
  const f=await teamFixture();
  assert.equal((await f.call(f.owner,'job-status',{id:f.job.id,status:'Geaccepteerd'})).status,403);
  assert.equal((await f.call(f.other,'job-note',{id:f.job.id,note:'Outsider'})).status,403);
  assert.equal((await f.call(f.driver,'job-status',{id:f.job.id,status:'Uitgevoerd'})).status,409);
  assert.equal((await f.call(f.driver,'job-proof',{id:f.job.id,signer:'Receiver',signature:proofImage})).status,409);
  const accepts=await Promise.all([f.call(f.driver,'job-status',{id:f.job.id,status:'Geaccepteerd'}),f.call(f.driver,'job-status',{id:f.job.id,status:'Geaccepteerd'})]);
  assert.deepEqual(accepts.map(r=>r.status).sort(),[200,409]);
  f.advance(60000);await f.call(f.driver,'job-status',{id:f.job.id,status:'Aangekomen'});
  await f.call(f.driver,'job-note',{id:f.job.id,note:'Unloading agreed'});
  f.advance(60000);await f.call(f.driver,'job-status',{id:f.job.id,status:'Uitgevoerd'});
  assert.equal((await f.call(f.driver,'job-status',{id:f.job.id,status:'Afgerond'})).status,400);
  const signed=await f.call(f.driver,'job-proof',{id:f.job.id,signer:'Receiver',notes:'Delivered',signature:proofImage,photo:proofImage});
  assert.equal(signed.status,200);assert.equal(signed.data.proof.signedAt,new Date(f.clock()).toISOString());
  assert.equal((await f.call(f.driver,'job-proof',{id:f.job.id,signer:'Replacement',signature:proofImage})).status,409);
  const done=await f.call(f.driver,'job-status',{id:f.job.id,status:'Afgerond'});
  assert.equal(done.status,200);assert.deepEqual(done.data.history.map(h=>h.type),['created','status','status','note','status','proof','status']);
  assert.equal(done.data.history.at(-1).name,'Driver');
  assert.equal((await f.call(f.driver,'job-status',{id:f.job.id})).status,409);
  assert.equal((await f.call(f.driver,'jobs')).data[0].status,'Afgerond');
  assert.equal((await f.call(f.driver,'job-note',{id:f.job.id,note:'Too late'})).status,409);
});
test('only planners can cancel open work, and an offboarded member stops sharing',async()=>{
  const f=await teamFixture();
  await f.call(f.driver,'sharing',{enabled:true,companyId:f.company.id});
  await f.call(f.driver,'position',{coords:[5,52],accuracy:8,timestamp:f.clock()});
  assert.equal((await f.call(f.owner,'member-remove',{companyId:f.company.id,userId:f.driver.id})).status,409);
  assert.equal((await f.call(f.driver,'job-cancel',{id:f.job.id,reason:'Not allowed'})).status,403);
  assert.equal((await f.call(f.owner,'job-cancel',{id:f.job.id,reason:''})).status,400);
  const cancelled=await f.call(f.owner,'job-cancel',{id:f.job.id,reason:'Customer cancelled'});
  assert.equal(cancelled.data.status,'Geannuleerd');assert.equal(cancelled.data.history.at(-1).note,'Customer cancelled');
  assert.equal((await f.call(f.driver,'job-status',{id:f.job.id,status:'Geaccepteerd'})).status,409);
  assert.equal((await f.call(f.owner,'member-remove',{companyId:f.company.id,userId:f.driver.id})).status,200);
  assert.equal((await f.call(f.driver,'tracking')).data.enabled,false);
  assert.deepEqual((await f.call(f.owner,'fleet',undefined,{company:f.company.id})).data,[]);
  assert.equal((await f.call(f.driver,'jobs',undefined,{company:f.company.id})).status,403);
});
test('owner controls planner roles and invitation codes are single-use and revocable',async()=>{
  const f=await teamFixture();
  assert.equal((await f.call(f.driver,'member-role',{companyId:f.company.id,userId:f.driver.id,role:'planner'})).status,403);
  assert.equal((await f.call(f.owner,'member-role',{companyId:f.company.id,userId:f.owner.id,role:'driver'})).status,400);
  await f.call(f.owner,'member-role',{companyId:f.company.id,userId:f.driver.id,role:'planner'});
  assert.equal((await f.call(f.driver,'invite',{companyId:f.company.id,role:'planner'})).status,403);
  const invite=(await f.call(f.driver,'invite',{companyId:f.company.id,role:'driver'})).data;
  assert.equal(invite.maxUses,1);assert.equal((await f.call(f.other,'join',{code:invite.code})).status,200);
  const invitations=(await f.call(f.owner,'invites',undefined,{company:f.company.id})).data;
  assert.equal(invitations.find(x=>x.id===invite.id).active,false);assert.equal(invitations[0].hash,undefined);
  const next=(await f.call(f.owner,'invite',{companyId:f.company.id})).data;
  await f.call(f.owner,'invite-revoke',{companyId:f.company.id,id:next.id});
  f.advance(3000);assert.equal((await f.call(f.other,'join',{code:next.code})).status,400);
});
test('expenses use integer cents, private photos and account-owned linked trips',async()=>{
  const f=fixture(),trip=(await f.call(f.owner,'trip',{start:f.clock()-60000,end:f.clock(),meters:1234})).data;
  const expense={date:'2026-11-30',amountCents:1234,category:'fuel',vendor:'Station',kind:'Zakelijk',tripId:trip.id,receipt:proofImage,note:'Receipt'};
  assert.equal((await f.call(null,'expense',expense)).status,401);
  assert.equal((await f.call(f.other,'expense',expense)).status,400);
  for(const change of [{amountCents:12.34},{amountCents:-1},{date:'2026-02-30'},{category:'made-up'},{receipt:'data:image/svg+xml;base64,AAAA'}])assert.equal((await f.call(f.owner,'expense',{...expense,...change})).status,400);
  const saved=await f.call(f.owner,'expense',expense);assert.equal(saved.status,200);
  const list=(await f.call(f.owner,'expenses')).data;assert.equal(list[0].amountCents,1234);assert.equal(list[0].hasReceipt,true);assert.equal(list[0].receipt,undefined);
  assert.deepEqual((await f.call(f.other,'expenses')).data,[]);
  assert.equal((await f.call(f.other,'expense',undefined,{id:saved.data.id})).status,404);
  assert.equal((await f.call(f.other,'expense-delete',{id:saved.data.id})).status,404);
  assert.equal((await f.call(f.owner,'expense',{...saved.data,receipt:null})).data.receipt,'');
  await f.call(f.owner,'trip-delete',{id:trip.id});assert.equal((await f.call(f.owner,'expenses')).data[0].tripId,null);
});
test('trip deletion cannot be resurrected by another device and is idempotent',async()=>{
  const f=fixture(),trip=(await f.call(f.owner,'trip',{start:f.clock()-60000,end:f.clock(),meters:1000})).data;
  assert.equal((await f.call(f.owner,'trip-delete',{id:trip.id})).status,200);
  assert.equal((await f.call(f.owner,'trip-delete',{id:trip.id})).status,200);
  assert.equal((await f.call(f.owner,'trip',{...trip,meters:2000})).status,409);
  assert.equal((await f.call(f.other,'trip-delete',{id:trip.id})).status,404);
  assert.deepEqual((await f.call(f.owner,'trips')).data,[]);
  assert.equal((await f.call(f.owner,'trip-deletions')).data[0].id,trip.id);
  assert.deepEqual((await f.call(f.other,'trip-deletions')).data,[]);
});
test('revoking access or a code takes effect immediately and cannot be done by drivers',async()=>{
  const f=fixture(),grant=(await f.call(f.admin,'admin-grant',{userId:f.owner.id,features:['professional'],expires:f.clock()+86400000})).data;
  assert.equal((await f.call(f.owner,'admin-grant-revoke',{id:grant.id})).status,403);
  await f.call(f.admin,'admin-grant-revoke',{id:grant.id});assert.equal(f.service.allows(f.owner,'professional'),false);
  const code=(await f.call(f.admin,'admin-coupon',{code:'REVOKEME',days:7,uses:2,features:['vision']})).data;
  await f.call(f.admin,'admin-coupon-revoke',{id:code.id});assert.equal((await f.call(f.owner,'redeem',{code:'REVOKEME'})).status,400);
});
test('failed validation and database writes preserve existing GPS consent and receipt data',async()=>{
  const f=await teamFixture();
  await f.call(f.driver,'sharing',{enabled:true,companyId:f.company.id});
  await f.call(f.driver,'position',{coords:[5,52],accuracy:8,timestamp:f.clock()});
  assert.equal((await f.call(f.driver,'sharing',{enabled:true,companyId:'wrong-team'})).status,403);
  assert.deepEqual((await f.call(f.driver,'tracking')).data.position.coords,[5,52]);
  const expense={date:'2026-11-30',amountCents:1000,category:'parking',vendor:'Garage',receipt:proofImage};
  const record=(await f.call(f.owner,'expense',expense)).data;
  f.fail(true);assert.equal((await f.call(f.owner,'expense',{...record,amountCents:2000})).status,503);f.fail(false);
  assert.equal((await f.call(f.owner,'expense',undefined,{id:record.id})).data.amountCents,1000);
  const next=fixture();next.service.load(structuredClone(f.service.snapshot()));assert.equal((await next.call(next.owner,'expenses')).data.length,1);
});

test('nearby failover identifies the app and deduplicates concurrent searches without blocking a second category',async()=>{
  const calls=[];let release;const first=new Promise(resolve=>release=resolve);
  const f=fixture({fetchImpl:async(url,options)=>{calls.push({url,options});if(url.includes('photon.komoot.io'))return {ok:false};if(calls.length===2){await first;return {ok:false,status:503};}return {ok:true,json:async()=>({elements:[{id:7,type:'node',lon:5,lat:52,tags:{name:'Real provider result'}}]})};}});
  const query={coords:[5,52],category:'parking',radius:3000};
  const a=f.call(null,'nearby',query),b=f.call(null,'nearby',query);release();
  const results=await Promise.all([a,b]);assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(calls.length,3);
  assert.notEqual(calls[1].url,calls[2].url);assert.match(calls[0].options.headers['User-Agent'],/MulderNav.*https:\/\/github.com\//);
  assert.equal((await f.call(null,'nearby',{...query,category:'fuel'})).status,200);
  assert.equal(calls.length,5);
});
test('nearby uses labelled stale POIs on an outage and returns a specific upstream error when no cache exists',async()=>{
  let working=true;const f=fixture({fetchImpl:async()=>({ok:working,json:async()=>({elements:[]})})});
  const query={coords:[5,52],category:'parking',radius:3000};await f.call(null,'nearby',query);f.advance(6*60000);working=false;
  const stale=await f.call(null,'nearby',query);assert.equal(stale.status,200);assert.equal(stale.data.stale,true);assert.equal(stale.data.cached,true);
  const failed=await f.call(null,'nearby',{...query,category:'fuel'});assert.equal(failed.status,502);assert.match(failed.data.error,/plaatsendiensten/);
});
test('retrying a receipt save uses the same ID and never creates a duplicate or writes another account receipt',async()=>{
  const f=fixture(),body={id:'11111111-2222-4333-8444-555555555555',date:'2026-11-25',amountCents:1234,category:'fuel',vendor:'Retry test',kind:'Zakelijk',receipt:proofImage};
  const first=await f.call(f.owner,'expense',body);assert.equal(first.status,200);
  const retry=await f.call(f.owner,'expense',body);assert.equal(retry.status,200);assert.equal(retry.data.id,body.id);
  assert.equal((await f.call(f.owner,'expenses')).data.length,1);
  assert.equal((await f.call(f.other,'expense',body)).status,404);
  f.fail(true);assert.equal((await f.call(f.owner,'expense',{...body,amountCents:2345})).status,503);f.fail(false);
  const saved=(await f.call(f.owner,'expense',undefined,{id:body.id})).data;assert.equal(saved.amountCents,1234);assert.equal(saved.receipt,proofImage);
});
test('named vehicles keep separate preferences and dimensions through account sync and reload',async()=>{
  const f=fixture(),vehicles=[{id:'my-car',name:'Auto',type:'car',avoid:['ferry']},{id:'my-truck',name:'Vrachtwagen',type:'truck',height:4,width:2.55,length:12,mass:28,axle:10,avoid:['ferry','toll'],adr:true}];
  assert.equal((await f.call(f.owner,'profile',{settings:{vehicles,activeVehicleId:'my-truck',professional:vehicles[1]}})).status,200);
  const g=fixture();g.service.load(structuredClone(f.service.snapshot()));const saved=(await g.call(g.owner,'profile')).data.settings;
  assert.deepEqual(saved.vehicles.map(v=>v.avoid),[['ferry'],['ferry','toll']]);assert.equal(saved.vehicles[1].height,4);assert.equal(saved.activeVehicleId,'my-truck');
  assert.equal((await g.call(g.other,'profile')).data.settings.vehicles,undefined);
});

test('nearby reverse search keeps only matching POIs inside the radius and avoids unnecessary Overpass queries',async()=>{
  const requests=[];const f=fixture({fetchImpl:async(url)=>{requests.push(url);return {ok:true,json:async()=>({features:[
    {properties:{osm_type:'W',osm_id:42,osm_key:'amenity',osm_value:'parking',name:'Parking'},geometry:{coordinates:[5.001,52]}},
    {properties:{osm_type:'N',osm_id:43,osm_key:'amenity',osm_value:'fuel',name:'Wrong category'},geometry:{coordinates:[5,52]}},
    {properties:{osm_type:'N',osm_id:44,osm_key:'amenity',osm_value:'parking',name:'Too far'},geometry:{coordinates:[6,52]}}
  ]})};}});
  const response=await f.call(null,'nearby',{coords:[5,52],category:'parking',radius:1000});assert.equal(response.status,200);assert.equal(response.data.items.length,1);assert.equal(response.data.items[0].id,'way/42');assert.equal(requests.length,1);assert.match(requests[0],/osm_tag=amenity%3Aparking/);
});
