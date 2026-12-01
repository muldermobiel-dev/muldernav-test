const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildValhallaRequest,respectsAvoid,createRoutingService,decodePolyline}=require('../modules/routing-service');
function encode(points){let lat=0,lon=0,out='';const number=n=>{n=n<0?~(n<<1):n<<1;while(n>=32){out+=String.fromCharCode((32|(n&31))+63);n>>=5;}out+=String.fromCharCode(n+63);};for(const p of points){const nextLat=Math.round(p[1]*1e6),nextLon=Math.round(p[0]*1e6);number(nextLat-lat);number(nextLon-lon);lat=nextLat;lon=nextLon;}return out;}
const points=[[5,52],[5,52.001],[5,52.002]],shape=encode(points);
const native=(hasFerry=false)=>({trip:{summary:{length:.22,time:30,has_ferry:hasFerry,has_toll:false,has_highway:false},legs:[{shape,summary:{length:.22,time:30},maneuvers:[{type:1,begin_shape_index:0,end_shape_index:1,time:15,length:.11,instruction:'Rijd naar het noorden.'},{type:8,begin_shape_index:1,end_shape_index:2,time:15,length:.11},{type:4,begin_shape_index:2,end_shape_index:2,time:0,length:0}]}]}});
test('vehicle-specific dimensions and ferry preferences reach the correct costing model',()=>{
  const payload=buildValhallaRequest({a:points[0],b:points[2],type:'bus',profile:{height:3.2,width:2.5,length:12,mass:14,axle:8},avoid:['ferry','toll']});
  assert.equal(payload.costing,'bus');assert.equal(payload.costing_options.bus.height,3.2);assert.equal(payload.costing_options.bus.weight,14);assert.equal(payload.costing_options.bus.use_ferry,0);assert.equal(payload.locations[0].search_filter.exclude_ferry,true);
  assert.throws(()=>buildValhallaRequest({a:points[0],b:points[2],type:'truck',profile:{},avoid:[]}));
});
test('a returned ferry or motorway route is rejected when it violates the selected preferences',async()=>{
  const service=createRoutingService({valhallaURL:()=> 'https://router.invalid',fetchImpl:async()=>({ok:true,json:async()=>native(true)})});
  const result=await service.route({a:points[0],b:points[2],type:'car',avoid:['ferry']});assert.equal(result.status,422);assert.match(result.data.error,/niet genegeerd/);
  assert.equal(respectsAvoid({restrictions:{motorway:true},legs:[]},['motorway']),false);
});
test('validated routes retain vehicle preferences on repeated calculations and cache results',async()=>{
  let calls=0,payload;
  const service=createRoutingService({valhallaURL:()=> 'https://router.invalid',fetchImpl:async(url,options)=>{calls++;payload=JSON.parse(options.body);return {ok:true,json:async()=>native()};}});
  const request={a:points[0],b:points[2],type:'car',profile:{avoid:['ferry']}};
  const first=await service.route(request),second=await service.route(request);
  assert.equal(first.status,200);assert.equal(second.status,200);assert.equal(calls,1);assert.equal(payload.costing_options.auto.use_ferry,0);assert.deepEqual(first.data.preferenceCheck.avoid,['ferry']);assert.deepEqual(first.data.routes[0].geometry.coordinates,points);
});
test('professional access is checked before cached routes can be returned',async()=>{
  let permitted=true;const service=createRoutingService({allows:()=>permitted,valhallaURL:()=> 'https://router.invalid',fetchImpl:async()=>({ok:true,json:async()=>native()})});
  const request={a:points[0],b:points[2],type:'truck',profile:{height:4,width:2.5,length:16,mass:32,axle:8},avoid:[]};
  assert.equal((await service.route(request,{id:'driver'})).status,200);permitted=false;assert.equal((await service.route(request,{id:'driver'})).status,403);
});
test('malformed polyline responses cannot hang the route decoder',()=>{assert.throws(()=>decodePolyline('~~~~'));assert.throws(()=>decodePolyline('x'));assert.deepEqual(decodePolyline(shape),points);});

test('an old saved route with empty avoid options cannot bypass the active vehicle preferences',async()=>{
  let payload;const service=createRoutingService({valhallaURL:()=> 'https://router.invalid',fetchImpl:async(url,options)=>{payload=JSON.parse(options.body);return {ok:true,json:async()=>native()};}});
  const result=await service.route({a:points[0],b:points[2],type:'car',avoid:[],profile:{avoid:['ferry','motorway']}});
  assert.equal(result.status,200);assert.equal(payload.costing_options.auto.use_ferry,0);assert.equal(payload.costing_options.auto.use_highways,0);assert.deepEqual(result.data.preferenceCheck.avoid,['ferry','motorway']);
});
