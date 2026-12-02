'use strict';

const crypto = require('node:crypto');
const DAY = 86400000;
const UUID = /^[a-f0-9-]{36}$/i;
const NAV_TYPES = ['car','foot','bike','truck','bus','van','motor','moped','camper','trailer','tractor','boat','inland'];
const REPORTS = { hazard: 90, accident: 60, traffic: 30, roadworks: 240, closure: 120, camera:45 };
const FEATURES = ['vision','professional','fleet','business','trips'];
const JOB_STATES = ['Toegewezen','Geaccepteerd','Aangekomen','Uitgevoerd','Afgerond'];
const EXPENSE_TYPES = ['fuel','charging','parking','toll','maintenance','other'];
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const coordinate = v => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90;
const finite = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const error = (status, message) => { const e = new Error(message); e.status = status; throw e; };
const digest = s => crypto.createHash('sha256').update(s).digest('hex');
const uuid = () => crypto.randomUUID();
const cleanPoint = p => ({ label: text(p?.label, 300), coords: coordinate(p?.coords) ? p.coords.slice(0, 2) : null });
function distance(a, b) {
  const r = Math.PI / 180, p1 = a[1] * r, p2 = b[1] * r;
  const h = Math.sin((p2-p1)/2)**2 + Math.cos(p1)*Math.cos(p2)*Math.sin((b[0]-a[0])*r/2)**2;
  return 12742000 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0,1-h)));
}
function initialCatalog() {
  return {
    products: [
      { id:'basic-car', name:'Auto', category:'car', priceCents:0, features:[], enabled:true },
      { id:'basic-foot', name:'Wandelen', category:'foot', priceCents:0, features:[], enabled:true },
      { id:'vision', name:'Vision Pro', category:'all', priceCents:null, features:['vision'], enabled:true },
      ...Object.entries({truck:'Vrachtwagen',bus:'Bus',van:'Bestelbus',motor:'Motor',moped:'Brommer / scooter',camper:'Camper',trailer:'Auto met aanhanger',tractor:'Tractor',boat:'Recreatievaart',inland:'Binnenvaart',bike:'Fiets'}).map(([category,name])=>({id:'nav-'+category,name,category,priceCents:null,features:['professional'],enabled:true})),
      { id:'business', name:'Business & Fleet', category:'business', priceCents:null, features:['business','fleet','trips'], enabled:true }
    ],
    themes: [{id:'blue',name:'Ocean',color:'#398ff6'},{id:'mint',name:'Emerald',color:'#16b88a'},{id:'purple',name:'Neon',color:'#a56bff'},{id:'orange',name:'Sunset',color:'#ff8a32'}],
    currency:'EUR', checkoutAvailable:false
  };
}
function emptyState() { return { schema:2, profiles:{}, trips:[], tripDeletes:[], expenses:[], plans:[], reports:[], companies:[], members:[], invites:[], vehicles:[], positions:[], sharing:{}, parking:[], grants:[], coupons:[], audit:[], catalog:initialCatalog() }; }

