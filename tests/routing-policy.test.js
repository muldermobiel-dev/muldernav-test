const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/assets/routing-policy');
const {createRoutingService,buildValhallaRequest,normalizeValhallaTrip}=require('../modules/routing-service');
const NOW=Date.parse('2026-12-04T12:00:00Z');
const profile={type:'truck',height:4,width:2.55,length:16.5,mass:40,axle:10,avoid:['ferry']};
const crossing=[[4.94234,51.824],[4.94234,51.830]],detour=[[5.25,51.824],[5.25,51.9],[5.1,52.02]];
function encode(points){let lat=0,lon=0,out='';const number=n=>{n=n<0?~(n<<1):n<<1;while(n>=32){out+=String.fromCharCode((32|(n&31))+63);n>>=5;}out+=String.fromCharCode(n+63);};for(const p of points){const nextLat=Math.round(p[1]*1e6),nextLon=Math.round(p[0]*1e6);number(nextLat-lat);number(nextLon-lon);lat=nextLat;lon=nextLon;}return out;}
function native(points,extra={}){return {trip:{summary:{length:40,time:2400},legs:[{shape:encode(points),summary:{length:40,time:2400},maneuvers:[{type:1,begin_shape_index:0,end_shape_index:points.length-1,length:40,time:2400,street_names:['A2'],highway:true,...extra}]}]}};}
const normalized=points=>normalizeValhallaTrip(native(points).trip);
test('Merwedebrug is rejected for trucks and coaches in both directions, including sparse geometry',()=>{
 for(const type of ['truck','bus'])for(const points of [crossing,crossing.slice().reverse()])assert.equal(P.inspect(normalized(points),{type,now:NOW})[0].name,'Merwedebrug (A27)');
 for(const type of ['car','van','camper','trailer','bike'])assert.deepEqual(P.inspect(normalized(crossing),{type,now:NOW}),[]);
 assert.deepEqual(P.inspect(normalized([[4.95,51.824],[4.95,51.830]]),{type:'truck',now:NOW}),[]);
 assert.deepEqual(P.inspect(normalized(crossing),{type:'truck',now:Date.parse('2026-07-17')}),[]);
});
test('ferry detection checks maneuver and leg flags even when the trip summary omits them',()=>{
 const maneuver=normalizeValhallaTrip(native(detour,{ferry:true}).trip);assert.equal(P.has(maneuver,'ferry'),true);
 const leg=native(detour);leg.trip.legs[0].summary.has_ferry=true;assert.equal(P.has(normalizeValhallaTrip(leg.trip),'ferry'),true);
 assert.equal(P.inspect(maneuver,{type:'truck',avoid:['ferry'],now:NOW})[0].id,'ferry');
 const road=normalizeValhallaTrip(native(detour,{toll:true}).trip);assert.equal(P.has(road,'toll'),true);assert.equal(P.has(road,'motorway'),true);
});
test('requests use hard ferry exclusions, current restrictions and the complete truck model',()=>{
 const payload=buildValhallaRequest({a:detour[0],b:detour.at(-1),type:'truck',profile,avoid:['toll']},NOW);
 assert.equal(payload.costing_options.truck.exclude_ferries,true);assert.equal(payload.costing_options.truck.exclude_tolls,true);assert.equal(payload.costing_options.truck.hgv_no_access_penalty,43200);
 assert.deepEqual(payload.date_time,{type:0});assert.equal(payload.exclude_polygons.length,1);assert.equal(payload.costing_options.truck.weight,40);
 assert.throws(()=>buildValhallaRequest({a:detour[0],b:detour.at(-1),type:'car',profile},NOW),/voertuigprofiel/);
});
test('an active saved vehicle wins over an outdated legacy profile',()=>{
 const truck={id:'truck',...profile},car={id:'car',type:'car',avoid:[]};
 assert.equal(P.profile({vehicles:[truck,car],activeVehicleId:'truck',professional:car}),truck);
 assert.equal(P.profile({vehicles:[truck,car],activeVehicleId:'car',professional:truck}),car);
});
test('providers ignoring hard exclusions cannot return an unsafe bridge or ferry fallback',async()=>{
 for(const response of [native(crossing),native(detour,{ferry:true})]){
  const service=createRoutingService({now:()=>NOW,allows:()=>true,valhallaURL:()=> 'https://router.invalid',fetchImpl:async()=>({ok:true,json:async()=>response})});
  const result=await service.route({a:detour[0],b:detour.at(-1),profile,type:'truck',alternatives:true});assert.equal(result.status,422);assert.match(result.data.error,/niet genegeerd/);
 }
});
test('recovery and alternative requests keep dimensions, mandatory stops and every exclusion',async()=>{
 const requests=[],via=[[5.2,51.9]],second=[[5.25,51.824],[5,51.9],[5.1,52.02]];
 const service=createRoutingService({now:()=>NOW,allows:()=>true,valhallaURL:()=> 'https://router.invalid',fetchImpl:async(url,options)=>{requests.push(JSON.parse(options.body));return {ok:true,json:async()=>requests.length===1?native(detour,{ferry:true}):requests.length===2?native(detour):native(second)};}});
 const result=await service.route({a:detour[0],b:detour.at(-1),via,type:'truck',profile,alternatives:true});
 assert.equal(result.status,200);assert.equal(result.data.routes.length,2);
 assert.ok(requests.length>=3);for(const request of requests){assert.equal(request.costing,'truck');assert.equal(request.costing_options.truck.weight,40);assert.equal(request.costing_options.truck.exclude_ferries,true);assert.equal(request.locations[1].type,'break');assert.equal(request.locations[1].lon,via[0][0]);assert.deepEqual(request.exclude_polygons[0],P.active('truck',NOW)[0].polygon);}
 assert.ok(requests[1].exclude_polygons.length>1);assert.ok(result.data.routes.every(r=>P.accepts(r,profile,['ferry'],NOW)));
});
test('near-identical alternatives are deduplicated and a changed vehicle invalidates a preview',async()=>{
 let calls=0;const service=createRoutingService({now:()=>NOW,allows:()=>true,valhallaURL:()=> 'https://router.invalid',fetchImpl:async()=>{calls++;return {ok:true,json:async()=>native(detour)};}});
 const result=await service.route({a:detour[0],b:detour.at(-1),type:'truck',profile,alternatives:true});assert.equal(result.status,200);assert.equal(result.data.routes.length,1);assert.ok(calls<=3);
 const route=result.data.routes[0];assert.equal(P.accepts(route,profile,['ferry'],NOW),true);assert.equal(P.accepts(route,{...profile,mass:44},['ferry'],NOW),false);assert.equal(P.accepts(route,profile,['ferry','toll'],NOW),false);
});
