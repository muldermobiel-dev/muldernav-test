const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {readFileSync}=require('node:fs');
const crypto=require('node:crypto');
const PHP=process.env.MULDERNAV_PHP_BIN||'php';
const phpArgs=process.env.MULDERNAV_PHP_INI?['-c',process.env.MULDERNAV_PHP_INI]:[];
const available=spawnSync(PHP,[...phpArgs,'-v']).status===0;
const users=['owner','driver','other','admin'].map(id=>({id,name:id,email:id+'@example.test',role:id==='admin'?'admin':'driver'}));
const clock=1800000000000,tripId='11111111-1111-4111-8111-111111111111',expenseId='22222222-2222-4222-8222-222222222222';
const call=(user,path,body,extra={})=>({user,path,...(body===undefined?{}:{body}),...extra});
function run(calls,options={}){
 const child=spawnSync(PHP,[...phpArgs,'tests/php-harness.php'],{input:JSON.stringify({state:{users,jobs:[],sessions:[],mobility:{}},clock,calls,...options}),encoding:'utf8',maxBuffer:12e6});
 assert.equal(child.status,0,child.stderr);assert.equal(child.stderr,'');return JSON.parse(child.stdout);
}
function status(output,index,expected=200){assert.equal(output.results[index].status,expected,JSON.stringify(output.results[index]));return output.results[index].data;}
test('PHP account boundaries, expense retry IDs, receipts and trip tombstones survive the port',{skip:!available},()=>{
 const out=run([
  call(null,'profile'),call('owner','profile',{settings:{vehicles:[{id:'truck',type:'truck',name:'Truck',height:4,mass:40,avoid:['ferry']}],activeVehicleId:'truck'},places:{home:{label:'Thuis',coords:[5,52]}}}),call('other','profile'),
  call('owner','trip',{id:tripId,start:clock-60000,end:clock,meters:1000,kind:'Zakelijk'}),call('other','trip',{id:tripId,start:clock-60000,end:clock,meters:2000}),
  call('owner','expense',{id:expenseId,date:'2027-01-15',amountCents:1234,category:'fuel',vendor:'Station',tripId,receipt:'data:image/png;base64,AAAA'}),
  call('owner','expense',{id:expenseId,date:'2027-01-15',amountCents:1234,category:'fuel',vendor:'Station',tripId}),call('other','expense',undefined,{query:{id:expenseId}}),call('owner','expenses'),
  call('owner','trip-delete',{id:tripId}),call('owner','trip',{id:tripId,start:clock-60000,end:clock,meters:1000}),call('owner','expense',undefined,{query:{id:expenseId}}),call('owner','expense',{id:expenseId,date:'2027-02-31',amountCents:1,category:'fuel',vendor:'Station'})
 ]);
 status(out,0,401);status(out,1);assert.equal(status(out,2).places.home,undefined);status(out,3);status(out,4,403);status(out,5);status(out,6);status(out,7,404);assert.equal(status(out,8).length,1);assert.equal(status(out,8)[0].receipt,undefined);assert.equal(status(out,8)[0].hasReceipt,true);status(out,9);status(out,10,409);assert.equal(status(out,11).tripId,null);assert.equal(status(out,11).receipt,'data:image/png;base64,AAAA');status(out,12,400);assert.equal(out.state.mobility.expenses.length,1);
});
test('PHP company roles, tracking consent and signed work orders enforce the original workflow',{skip:!available},()=>{
 const out=run([
  call('owner','company',{name:'Team'},{as:'company'}),call('owner','invite',{companyId:'$company.id',role:'driver'},{as:'invite'}),call('driver','join',{code:'$invite.code'}),call('other','fleet',undefined,{query:{company:'$company.id'}}),
  call('driver','position',{coords:[5,52],accuracy:8,timestamp:clock}),call('driver','sharing',{enabled:true,companyId:'$company.id'}),call('driver','position',{coords:[5,52],accuracy:8,timestamp:clock,speed:2}),call('owner','fleet',undefined,{query:{company:'$company.id'}}),
  call('owner','job',{companyId:'$company.id',driver:'driver',details:{Klant:'Klant','Laadadres / werkadres':'Werkadres'}},{as:'job'}),call('driver','job-status',{id:'$job.id',status:'Uitgevoerd'}),call('driver','job-status',{id:'$job.id',status:'Geaccepteerd'}),call('driver','job-status',{id:'$job.id',status:'Aangekomen'}),call('driver','job-status',{id:'$job.id',status:'Uitgevoerd'}),call('driver','job-status',{id:'$job.id',status:'Afgerond'}),
  call('driver','job-proof',{id:'$job.id',signer:'Ontvanger',signature:'data:image/png;base64,AAAA'}),call('driver','job-status',{id:'$job.id',status:'Afgerond'}),call('driver','job-proof',{id:'$job.id',signer:'Andere',signature:'data:image/png;base64,AAAA'}),call('owner','member-remove',{companyId:'$company.id',userId:'driver'}),call('owner','fleet',undefined,{query:{company:'$company.id'}})
 ]);
 [0,1,2,5,6,7,8,10,11,12,14,15,17,18].forEach(i=>status(out,i));status(out,3,403);status(out,4,403);status(out,9,409);status(out,13,400);status(out,16,409);assert.equal(status(out,7)[0].status,'Onderweg');assert.deepEqual(status(out,18),[]);assert.ok(out.state.jobs[0].proof.signedAt);assert.equal(out.state.jobs[0].status,'Afgerond');
});
test('PHP paid grants, single-use codes and account-specific reports cannot be bypassed',{skip:!available},()=>{
 const out=run([
  call('owner','admin-grant',{userId:'owner',features:['professional'],expires:clock+86400000}),call('admin','admin-catalog',{id:'basic-car',priceCents:1}),call('admin','admin-coupon',{code:'TRYVISION',days:7,uses:1,features:['vision']}),call('owner','redeem',{code:'TRYVISION'}),call('driver','redeem',{code:'TRYVISION'}),call('owner','redeem',{code:'TRYVISION'},{advance:4000}),
  call('owner','report',{type:'hazard',coords:[5,52],note:'Hinder'},{as:'report'}),call('driver','report-confirm',{id:'$report.id'}),call('other','report-delete',{id:'$report.id'}),call('owner','report-delete',{id:'$report.id'}),call('owner','parking-start',{name:'Parkeerplaats',coords:[5,52]},{as:'parking'}),call('owner','parking-start',{name:'Nog een',coords:[5,52]}),call('other','parking-stop',{id:'$parking.id'}),call('owner','parking-stop',{id:'$parking.id'})
 ]);
 status(out,0,403);status(out,1,400);status(out,2);assert.equal(status(out,3).vision.active,true);status(out,4,400);status(out,5,400);status(out,6);assert.equal(status(out,7).confirmed,1);status(out,8,403);status(out,9);status(out,10);status(out,11,409);status(out,12,404);status(out,13);
});
test('PHP routing uses the shared bridge rules, truck dimensions and hard ferry exclusions',{skip:!available},()=>{
 const profile={type:'truck',height:4,width:2.55,length:16.5,mass:40,axle:10,avoid:['ferry']};const crossing={geometry:{type:'LineString',coordinates:[[4.94234,51.824],[4.94234,51.830]]}};
 const out=run([{scope:'payload',body:{a:[5,52],b:[5.1,52.1],type:'truck',profile}},{scope:'policy',route:crossing,type:'truck'},{scope:'policy',route:crossing,type:'car'},{scope:'payload',body:{a:[5,52],b:[5.1,52.1],type:'car',profile}}],{clock:Date.parse('2026-12-04T12:00:00Z')});
 const payload=status(out,0);assert.equal(payload.costing_options.truck.exclude_ferries,true);assert.equal(payload.costing_options.truck.weight,40);assert.equal(payload.exclude_polygons.length,1);assert.equal(status(out,1)[0].name,'Merwedebrug (A27)');assert.deepEqual(status(out,2),[]);status(out,3,400);
 assert.deepEqual(JSON.parse(readFileSync('hosting/private/routing-restrictions.json')),{revision:require('../public/assets/routing-policy').revision,restrictions:require('../public/assets/routing-policy').restrictions});
});
test('PHP imports Node scrypt accounts without exposing hashes or changing the password',{skip:!available},()=>{
 const password='Bestaand-wachtwoord-2026',salt='0123456789abcdef0123456789abcdef',legacy={...users[0],salt,hash:crypto.scryptSync(password,salt,64).toString('hex')};
 const out=run([{scope:'app',path:'login',body:{email:legacy.email,password}}],{state:{users:[legacy],jobs:[],sessions:[],mobility:{}}});const user=status(out,0);assert.equal(user.id,'owner');assert.equal(user.hash,undefined);assert.equal(user.passwordHash,undefined);assert.ok(out.state.users[0].passwordHash.startsWith('$argon2'));assert.equal(out.state.users[0].hash,undefined);assert.equal(out.state.sessions.length,1);
});
test('PHP state storage commits atomically and rolls back a failed write',{skip:!available},()=>{
 const child=spawnSync(PHP,[...phpArgs,'tests/php-store.php'],{encoding:'utf8'});assert.equal(child.status,0,child.stderr);assert.equal(JSON.parse(child.stdout).ok,true);if(process.env.MULDERNAV_MYSQL_DSN)assert.equal(JSON.parse(child.stdout).driver,'mysql');
});
test('PHP NDW parser retains directions and rejects unsafe XML',{skip:!available},()=>{
 const xml='<d:publication xmlns:d="urn:datex" xmlns:s="urn:situation" xmlns:l="urn:location" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><d:publicationTime>2026-12-01T09:59:00Z</d:publicationTime><s:situationRecord id="queue-1" xsi:type="s:AbnormalTraffic"><l:gmlLineString><l:posList>52 5 52.001 5 52.002 5</l:posList></l:gmlLineString><s:queueLength>220</s:queueLength><s:delayTimeValue>120</s:delayTimeValue></s:situationRecord></d:publication>';
 const out=run([{scope:'parse-traffic',xml},{scope:'parse-traffic',xml:'<!DOCTYPE x [<!ENTITY file SYSTEM "file:///etc/passwd">]>'+xml}],{clock:Date.parse('2026-12-01T10:00:00Z')});const feed=status(out,0);assert.equal(feed.items.length,1);assert.equal(feed.items[0].type,'traffic');assert.deepEqual(feed.items[0].geometry.coordinates,[[5,52],[5,52.001],[5,52.002]]);assert.equal(feed.items[0].delaySeconds,120);assert.equal(feed.stale,false);status(out,1,503);
});
function encode(points){let lat=0,lon=0,out='';const number=n=>{n=n<0?~(n<<1):n<<1;while(n>=32){out+=String.fromCharCode((32|(n&31))+63);n>>=5;}out+=String.fromCharCode(n+63);};for(const p of points){const nextLat=Math.round(p[1]*1e6),nextLon=Math.round(p[0]*1e6);number(nextLat-lat);number(nextLon-lon);lat=nextLat;lon=nextLon;}return out;}
test('PHP ferry recovery and alternative searches retain all mandatory truck rules and stops',{skip:!available},()=>{
 const points=[[5.25,51.824],[5.25,51.9],[5.1,52.02]],other=[[5.25,51.824],[5,51.9],[5.1,52.02]],profile={type:'truck',height:4,width:2.55,length:16.5,mass:40,axle:10,avoid:['ferry']};
 const native=(coords,ferry=false)=>({trip:{summary:{length:40,time:2400},legs:[{shape:encode(coords),summary:{length:40,time:2400},maneuvers:[{type:1,begin_shape_index:0,end_shape_index:coords.length-1,length:40,time:2400,street_names:['A2'],highway:true,ferry}]}]}});
 const out=run([{scope:'route',user:'admin',body:{a:points[0],b:points.at(-1),via:[[5.2,51.9]],type:'truck',profile,alternatives:true}}],{clock:Date.parse('2026-12-04T12:00:00Z'),upstream:[{expect:'/route',json:native(points,true)},{expect:'/route',json:native(points)},{expect:'/route',json:native(other)},{expect:'/route',json:native(other)},{expect:'ndw',throw:'Unavailable'}]});
 const result=status(out,0);assert.equal(result.routes.length,2);assert.ok(result.routes.every(r=>!r.restrictions.ferry));const requests=out.requests.filter(r=>r.body?.costing);assert.ok(requests.length>=3);for(const r of requests){assert.equal(r.body.costing,'truck');assert.equal(r.body.costing_options.truck.exclude_ferries,true);assert.equal(r.body.costing_options.truck.weight,40);assert.equal(r.body.locations[1].lon,5.2);assert.equal(r.body.locations[1].type,'break');}assert.ok(requests[1].body.exclude_polygons.length>1);
});
