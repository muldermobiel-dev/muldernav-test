const {test}=require('node:test');const assert=require('node:assert/strict');
const {createTrafficReview}=require('../modules/traffic-review');
const P=require('../public/assets/route-progress');
const line=[[5,52],[5,52.001],[5,52.002],[5,52.003],[5,52.004]],geometry={type:'LineString',coordinates:line};
const step=(points,duration)=>({geometry:{type:'LineString',coordinates:points},duration,distance:222,maneuver:{type:'continue',location:points[0]}});
const route={geometry,duration:400,baseDuration:400,legs:[{steps:[step(line.slice(0,3),200),step(line.slice(2),200)]}]};
const feed={publishedAt:1000,stale:false,items:[{id:'jam',type:'traffic',geometry:{type:'LineString',coordinates:line.slice(1,4)},delaySeconds:600,queueMeters:222}]};
const body={a:line[0],b:line.at(-1),geometry,baseSeconds:400,type:'car',profile:{avoid:['ferry']},avoid:[],via:[[5,52.002]]};
const alternative={geometry,duration:500,baseDuration:500,traffic:{available:true,publishedAt:1000,delaySeconds:0},restrictions:{ferry:false,motorway:false,toll:false},legs:route.legs};
function fixture({traffic=feed,candidate=alternative,error}={}){let calls=0,payload;const service=createTrafficReview({now:()=>2000,trafficService:{snapshot:async()=>traffic},routingService:{route:async b=>{calls++;payload=b;return error||{status:200,data:{routes:[candidate]}};}}});return {service,calls:()=>calls,payload:()=>payload};}
test('route progress uses distance along maneuver geometry and excludes completed legs',()=>{
 const model=P.model(route),half=P.remaining(model,[5,52.002]);assert.ok(Math.abs(half.baseSeconds-200)<.1);assert.ok(Math.abs(half.meters-222)<1);assert.equal(half.geometry.coordinates[0][1],52.002);
 const end=P.remaining(model,[5,52.004]);assert.equal(end.baseSeconds,0);assert.equal(end.meters,0);
 const off=P.remaining(model,[5.02,52.002]);assert.equal(off.offRoute,true);assert.equal(route.legs[0].steps[0].duration,200);
});
test('passed queues and the opposite carriageway cannot trigger an alternative',async()=>{
 const f=fixture(),remaining={type:'LineString',coordinates:[[5,52.0035],[5,52.004]]};
 const result=await f.service.review({...body,a:remaining.coordinates[0],geometry:remaining,baseSeconds:50});assert.equal(result.data.alternative,null);assert.equal(result.data.current.delaySeconds,0);assert.equal(f.calls(),0);
 const reverse=await f.service.review({...body,a:line.at(-1),b:line[0],geometry:{type:'LineString',coordinates:line.slice().reverse()}});assert.equal(reverse.data.current.delaySeconds,0);assert.equal(f.calls(),0);
});
test('fresh reported delays yield an alternative only with meaningful time savings and preserve stops and vehicle rules',async()=>{
 const f=fixture(),result=await f.service.review(body,{id:'driver'});assert.equal(result.status,200);assert.equal(result.data.reason,'faster');assert.equal(result.data.savedSeconds,500);assert.deepEqual(f.payload().via,body.via);assert.deepEqual(f.payload().profile.avoid,['ferry']);assert.equal(f.payload().alternatives,true);
 const small=fixture({candidate:{...alternative,duration:950}});assert.equal((await small.service.review(body)).data.alternative,null);
 const prohibited=fixture({candidate:{...alternative,restrictions:{ferry:true}}});assert.equal((await prohibited.service.review(body)).data.alternative,null);
});
test('stale or disabled traffic routing never switches; provider failure keeps current traffic and route',async()=>{
 const stale=fixture({traffic:{...feed,stale:true}});assert.equal((await stale.service.review(body)).data.reason,'unavailable');assert.equal(stale.calls(),0);
 const disabled=fixture();assert.equal((await disabled.service.review({...body,auto:false})).data.alternative,null);assert.equal(disabled.calls(),0);
 const failed=fixture({error:{status:503,data:{error:'Provider unavailable'}}});const result=await failed.service.review(body);assert.equal(result.data.reason,'provider-unavailable');assert.equal(result.data.current.delaySeconds,600);assert.equal(result.data.alternative,null);
});
test('traffic review rejects excessive or invalid route data before querying providers',async()=>{
 const f=fixture();for(const invalid of [{...body,a:[500,52]},{...body,baseSeconds:-1},{...body,geometry:{type:'Point',coordinates:line[0]}},{...body,geometry:{type:'LineString',coordinates:Array(16001).fill(line[0])}},{...body,profile:{avoid:['invalid']}}])assert.equal((await f.service.review(invalid)).status,400);assert.equal(f.calls(),0);
});
test('late traffic responses cannot change a stopped route, passed stop or route near an upcoming turn',()=>{
 const params={session:1,currentSession:1,route,currentRoute:route,origin:line[0],position:line[0],accuracy:8,now:10000,fixAt:9990,startedAt:9000,moving:true,nextTurnMeters:500,viaKey:'same',currentViaKey:'same'};
 assert.equal(P.shouldApply(params),true);
 for(const change of [{currentSession:2},{currentRoute:{}},{fixAt:-30000},{accuracy:100},{position:[6,52]},{startedAt:-30000},{currentViaKey:'passed'},{nextTurnMeters:30}])assert.equal(P.shouldApply({...params,...change}),false);
});

test('remaining-route traffic includes the final portion of a queue when the vehicle is still inside it',()=>{
 const {routeTraffic}=require('../modules/traffic-service');const queue=Array.from({length:11},(_,i)=>[5,52+i*.001]);
 const current=routeTraffic({geometry:{coordinates:[[5,52.008],[5,52.009],[5,52.010],[5,52.011]]}},{publishedAt:1000,stale:false,items:[{id:'long-queue',type:'traffic',geometry:{type:'LineString',coordinates:queue},delaySeconds:600}]});
 assert.ok(current.delaySeconds>0);assert.ok(current.delaySeconds<600);
});

test('changing publication data while alternatives load prevents a mixed-timestamp route change',async()=>{
 let requests=0;const service=createTrafficReview({trafficService:{snapshot:async()=>({...feed,publishedAt:requests++?2000:1000})},routingService:{route:async()=>({status:200,data:{routes:[alternative]}})}});
 const result=await service.review(body);assert.equal(result.data.alternative,null);assert.equal(result.data.current.publishedAt,2000);
});
test('reusing a route cache with a new queue delay never writes delays into maneuver times or doubles them',async()=>{
 const {createRoutingService}=require('../modules/routing-service');let delay=600,calls=0;
 const service=createRoutingService({trafficService:{snapshot:async()=>({...feed,items:feed.items.map(x=>({...x,delaySeconds:delay}))})},fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({code:'Ok',routes:[structuredClone(route)]})};}});
 const query={a:line[0],b:line.at(-1),type:'car'};const first=await service.route(query);assert.equal(first.data.routes[0].duration,1000);assert.equal(first.data.routes[0].legs[0].steps.reduce((n,x)=>n+x.duration,0),400);
 delay=900;const second=await service.route(query);assert.equal(second.data.routes[0].duration,1300);assert.equal(second.data.routes[0].baseDuration,400);assert.equal(calls,1);
});
