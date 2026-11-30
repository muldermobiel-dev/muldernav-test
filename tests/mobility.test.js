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
  const f=fixture({fetchImpl:async()=>{requests++;return {ok:true,json:async()=>({elements:[{id:1,type:'node',lon:5.001,lat:52,tags:{name:'Public parking',fee:'yes'}},{id:2,type:'node',lon:5,lat:52,tags:{name:'Private',access:'private'}}]})};}});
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