function createMobilityService({ users, jobs, persist, databaseAvailable = () => true, professionalAvailable = () => false, fetchImpl = (...args) => fetch(...args), now = () => Date.now() }) {
  let state = emptyState();
  const cache = new Map(), limits = new Map(), nearbyPending = new Map();
  function load(saved) {
    const fresh = emptyState();
    for (const key of Object.keys(fresh)) if (saved && Object.hasOwn(saved,key) && typeof saved[key] === typeof fresh[key]) fresh[key] = saved[key];
    fresh.catalog = { ...initialCatalog(), ...(saved?.catalog || {}), checkoutAvailable:false };
    state = fresh;
  }
  const snapshot = () => state;
  function requireUser(u) { if (!u || !users.has(u.id)) error(401,'Log in om dit met je account te gebruiken.'); return u; }
  function requireDatabase() { if (!databaseAvailable()) error(503,'Opslaan in je account is tijdelijk niet beschikbaar.'); }
  function admin(u) { requireUser(u); if (u.role !== 'admin') error(403,'Alleen de beheerder kan dit wijzigen.'); }
  function member(u, companyId, manage = false) {
    requireUser(u);
    const m = state.members.find(x=>x.userId===u.id && x.companyId===companyId);
    if (!m || (manage && !['owner','planner'].includes(m.role))) error(403,'Geen toegang tot dit bedrijf.');
    return m;
  }
  function throttle(key, ms) { const last=limits.get(key)||0; if(now()-last<ms) error(429,'Wacht even voordat je dit opnieuw doet.'); limits.set(key,now()); if(limits.size>5000)for(const [k,v] of limits)if(now()-v>DAY)limits.delete(k); }
  function entitlements(u) {
    requireUser(u);
    const grants=state.grants.filter(g=>g.userId===u.id&&g.expires>now()&&!g.revoked);
    const features=u.role==='admin'?FEATURES:[...new Set(grants.flatMap(g=>g.features))];
    const visionExpires=u.visionStarted?u.visionStarted+7*DAY:0;
    if(visionExpires>now()&&!features.includes('vision'))features.push('vision');
    return { features, grants, admin:u.role==='admin', vision:{active:features.includes('vision'),used:!!u.visionStarted,expires:visionExpires,days:7}, currency:'EUR',checkoutAvailable:false };
  }
  function allows(u,feature,category='all') {
    if(!u)return false;
    if(u.role==='admin')return true;
    return state.grants.some(g=>g.userId===u.id&&!g.revoked&&g.expires>now()&&g.features.includes(feature)&&(g.category==='all'||category==='all'||g.category===category));
  }
  function requireConfiguredFeature(u,feature,companyId) {
    const paid=state.catalog.products.some(p=>p.enabled&&p.priceCents>0&&p.features.includes(feature));
    if(!paid||allows(u,feature))return;
    const company=companyId&&state.companies.find(c=>c.id===companyId);
    if(company&&allows(users.get(company.ownerId),feature))return;
    error(403,'Voor deze functie is actieve toegang nodig. Neem contact op met je beheerder.');
  }
  function getProfile(u) { return state.profiles[u.id] || {settings:{},places:{favorites:[],recent:[]}}; }
  function sanitizeProfile(b) {
    const result={settings:{},places:{}};
    const settings=b.settings||{};
    for(const key of ['theme','vehicleIcon','mode','lightMode','voiceName','speechVoice','activeVehicleId'])if(typeof settings[key]==='string')result.settings[key]=text(settings[key],100);
    for(const key of ['autoTrips','voiceEnabled','customVoice','autoTrafficRouting'])if(typeof settings[key]==='boolean')result.settings[key]=settings[key];
    if(finite(settings.speechVolume,0,1))result.settings.speechVolume=settings.speechVolume;
    if(finite(settings.kmRate,0,10))result.settings.kmRate=settings.kmRate;
    if(settings.professional&&NAV_TYPES.includes(settings.professional.type)) {
      const p=settings.professional; result.settings.professional={type:p.type,adr:!!p.adr,id:text(p.id,60),name:text(p.name,100),avoid:Array.isArray(p.avoid)?p.avoid.filter(x=>['motorway','toll','ferry'].includes(x)):[]};
      for(const k of ['height','width','length','mass','axle'])if(finite(Number(p[k]),0,200))result.settings.professional[k]=Number(p[k]);
    }
    if(Array.isArray(settings.vehicles))result.settings.vehicles=settings.vehicles.slice(0,25).filter(v=>v&&NAV_TYPES.includes(v.type)&&/^[a-zA-Z0-9._-]{1,60}$/.test(v.id||'')).map(v=>{
      const vehicle={id:v.id,name:text(v.name||v.type,100),type:v.type,adr:!!v.adr,companyVehicleId:text(v.companyVehicleId,36),avoid:Array.isArray(v.avoid)?[...new Set(v.avoid.filter(x=>['motorway','toll','ferry'].includes(x)))]:[]};
      for(const key of ['height','width','length','mass','axle'])if(v[key]!==''&&finite(Number(v[key]),0,200))vehicle[key]=Number(v[key]);if(finite(v.lastUsedAt,0,now()+DAY))vehicle.lastUsedAt=v.lastUsedAt;return vehicle;
    });
    for(const key of ['home','work'])if(b.places?.[key]===null)result.places[key]=null;else if(b.places?.[key]){const p=cleanPoint(b.places[key]);if(p.label&&p.coords)result.places[key]=p;}
    for(const key of ['favorites','recent'])if(Array.isArray(b.places?.[key]))result.places[key]=b.places[key].slice(0,key==='recent'?20:80).map(cleanPoint).filter(p=>p.label&&p.coords);
    return result;
  }
  function tripRecord(u,b) {
    if(!finite(b.start,0,now()+DAY)||!finite(b.end,b.start,now()+DAY)||b.end-b.start>31*DAY||!finite(b.meters,0,20000000))error(400,'Controleer datum, tijd en afstand van de rit.');
    const r={id:UUID.test(b.id||'')?b.id:uuid(),userId:u.id,start:b.start,end:b.end,meters:b.meters,kind:b.kind==='Zakelijk'?'Zakelijk':'Privé',destination:text(b.destination,300),from:text(b.from,300),note:text(b.note,2000),vehicleId:text(b.vehicleId,36),source:['gps','manual','import'].includes(b.source)?b.source:'gps',updatedAt:now()};
    for(const key of ['odoStart','odoEnd','fuelCost','rate','idleSeconds'])if(b[key]!==''&&b[key]!==null&&b[key]!==undefined){const value=Number(b[key]);if(!finite(value,0,key==='rate'?10:10000000))error(400,'Ongeldige kilometerstand of kosten.');r[key]=value;}
    if(r.odoStart!==undefined&&r.odoEnd!==undefined&&r.odoEnd<r.odoStart)error(400,'De eindstand moet hoger zijn dan de beginstand.');
    if(Array.isArray(b.track)){if(b.track.length>2000)error(400,'De route bevat te veel punten.');if(!b.track.every(coordinate))error(400,'Ongeldige routepunten.');r.track=b.track.map(p=>p.slice(0,2));}
    return r;
  }
  function owned(array,u,id) { const r=array.find(x=>x.id===id&&x.userId===u.id);if(!r)error(404,'Niet gevonden in jouw account.');return r; }
  function companyView(u,c) { const m=member(u,c.id),manage=['owner','planner'].includes(m.role);return {...c,role:m.role,members:state.members.filter(x=>x.companyId===c.id).map(x=>({userId:x.userId,role:x.role,name:users.get(x.userId)?.name||'Chauffeur'})),vehicles:state.vehicles.filter(x=>x.companyId===c.id),canManage:manage}; }
  function companyOwner(u,companyId) { const m=member(u,companyId);if(m.role!=='owner')error(403,'Alleen de eigenaar kan teamrechten wijzigen.');return m; }
  function jobAccess(u,id,manage=false) {
    const job=jobs.find(x=>x.id===id);if(!job)error(404,'Werkbon niet gevonden.');
    if(job.companyId){const m=member(u,job.companyId);if(manage&&!['owner','planner'].includes(m.role))error(403,'Geen planningsrechten.');if(!manage&&job.driver!==u.id&&!['owner','planner'].includes(m.role))error(403,'Geen toegang tot deze werkbon.');}
    else if(manage?u.role!=='admin':job.driver!==u.id&&u.role!=='admin')error(403,'Geen toegang tot deze werkbon.');
    return job;
  }
  function jobEvent(job,u,type,note='') {
    job.updatedAt=now();job.history ||= [];
    job.history.push({id:uuid(),type,by:u.id,name:u.name,at:now(),status:job.status,note:text(note,1000)});
    job.history=job.history.slice(-100);
  }
  const image = value => typeof value==='string' && value.length<=130000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
  function publicReport(r,u) { return {id:r.id,type:r.type,note:r.note,coords:r.coords,createdAt:r.createdAt,expires:r.expires,confirmed:r.confirmations.length,mine:r.userId===u?.id,source:'community'}; }
  async function nearby(b) {
    const filters={parking:'["amenity"="parking"]',fuel:'["amenity"="fuel"]',charging:'["amenity"="charging_station"]',food:'["amenity"~"^(restaurant|fast_food|cafe)$"]',toilets:'["amenity"="toilets"]',camper:'["tourism"~"^(caravan_site|camp_site)$"]',marina:'["leisure"="marina"]'};
    if(!coordinate(b.coords)||!Object.hasOwn(filters,b.category))error(400,'Kies een categorie en een geldige kaartlocatie.');
    const radius=finite(b.radius,200,10000)?Math.round(b.radius):3000;
    const key=[b.category,b.coords[0].toFixed(3),b.coords[1].toFixed(3),radius].join(':');
    const cached=cache.get(key);if(cached&&now()-cached.time<5*60000)return {...cached.data,cached:true};
    if(nearbyPending.has(key))return nearbyPending.get(key);
    const operation=(async()=>{
    // Photon supports a bounded reverse POI search, avoiding an expensive Overpass
    // query for the common case. Both responses are checked against category/radius.
    const categoryTags={parking:['amenity:parking'],fuel:['amenity:fuel'],charging:['amenity:charging_station'],food:['amenity:restaurant','amenity:fast_food','amenity:cafe'],toilets:['amenity:toilets'],camper:['tourism:caravan_site','tourism:camp_site'],marina:['leisure:marina']};
    const headers={'Accept':'application/json','User-Agent':'MulderNav/0.75 (+https://muldernav-test.onrender.com/; https://github.com/muldermobiel-dev/muldernav-test/issues)'};
    const params=new URLSearchParams({lon:String(b.coords[0]),lat:String(b.coords[1]),radius:String(radius/1000),limit:'40'});for(const tag of categoryTags[b.category])params.append('osm_tag',tag);
    let raw=null,source='OpenStreetMap · Overpass',emptyPhoton=false;
    try{
      const response=await fetchImpl('https://photon.komoot.io/reverse?'+params,{headers,signal:AbortSignal.timeout(6500)});
      if(response.ok){const data=await response.json();if(Array.isArray(data.features)){
        const elements=data.features.filter(f=>coordinate(f.geometry?.coordinates)&&categoryTags[b.category].includes(f.properties?.osm_key+':'+f.properties?.osm_value)).map(f=>{
          const p=f.properties,c=f.geometry.coordinates;return {type:({N:'node',W:'way',R:'relation'})[p.osm_type]||p.osm_type,id:p.osm_id,lon:c[0],lat:c[1],tags:{[p.osm_key]:p.osm_value,name:p.name,'addr:street':p.street,'addr:housenumber':p.housenumber,'addr:city':p.city||p.town||p.village}};
        });
        if(elements.length){raw={elements};source='OpenStreetMap · Photon';}else emptyPhoton=true;
      }}
    }catch{}
    const q=`[out:json][timeout:7];nwr(around:${radius},${b.coords[1]},${b.coords[0]})${filters[b.category]};out tags center 100;`;
    const providers=[...new Set([process.env.OVERPASS_URL,'https://overpass.private.coffee/api/interpreter','https://overpass-api.de/api/interpreter'].filter(Boolean))].slice(0,2);
    for(const url of raw?[]:providers){
      try{const response=await fetchImpl(url,{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({data:q}).toString(),signal:AbortSignal.timeout(8500)});if(!response.ok)continue;const data=await response.json();if(!Array.isArray(data.elements)||data.remark)continue;raw=data;break;}catch{}
    }
    if(!raw){if(cached)return {...cached.data,cached:true,stale:true};if(emptyPhoton){raw={elements:[]};source='OpenStreetMap · Photon';}else error(502,'De plaatsendiensten zijn tijdelijk niet bereikbaar. Probeer opnieuw of verklein je zoekafstand.');}
    const items=(raw.elements||[]).map(x=>{const p=x.center||x,t=x.tags||{},coords=[p.lon,p.lat];return {id:x.type+'/'+x.id,coords,name:text(t.name||t.brand||t.operator||({parking:'Parkeerplaats',charging:'Laadpunt',fuel:'Tankstation',food:'Eetgelegenheid',toilets:'Toilet',camper:'Camperplaats',marina:'Jachthaven'}[b.category])),address:text([t['addr:street'],t['addr:housenumber'],t['addr:city']].filter(Boolean).join(' ')),distance:coordinate(coords)?Math.round(distance(b.coords,coords)):Infinity,openingHours:text(t.opening_hours),fee:text(t.fee),maxHeight:text(t.maxheight),capacity:text(t.capacity),access:text(t.access),operator:text(t.operator),phone:text(t.phone||t['contact:phone']),website:/^https?:[/][/]/.test(t.website||'')?text(t.website,500):'',category:b.category};}).filter(x=>coordinate(x.coords)&&x.distance<=radius&&x.access!=='private').sort((a,b)=>a.distance-b.distance).slice(0,40);
    const data={items,source,liveAvailability:false,updatedAt:now()};cache.set(key,{time:now(),data});if(cache.size>150)cache.delete(cache.keys().next().value);return data;
    })();nearbyPending.set(key,operation);try{return await operation;}finally{nearbyPending.delete(key);}
  }
  async function dispatch({path,method='GET',body:b={},user:u,query=new URLSearchParams()}) {
    try {
      if(path==='search'&&method==='GET') {
        const q=text(query.get('q'),200);if(q.length<3)return {status:200,data:{items:[]}};
        const key='search:'+q.toLowerCase(),cached=cache.get(key);if(cached&&now()-cached.time<30*60000)return {status:200,data:cached.data};
        throttle('search-global',500);
        const response=await fetchImpl('https://photon.komoot.io/api/?limit=6&q='+encodeURIComponent(q),{signal:AbortSignal.timeout(10000)});
        if(!response.ok)error(502,'De adresdienst is tijdelijk niet beschikbaar.');const raw=await response.json();
        const data={items:(raw.features||[]).filter(f=>coordinate(f.geometry?.coordinates)).map(f=>({coords:f.geometry.coordinates.slice(0,2),label:[f.properties.name,f.properties.street,f.properties.housenumber,f.properties.city||f.properties.town||f.properties.village,f.properties.country].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ')}))};
        cache.set(key,{time:now(),data});if(cache.size>200)cache.delete(cache.keys().next().value);return {status:200,data};
      }
      if(path==='capabilities'&&method==='GET')return {status:200,data:{version:'0.75',accountSync:databaseAvailable(),professionalRouting:professionalAvailable(),basicRouting:['car','foot','bike'],liveTraffic:true,trafficSource:'NDW',trafficAwareETA:'reported-delays',automaticTrafficRouting:true,liveSpeedCameras:false,parkingPayments:false,checkout:false,backgroundGPS:false,vision:{camera:true,dashcam:true,signScan:'experimental',laneWarning:false,distanceWarning:false}}};
      if(path==='catalog'&&method==='GET')return {status:200,data:{...state.catalog,checkoutAvailable:false}};
      if(path==='nearby'&&method==='POST')return {status:200,data:await nearby(b)};
      if(path==='reports'&&method==='GET') {
        const lon=Number(query.get('lon')),lat=Number(query.get('lat')),center=[lon,lat];if(!query.has('lon')||!query.has('lat')||!coordinate(center))error(400,'Kies een kaartlocatie.');
        return {status:200,data:state.reports.filter(r=>r.expires>now()&&distance(center,r.coords)<30000).map(r=>publicReport(r,u)).slice(-150)};
      }
      requireUser(u);
      if(path==='profile'&&method==='GET')return {status:200,data:getProfile(u)};
      if(path==='entitlements'&&method==='GET')return {status:200,data:entitlements(u)};
      if(path==='trips'&&method==='GET')return {status:200,data:state.trips.filter(x=>x.userId===u.id).sort((a,b)=>b.start-a.start)};
      if(path==='trip-deletions'&&method==='GET')return {status:200,data:state.tripDeletes.filter(x=>x.userId===u.id)};
      if(path==='expenses'&&method==='GET')return {status:200,data:state.expenses.filter(x=>x.userId===u.id).sort((a,b)=>b.date.localeCompare(a.date)).map(({receipt,...record})=>({...record,hasReceipt:!!receipt}))};
      if(path==='expense'&&method==='GET')return {status:200,data:owned(state.expenses,u,query.get('id'))};
      if(path==='plans'&&method==='GET')return {status:200,data:state.plans.filter(x=>x.userId===u.id).sort((a,b)=>b.updatedAt-a.updatedAt)};
      if(path==='parking'&&method==='GET')return {status:200,data:state.parking.filter(x=>x.userId===u.id).sort((a,b)=>b.start-a.start).slice(0,100)};
      if(path==='companies'&&method==='GET')return {status:200,data:state.companies.filter(c=>state.members.some(m=>m.userId===u.id&&m.companyId===c.id)).map(c=>companyView(u,c))};
      if(path==='invites'&&method==='GET'){const companyId=query.get('company');member(u,companyId,true);return {status:200,data:state.invites.filter(x=>x.companyId===companyId).map(({hash,...invite})=>({...invite,active:!invite.revoked&&invite.expires>now()&&invite.uses<(invite.maxUses||30)})).slice(-30).reverse()};}
      if(path==='tracking'&&method==='GET')return {status:200,data:{enabled:!!state.sharing[u.id],position:state.positions.find(x=>x.userId===u.id)||null}};
      if(path==='fleet'&&method==='GET') {const companyId=query.get('company');member(u,companyId,true);requireConfiguredFeature(u,'fleet',companyId);return {status:200,data:state.positions.filter(x=>x.companyId===companyId&&state.sharing[x.userId]).map(x=>({...x,name:users.get(x.userId)?.name||'Chauffeur',stale:now()-x.updatedAt>90000,status:now()-x.updatedAt>90000?'Geen recent signaal':x.speed===null?'Positie gedeeld':x.speed>1?'Onderweg':'Stilstaand'}))};}
      if(path==='jobs'&&method==='GET') {const companyId=query.get('company');if(!companyId)return {status:200,data:jobs.filter(x=>x.driver===u.id)};const m=member(u,companyId);return {status:200,data:jobs.filter(x=>x.companyId===companyId&&(['owner','planner'].includes(m.role)||x.driver===u.id))};}
      if(path==='admin'&&method==='GET') {admin(u);return {status:200,data:{catalog:state.catalog,users:[...users.values()].map(x=>({id:x.id,name:x.name,email:x.email,role:x.role})),grants:state.grants,coupons:state.coupons.map(({hash,...x})=>x),audit:state.audit.slice(-80)}};}
      if(method!=='POST')error(405,'Deze actie wordt niet ondersteund.');
      requireDatabase();
      let result;
      if(path==='profile') {
        const clean=sanitizeProfile(b),previous=getProfile(u);state.profiles[u.id]={settings:{...previous.settings,...clean.settings},places:{...previous.places,...clean.places},updatedAt:now()};result=state.profiles[u.id];
      } else if(path==='trip') {
        requireConfiguredFeature(u,'trips');
        const record=tripRecord(u,b),old=state.trips.find(x=>x.id===record.id);
        if(state.tripDeletes.some(x=>x.id===record.id&&x.userId===u.id))error(409,'Deze rit is verwijderd. Voeg zo nodig een nieuwe rit toe.');
        if(old&&old.userId!==u.id)error(403,'Deze rit is van een ander account.');
        if(old)Object.assign(old,record);else {if(state.trips.filter(x=>x.userId===u.id).length>=3000)error(400,'Exporteer je ritten voordat je meer opslaat.');state.trips.push(record);}result=record;
      } else if(path==='trip-delete') {
        if(!UUID.test(b.id||''))error(400,'Ongeldige rit.');
        const record=state.trips.find(t=>t.id===b.id);if(record&&record.userId!==u.id)error(404,'Niet gevonden in jouw account.');
        if(!record&&!state.tripDeletes.some(t=>t.id===b.id&&t.userId===u.id))error(404,'Niet gevonden in jouw account.');
        state.trips=state.trips.filter(x=>x!==record);if(!state.tripDeletes.some(x=>x.id===b.id&&x.userId===u.id))state.tripDeletes.push({id:b.id,userId:u.id,deletedAt:now()});
        for(const expense of state.expenses)if(expense.userId===u.id&&expense.tripId===b.id)expense.tripId=null;result={ok:true};
      } else if(path==='expense') {
        requireConfiguredFeature(u,'trips');
        if(b.id&&!UUID.test(b.id))error(400,'Ongeldige uitgave.');const old=b.id?state.expenses.find(x=>x.id===b.id):null;if(old&&old.userId!==u.id)error(404,'Niet gevonden in jouw account.');
        if(!/^\d{4}-\d{2}-\d{2}$/.test(b.date||'')||!Number.isFinite(Date.parse(b.date))||new Date(b.date).toISOString().slice(0,10)!==b.date||!Number.isInteger(b.amountCents)||!finite(b.amountCents,1,100000000)||!EXPENSE_TYPES.includes(b.category)||!text(b.vendor,100))error(400,'Controleer datum, bedrag, categorie en leverancier.');
        if(b.tripId&&!state.trips.some(t=>t.id===b.tripId&&t.userId===u.id))error(400,'Kies een rit uit je eigen account.');
        if(!old&&state.expenses.filter(x=>x.userId===u.id).length>=1500)error(400,'Je kunt maximaal 1500 uitgaven bewaren.');
        let receipt=old?.receipt||'';
        if(b.receipt===null||b.receipt==='')receipt='';else if(b.receipt!==undefined){if(!image(b.receipt))error(400,'Kies een bonfoto van maximaal 95 kB.');receipt=b.receipt;}
        const used=state.expenses.filter(x=>x.userId===u.id&&x!==old).reduce((n,x)=>n+(x.receipt?.length||0),0);
        if(used+receipt.length>6000000)error(400,'De ruimte voor bonfoto’s is vol. Verwijder eerst een oude foto; de uitgave kan zonder foto worden bewaard.');
        const record={id:old?.id||b.id||uuid(),userId:u.id,date:b.date,amountCents:b.amountCents,category:b.category,vendor:text(b.vendor,100),kind:b.kind==='Zakelijk'?'Zakelijk':'Privé',note:text(b.note,2000),tripId:b.tripId||null,receipt,createdAt:old?.createdAt||now(),updatedAt:now()};
        if(old)Object.assign(old,record);else state.expenses.push(record);result=record;
      } else if(path==='expense-delete'){const record=owned(state.expenses,u,b.id);state.expenses=state.expenses.filter(x=>x!==record);result={ok:true};
      } else if(path==='plan') {
        if(!Array.isArray(b.stops)||b.stops.length<2||b.stops.length>8)error(400,'Gebruik 2 tot 8 routepunten.');
        const stops=b.stops.map(cleanPoint);if(stops.some(x=>!x.label||!x.coords))error(400,'Kies bij elk routepunt een gevonden adres.');
        const old=b.id?owned(state.plans,u,b.id):null;
        if(!old&&state.plans.filter(x=>x.userId===u.id).length>=100)error(400,'Je kunt maximaal 100 routes bewaren.');
        const record={id:old?.id||uuid(),userId:u.id,name:text(b.name||stops.at(-1).label,100),stops,type:NAV_TYPES.includes(b.type)?b.type:'car',avoid:Array.isArray(b.avoid)?b.avoid.filter(x=>['motorway','toll','ferry'].includes(x)):[],updatedAt:now()};if(old)Object.assign(old,record);else state.plans.push(record);result=record;
      } else if(path==='plan-delete') {const record=owned(state.plans,u,b.id);state.plans=state.plans.filter(x=>x!==record);result={ok:true};
      } else if(path==='report') {
        if(!Object.hasOwn(REPORTS,b.type)||!coordinate(b.coords))error(400,'Kies een melding en een locatie.');throttle('report:'+u.id,30000);
        state.reports=state.reports.filter(r=>r.expires>now());const record={id:uuid(),userId:u.id,type:b.type,coords:b.coords.slice(0,2),note:text(b.note,300),createdAt:now(),expires:now()+REPORTS[b.type]*60000,confirmations:[]};state.reports.push(record);result=publicReport(record,u);
      } else if(path==='report-confirm') {
        const record=state.reports.find(x=>x.id===b.id&&x.expires>now());if(!record)error(404,'Deze melding is verlopen.');if(record.userId!==u.id&&!record.confirmations.includes(u.id))record.confirmations.push(u.id);result=publicReport(record,u);
      } else if(path==='report-delete') {const record=state.reports.find(x=>x.id===b.id);if(!record)error(404,'Melding niet gevonden.');if(record.userId!==u.id&&u.role!=='admin')error(403,'Je kunt alleen je eigen melding verwijderen.');state.reports=state.reports.filter(x=>x!==record);result={ok:true};
      } else if(path==='parking-start') {
        if(!coordinate(b.coords)||!text(b.name))error(400,'Selecteer een parkeerlocatie.');
        if(state.parking.some(x=>x.userId===u.id&&!x.end))error(409,'Stop eerst je huidige parkeertimer.');
        const record={id:uuid(),userId:u.id,name:text(b.name),coords:b.coords.slice(0,2),start:now(),remindMinutes:finite(b.remindMinutes,1,1440)?b.remindMinutes:60,plate:text(b.plate,20),note:text(b.note,500),payment:false};state.parking.push(record);result=record;
      } else if(path==='parking-stop') {const record=owned(state.parking,u,b.id);if(!record.end){record.end=now();record.note=text(b.note??record.note,500);}result=record;
      } else if(path==='company') {
        requireConfiguredFeature(u,'business');
        if(!text(b.name,100))error(400,'Vul een bedrijfsnaam in.');
        if(state.members.filter(x=>x.userId===u.id&&x.role==='owner').length>=5)error(400,'Je beheert al vijf bedrijven.');
        const record={id:uuid(),name:text(b.name,100),ownerId:u.id,createdAt:now()};state.companies.push(record);state.members.push({companyId:record.id,userId:u.id,role:'owner'});result=companyView(u,record);
      } else if(path==='company-update') {
        member(u,b.companyId,true);const company=state.companies.find(c=>c.id===b.companyId);if(!text(b.name,100))error(400,'Vul een bedrijfsnaam in.');
        Object.assign(company,{name:text(b.name,100),address:text(b.address,300),email:text(b.email,200),phone:text(b.phone,40),updatedAt:now()});result=companyView(u,company);
      } else if(path==='member-role'||path==='member-remove') {
        companyOwner(u,b.companyId);const target=state.members.find(m=>m.companyId===b.companyId&&m.userId===b.userId);if(!target)error(404,'Teamlid niet gevonden.');if(target.role==='owner')error(400,'De eigenaar blijft aan dit bedrijf gekoppeld.');
        if(path==='member-role'){if(!['planner','driver'].includes(b.role))error(400,'Kies planner of chauffeur.');target.role=b.role;}
        else {if(jobs.some(j=>j.companyId===b.companyId&&j.driver===b.userId&&!['Afgerond','Geannuleerd'].includes(j.status)))error(409,'Dit teamlid heeft nog open opdrachten. Wijs ze opnieuw toe of rond ze eerst af.');state.members=state.members.filter(m=>m!==target);if(state.sharing[b.userId]?.companyId===b.companyId)stopSharing(b.userId);}
        result=companyView(u,state.companies.find(c=>c.id===b.companyId));
      } else if(path==='invite') {
        const m=member(u,b.companyId,true);if(b.role==='planner'&&m.role!=='owner')error(403,'Alleen de eigenaar kan planners uitnodigen.');
        const code=crypto.randomBytes(7).toString('hex').toUpperCase();const record={id:uuid(),companyId:b.companyId,hash:digest(code),role:b.role==='planner'?'planner':'driver',createdAt:now(),expires:now()+7*DAY,uses:0,maxUses:Number.isInteger(b.maxUses)&&finite(b.maxUses,1,30)?b.maxUses:1};state.invites.push(record);result={id:record.id,code,expires:record.expires,role:record.role,maxUses:record.maxUses};
      } else if(path==='invite-revoke') {
        member(u,b.companyId,true);const invite=state.invites.find(i=>i.id===b.id&&i.companyId===b.companyId);if(!invite)error(404,'Uitnodiging niet gevonden.');if(invite.role==='planner')companyOwner(u,b.companyId);invite.revoked=now();result={ok:true};
      } else if(path==='join') {
        throttle('join:'+u.id,2000);const invite=state.invites.find(x=>x.hash===digest(text(b.code,100).toUpperCase())&&!x.revoked&&x.expires>now()&&x.uses<(x.maxUses||30));if(!invite)error(400,'Deze bedrijfscode is ongeldig of verlopen.');
        if(!state.members.some(x=>x.userId===u.id&&x.companyId===invite.companyId)){state.members.push({companyId:invite.companyId,userId:u.id,role:invite.role});invite.uses++;}result=companyView(u,state.companies.find(c=>c.id===invite.companyId));
      } else if(path==='vehicle') {
        member(u,b.companyId,true);if(!text(b.name,100)||!NAV_TYPES.includes(b.type))error(400,'Vul een naam en voertuigtype in.');
        const old=b.id?state.vehicles.find(x=>x.id===b.id&&x.companyId===b.companyId):null;if(b.id&&!old)error(404,'Voertuig niet gevonden.');
        const record={id:old?.id||uuid(),companyId:b.companyId,name:text(b.name,100),plate:text(b.plate,20).toUpperCase(),type:b.type,odometer:finite(Number(b.odometer),0,10000000)?Number(b.odometer):0,maintenanceAt:finite(Number(b.maintenanceAt),0,10000000)?Number(b.maintenanceAt):0,note:text(b.note,500),updatedAt:now()};if(old)Object.assign(old,record);else state.vehicles.push(record);result=record;
      } else if(path==='sharing') {
        state.positions=state.positions.filter(x=>x.userId!==u.id);
        if(b.enabled){member(u,b.companyId);state.sharing[u.id]={companyId:b.companyId,enabledAt:now()};}else delete state.sharing[u.id];result={enabled:!!state.sharing[u.id]};
      } else if(path==='position') {
        const consent=state.sharing[u.id];if(!consent)error(403,'Zet het delen van je locatie eerst zelf aan.');member(u,consent.companyId);
        if(!coordinate(b.coords)||!finite(b.accuracy,0,20000)||!finite(b.timestamp,now()-90000,now()+10000))error(400,'Geen recente, geldige GPS-positie ontvangen.');
        const vehicle=b.vehicleId?state.vehicles.find(x=>x.id===b.vehicleId&&x.companyId===consent.companyId):null;if(b.vehicleId&&!vehicle)error(400,'Kies een voertuig uit dit bedrijf.');requireConfiguredFeature(u,'fleet',consent.companyId);
        throttle('position:'+u.id,4000);const record={userId:u.id,companyId:consent.companyId,coords:b.coords.slice(0,2),accuracy:b.accuracy,speed:finite(b.speed,0,120)?b.speed:null,heading:finite(b.heading,0,360)?b.heading:null,vehicleId:vehicle?.id||null,updatedAt:b.timestamp};state.positions=state.positions.filter(x=>x.userId!==u.id);state.positions.push(record);result={ok:true,updatedAt:record.updatedAt};
      } else if(path==='job') {
        requireConfiguredFeature(u,'business',b.companyId);
        member(u,b.companyId,true);member(u,b.companyId);if(!state.members.some(x=>x.companyId===b.companyId&&x.userId===b.driver))error(400,'Kies een chauffeur uit dit bedrijf.');
        if(!text(b.details?.Klant)||!text(b.details?.['Laadadres / werkadres']))error(400,'Klant en werkadres zijn verplicht.');
        const old=b.id?jobs.find(x=>x.id===b.id&&x.companyId===b.companyId):null;if(b.id&&!old)error(404,'Werkbon niet gevonden.');if(old&&old.status!=='Toegewezen')error(409,'Een geaccepteerde werkbon kun je niet meer wijzigen.');
        const allowed=['Klant','Contactpersoon','Telefoon','Referentie','Laadadres / werkadres','Losadres (optioneel)','Datum en tijd','Lostijd','Werkzaamheden / lading','Gewicht','Voertuig','Instructies'];
        const record={id:old?.id||uuid(),companyId:b.companyId,driver:b.driver,details:Object.fromEntries(allowed.filter(k=>b.details[k]).map(k=>[k,text(b.details[k],k==='Instructies'?2000:500)])),status:'Toegewezen',createdAt:old?.createdAt||now(),updatedAt:now(),history:old?.history||[]};if(old)Object.assign(old,record);else jobs.push(record);jobEvent(old||record,u,old?'updated':'created',old?'Opdracht bijgewerkt':'Opdracht toegewezen');result=old||record;
      } else if(path==='job-status') {
        const job=jobAccess(u,b.id);if(job.driver!==u.id)error(403,'Alleen de toegewezen chauffeur kan de uitvoering bevestigen.');
        if(!JOB_STATES.includes(b.status)||JOB_STATES[JOB_STATES.indexOf(job.status)+1]!==b.status||!JOB_STATES.includes(job.status))error(409,'De status is inmiddels gewijzigd. Vernieuw de werkbon.');if(b.status==='Afgerond'&&!job.proof)error(400,'Voeg eerst een ondertekend opleverbewijs toe.');
        job.status=b.status;jobEvent(job,u,'status',b.note);result=job;
      } else if(path==='job-proof') {
        const job=jobAccess(u,b.id);if(job.driver!==u.id||job.status!=='Uitgevoerd'||job.proof)error(409,'Leg een opleverbewijs vast nadat het werk is uitgevoerd. Een bestaand bewijs kan niet worden overschreven.');
        // Existing app clients may submit a larger signature; keep their compatible limit.
        const proofImage=v=>typeof v==='string'&&v.length<500000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
        if(!proofImage(b.signature)||!text(b.signer,100)||(b.photo&&!proofImage(b.photo)))error(400,'Naam en handtekening zijn verplicht. Kies een kleinere foto.');
        job.proof={signer:text(b.signer,100),notes:text(b.notes,2000),signature:b.signature,photo:b.photo||'',signedAt:new Date(now()).toISOString()};jobEvent(job,u,'proof','Ondertekend door '+job.proof.signer);result=job;
      } else if(path==='job-note') {
        const job=jobAccess(u,b.id);if(['Afgerond','Geannuleerd'].includes(job.status))error(409,'Deze werkbon is afgesloten.');if(!text(b.note,1000))error(400,'Vul een notitie in.');jobEvent(job,u,'note',b.note);result=job;
      } else if(path==='job-cancel') {
        const job=jobAccess(u,b.id,true);if(['Afgerond','Geannuleerd'].includes(job.status))error(409,'Deze werkbon is al afgesloten.');if(!text(b.reason,1000))error(400,'Vul de reden voor annuleren in.');job.status='Geannuleerd';jobEvent(job,u,'cancelled',b.reason);result=job;
      } else if(path==='admin-catalog') {
        admin(u);const product=state.catalog.products.find(x=>x.id===b.id);if(!product)error(404,'Pakket niet gevonden.');
        if(['basic-car','basic-foot'].includes(product.id)&&b.priceCents!==0)error(400,'Auto en wandelen blijven gratis.');
        if(b.priceCents!==null&&!Number.isInteger(b.priceCents)||b.priceCents!==null&&!finite(b.priceCents,0,9999999))error(400,'Gebruik een geldig bedrag in centen.');
        product.priceCents=b.priceCents;product.name=text(b.name||product.name,100);product.enabled=typeof b.enabled==='boolean'?b.enabled:product.enabled;result=product;
      } else if(path==='admin-grant') {
        admin(u);if(!users.has(b.userId)||!Array.isArray(b.features)||!b.features.length||!b.features.every(x=>FEATURES.includes(x))||!finite(b.expires,now()+60000,now()+5*365*DAY))error(400,'Kies een account, functies en einddatum.');
        const record={id:uuid(),userId:b.userId,features:[...new Set(b.features)],expires:b.expires,createdAt:now(),category:NAV_TYPES.includes(b.category)?b.category:'all',by:u.id};state.grants.push(record);state.audit.push({by:u.id,action:'grant',userId:b.userId,at:now(),features:record.features});result=record;
      } else if(path==='admin-grant-revoke') {
        admin(u);const grant=state.grants.find(g=>g.id===b.id);if(!grant)error(404,'Toegang niet gevonden.');grant.revoked=now();state.audit.push({by:u.id,action:'revoke',userId:grant.userId,at:now(),features:grant.features});result={ok:true};
      } else if(path==='admin-coupon') {
        admin(u);const code=text(b.code,60).toUpperCase();if(code.length<6||!finite(b.days,1,365)||!Number.isInteger(b.uses)||!finite(b.uses,1,1000)||!Array.isArray(b.features)||!b.features.length||!b.features.every(x=>FEATURES.includes(x)))error(400,'Gebruik een code van 6 tekens, geldige functies, dagen en aantal.');
        if(state.coupons.some(x=>x.hash===digest(code)))error(409,'Deze code bestaat al.');const record={id:uuid(),hash:digest(code),name:text(b.name||code.slice(0,3)+'…',80),features:b.features,days:b.days,maxUses:b.uses,usedBy:[],expires:now()+365*DAY,createdAt:now()};state.coupons.push(record);result={id:record.id,name:record.name};
      } else if(path==='admin-coupon-revoke') {
        admin(u);const coupon=state.coupons.find(c=>c.id===b.id);if(!coupon)error(404,'Code niet gevonden.');coupon.expires=now();state.audit.push({by:u.id,action:'coupon-revoke',at:now()});result={ok:true};
      } else if(path==='redeem') {
        throttle('redeem:'+u.id,3000);const coupon=state.coupons.find(x=>x.hash===digest(text(b.code,60).toUpperCase())&&x.expires>now());if(!coupon||coupon.usedBy.length>=coupon.maxUses||coupon.usedBy.includes(u.id))error(400,'Deze code is ongeldig, gebruikt of verlopen.');
        const grant={id:uuid(),userId:u.id,features:coupon.features,createdAt:now(),expires:now()+coupon.days*DAY,category:'all',by:'code'};coupon.usedBy.push(u.id);state.grants.push(grant);result=entitlements(u);
      } else error(404,'Functie niet gevonden.');
      await persist();return {status:200,data:result};
    } catch(e) {if(!e.status)console.warn('Mobility operation failed:',e.name);return {status:e.status||503,data:{error:e.status?e.message:'Opslaan is niet gelukt. Probeer het opnieuw.'}};}
  }
  function stopSharing(userId) { delete state.sharing[userId];state.positions=state.positions.filter(x=>x.userId!==userId); }
  // Writes are serialized so a failed database write can be rolled back without
  // overwriting another driver's concurrent changes.
  let writes=Promise.resolve();
  function handle(ctx) {
    if(ctx.method!=='POST'||ctx.path==='nearby')return dispatch(ctx);
    const operation=writes.catch(()=>{}).then(async()=>{
      const before=structuredClone(state),jobsBefore=structuredClone(jobs);
      const result=await dispatch(ctx);
      if(result.status>=400){state=before;jobs.splice(0,jobs.length,...jobsBefore);}
      return result;
    });
    writes=operation;return operation;
  }
  return {load,snapshot,handle,entitlements,allows,stopSharing};
}

module.exports={createMobilityService,distance,coordinate,initialCatalog};
