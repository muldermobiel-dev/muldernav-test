'use strict';
const {normalizeRoutes}=require('./route-normalizer');
const {routeTraffic}=require('./traffic-service');
const {coordinate}=require('./mobility-service');
const policy=require('../public/assets/routing-policy');
const BASIC={car:['https://router.project-osrm.org/route/v1/driving/','https://routing.openstreetmap.de/routed-car/route/v1/driving/'],bike:['https://routing.openstreetmap.de/routed-bike/route/v1/driving/'],foot:['https://routing.openstreetmap.de/routed-foot/route/v1/driving/']};
const TYPES=['car','foot','bike','truck','bus','van','camper','trailer','motor','moped'];
const DIMENSIONS=['truck','bus','van','camper','trailer'];
function failure(status,message){const error=Error(message);error.status=status;throw error;}
function decodePolyline(shape){
  if(typeof shape!=='string'||shape.length>4000000)throw Error('Ongeldige routegeometrie.');
  let offset=0,lat=0,lon=0;const points=[];
  const read=()=>{let value=0,shift=0,byte;do{if(offset>=shape.length||shift>30)throw Error('Onvolledige routegeometrie.');byte=shape.charCodeAt(offset++)-63;if(byte<0||byte>63)throw Error('Ongeldige routegeometrie.');value|=(byte&31)<<shift;shift+=5;}while(byte>=32);return value&1?~(value>>1):value>>1;};
  while(offset<shape.length){lat+=read();lon+=read();points.push([lon/1e6,lat/1e6]);}return points;
}
function requestedAvoid(b){
  const values=[b.avoid??[],b.profile?.avoid??[]];
  if(values.some(value=>!Array.isArray(value)||!value.every(x=>['motorway','toll','ferry'].includes(x))))failure(400,'Controleer je routevoorkeuren.');
  return [...new Set(values.flat())];
}
function buildValhallaRequest(b,now=Date.now()){
  const p=b.profile||{},type=b.type||p.type||'car',avoid=requestedAvoid(b);
  if(b.type&&p.type&&b.type!==p.type)failure(400,'Het voertuigprofiel is gewijzigd. Selecteer je voertuig opnieuw en bereken een nieuwe route.');
  if(!TYPES.includes(type))failure(400,'Voor dit voertuig is nog geen geschikte routekaart aangesloten.');
  const costing=type==='truck'?'truck':type==='bus'?'bus':type==='bike'?'bicycle':type==='foot'?'pedestrian':type==='motor'?'motorcycle':type==='moped'?'motor_scooter':'auto';
  const options={};
  if(DIMENSIONS.includes(type))for(const [field,key] of [['height','height'],['width','width'],['length','length'],['mass','weight'],['axle','axle_load']]){
    const number=Number(p[field]);if(!Number.isFinite(number)||number<=0||number>200)failure(400,'Vul de werkelijke voertuigafmetingen, het totaalgewicht en de aslast in bij Mijn voertuigen.');options[key]=number;
  }
  if(costing==='truck')Object.assign(options,{hazmat:!!p.adr,hgv_no_access_penalty:43200});
  if(type==='moped')options.top_speed=45;
  if(avoid.includes('ferry'))Object.assign(options,{exclude_ferries:true,use_ferry:0,ferry_cost:43200});
  if(avoid.includes('toll'))Object.assign(options,{exclude_tolls:true,use_tolls:0,toll_booth_penalty:43200});
  if(avoid.includes('motorway'))Object.assign(options,{exclude_highways:true,use_highways:0});
  return {locations:[b.a,...(b.via||[]),b.b].map(coords=>({lon:coords[0],lat:coords[1],type:'break',search_filter:{exclude_ferry:avoid.includes('ferry'),exclude_toll:avoid.includes('toll'),exclude_restricted:true}})),costing,costing_options:{[costing]:options},exclude_polygons:policy.active(type,now).map(rule=>rule.polygon),date_time:{type:0},units:'kilometers',language:'nl-NL',alternates:b.alternatives?2:0};
}
function normalizeValhallaTrip(trip){
  if(!trip||!Array.isArray(trip.legs)||!trip.legs.length)throw Error('Geen volledige route ontvangen.');
  const all=[];
  const legs=trip.legs.map(leg=>{
    const points=decodePolyline(leg.shape);if(points.length<2)throw Error('Geen routegeometrie ontvangen.');all.push(...(all.length?points.slice(1):points));
    const steps=(leg.maneuvers||[]).map((m,index)=>{
      const start=Math.max(0,Math.min(points.length-1,m.begin_shape_index||0)),end=Math.max(start,Math.min(points.length-1,m.end_shape_index??start)),location=points[start],next=points[Math.min(start+1,points.length-1)];
      let type='turn',modifier='straight';
      if([1,2,3].includes(m.type)||index===0)type='depart';else if([4,5,6].includes(m.type))type='arrive';else if([26,27].includes(m.type))type=m.type===26?'roundabout':'exit roundabout';else if([20,21].includes(m.type))type='off ramp';else if([17,18,19].includes(m.type))type='on ramp';else if([25,37,38].includes(m.type))type='merge';else if([7,8,22,23,24,28,29].includes(m.type))type='continue';
      if([9,10,11,18,20,23,37].includes(m.type))modifier='right';else if([14,15,16,19,21,24,38].includes(m.type))modifier='left';else if([12,13].includes(m.type))modifier='uturn';
      const bearing=(Math.atan2((next[0]-location[0])*Math.cos(location[1]*Math.PI/180),next[1]-location[1])*180/Math.PI+360)%360;
      const coords=points.slice(start,end+1);if(coords.length===1)coords.push(coords[0]);
      const ferry=m.ferry===true||m.type===28||m.travel_type==='ferry';
      return {distance:Math.max(0,(m.length||0)*1000),duration:Math.max(0,m.time||0),name:(m.street_names||[]).join(' / '),ref:'',mode:ferry?'ferry':'driving',restrictions:{ferry,toll:m.toll===true,motorway:m.highway===true},maneuver:{type,modifier,location,bearing_after:bearing,bearing_before:bearing,instruction:m.instruction||'',exit:m.roundabout_exit_count},geometry:{type:'LineString',coordinates:coords},intersections:[]};
    });
    return {distance:(leg.summary?.length||0)*1000,duration:leg.summary?.time||0,steps,summary:'',restrictions:{ferry:!!leg.summary?.has_ferry,toll:!!leg.summary?.has_toll,motorway:!!leg.summary?.has_highway}};
  });
  const result={distance:(trip.summary?.length||0)*1000,duration:trip.summary?.time||0,geometry:{type:'LineString',coordinates:all},legs,restrictions:{ferry:!!trip.summary?.has_ferry,toll:!!trip.summary?.has_toll,motorway:!!trip.summary?.has_highway},provider:'Valhalla'};
  for(const key of ['ferry','toll','motorway'])result.restrictions[key]=policy.has(result,key);
  return result;
}
function respectsAvoid(route,avoid){
  return !avoid.some(option=>policy.has(route,option));
}
function diversionPolygons(route,stops){
  // Probe real alternatives by avoiding a short section of a long road. No
  // invented waypoints, stops or relaxed vehicle restrictions are introduced.
  const sections=(route.legs||[]).flatMap(leg=>leg.steps||[]).filter(s=>s.distance>1800&&s.geometry?.coordinates?.length>1).sort((a,b)=>(Number(b.restrictions?.motorway)-Number(a.restrictions?.motorway))||b.distance-a.distance);
  const points=[];
  for(const step of sections)for(const fraction of [.45,.72]){
    const p=policy.pointAt(step.geometry.coordinates,fraction);
    if(stops.every(s=>policy.distance(s,p)>1500)&&points.every(s=>policy.distance(s,p)>2000))points.push(p);
  }
  return points.slice(0,2).map(p=>policy.box(p,55));
}
function ferryPolygons(routes,stops){
  const points=[];
  for(const route of routes)for(const step of route.legs.flatMap(leg=>leg.steps))if(policy.has({legs:[{steps:[step]}]},'ferry')){
    const p=policy.pointAt(step.geometry.coordinates,.5);
    if(p&&stops.every(s=>policy.distance(s,p)>200)&&points.every(s=>policy.distance(s,p)>150))points.push(p);
  }
  return points.slice(0,8).map(p=>policy.box(p,75));
}
function createRoutingService({fetchImpl=(...args)=>fetch(...args),valhallaURL=()=>process.env.VALHALLA_URL,allows=()=>false,trafficService=null,now=()=>Date.now()}={}){
  const cache=new Map(),pending=new Map();
  async function route(b,user){
    try{
      const p=b.profile||{},type=b.type||p.type||'car';
      if(!coordinate(b.a)||!coordinate(b.b)||!Array.isArray(b.via||[])||(b.via||[]).length>6||!(b.via||[]).every(coordinate)||!Array.isArray(b.avoid??p.avoid??[])||!(b.avoid??p.avoid??[]).every(x=>['motorway','toll','ferry'].includes(x)))failure(400,'Controleer je routepunten en routevoorkeuren.');
      if(!TYPES.includes(type))failure(400,'Voor deze voertuigcategorie is nog geen geschikte routekaart aangesloten.');
      if(b.type&&p.type&&b.type!==p.type)failure(400,'Het voertuigprofiel is gewijzigd. Selecteer je voertuig opnieuw en bereken een nieuwe route.');
      if(DIMENSIONS.includes(type)&&!allows(user,'professional',type))failure(403,'Voor deze voertuigcategorie heb je actieve toegang nodig.');
      const avoid=requestedAvoid(b),key=JSON.stringify({...b,type,avoid,revision:policy.revision});
      const trafficPending=trafficService?trafficService.snapshot():Promise.resolve(null);
      let data=cache.get(key)?.until>now()?structuredClone(cache.get(key).data):null;
      if(!data){
        if(pending.has(key))data=structuredClone(await pending.get(key));
        else{
          const operation=(async()=>{
            if(BASIC[type]&&!avoid.length){
              for(const provider of BASIC[type])try{const url=provider+[b.a,...(b.via||[]),b.b].map(coords=>coords.join(',')).join(';')+'?overview=full&geometries=geojson&steps=true&alternatives='+Boolean(b.alternatives);const response=await fetchImpl(url,{signal:AbortSignal.timeout(13000)});if(!response.ok)continue;const result=await response.json();if(result.routes?.length)return result;}catch{}
              failure(502,'De routeproviders reageren tijdelijk niet. Probeer opnieuw.');
            }
            const base=valhallaURL();if(!base)failure(503,'Routering met voertuigvoorkeuren is tijdelijk niet beschikbaar.');
            const payload=buildValhallaRequest({...b,type,avoid},now()),deadline=Date.now()+28000,stops=[b.a,...(b.via||[]),b.b],routes=[],rejected=[];
            const ask=async extra=>{
              const remaining=deadline-Date.now();if(remaining<500)return;
              const response=await fetchImpl(base.replace(/\/+$/,'')+'/route',{method:'POST',headers:{'Content-Type':'application/json','User-Agent':'MulderNav/0.79','X-Client-Id':'muldernav-test.onrender.com'},body:JSON.stringify({...payload,exclude_polygons:[...payload.exclude_polygons,...extra]}),signal:AbortSignal.timeout(Math.min(14000,remaining))});
              if(!response.ok)return;
              const raw=await response.json();
              for(const trip of [raw.trip,...(raw.alternates||[]).map(x=>x.trip)].filter(Boolean)){
                const r=normalizeValhallaTrip(trip);
                if(policy.inspect(r,{type,avoid,now:now()}).length){rejected.push(r);continue;}
                if(!routes.some(previous=>policy.same(previous,r)))routes.push(r);
              }
            };
            await ask([]);
            // Some hosts ignore experimental hard exclusion flags. Inspect the
            // actual geometry/features and try excluding reported ferry sections.
            const ferryBlocks=avoid.includes('ferry')?ferryPolygons(rejected,stops):[];
            if(!routes.length&&ferryBlocks.length)try{await ask(ferryBlocks);}catch{}
            const probes=b.alternatives&&routes.length<3?diversionPolygons(routes[0]||rejected[0]||{legs:[]},stops):[];
            for(const probe of probes){if(routes.length>=3)break;try{await ask([...ferryBlocks,probe]);}catch{}}
            if(!routes.length)failure(422,'Geen route gevonden voor dit voertuig zonder verboden bruggen of uitgesloten wegen. De voorkeuren zijn niet genegeerd.');
            routes.sort((a,b)=>a.duration-b.duration);
            return {code:'Ok',routes:routes.filter(r=>r.duration<=routes[0].duration*1.9+600).slice(0,3),preferenceCheck:{type,avoid,validated:true,revision:policy.revision},waypoints:[]};
          })();pending.set(key,operation);
          try{data=await operation;cache.set(key,{data:structuredClone(data),until:now()+30000});if(cache.size>80)cache.delete(cache.keys().next().value);}finally{pending.delete(key);}
        }
      }
      const traffic=await trafficPending;
      data.routes=data.routes.filter(r=>!policy.inspect(r,{type,avoid,now:now()}).length);
      if(!data.routes.length)failure(422,'Deze route voldoet niet aan het actieve voertuigprofiel. Bereken een nieuwe route.');
      for(const r of data.routes){
        r.routePolicy={revision:policy.revision,checkedAt:now(),type,profile:policy.settings(p,type),avoid,restrictions:policy.active(type,now()).map(rule=>({id:rule.id,name:rule.name,sourceUrl:rule.sourceUrl}))};
        r.baseDuration=r.duration;r.traffic=routeTraffic(r,traffic);
        // Keep maneuver times free of incident delays. During navigation the
        // remaining geometry is reassessed, so a queue already passed is removed.
        r.duration+=r.traffic.delaySeconds;
      }
      data.routes.sort((a,b)=>a.duration-b.duration);normalizeRoutes(data);return {status:200,data};
    }catch(error){return {status:error.status||502,data:{error:error.status?error.message:'Route berekenen is tijdelijk niet gelukt. Je voertuigvoorkeuren blijven bewaard.'}};}
  }
  return {route};
}
module.exports={createRoutingService,buildValhallaRequest,normalizeValhallaTrip,respectsAvoid,decodePolyline,diversionPolygons};
