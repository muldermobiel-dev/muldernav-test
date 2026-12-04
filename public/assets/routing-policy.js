/* Shared route eligibility checks. These supplement, rather than replace, the provider's road data. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MulderRoutingPolicy=api;})(typeof window==='object'?window:this,()=>{
  'use strict';
  const revision='2026-12-04.1';
  const valid=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
  const distance=(a,b)=>Math.hypot((b[0]-a[0])*Math.cos((a[1]+b[1])*Math.PI/360),b[1]-a[1])*111195;
  function box(point,radius=85){
    const dy=radius/111195,dx=dy/Math.max(.05,Math.cos(point[1]*Math.PI/180));
    return [[point[0]-dx,point[1]-dy],[point[0]+dx,point[1]-dy],[point[0]+dx,point[1]+dy],[point[0]-dx,point[1]+dy],[point[0]-dx,point[1]-dy]];
  }
  const restrictions=[{
    id:'rws-a27-merwedebrug-hgv-coach',name:'Merwedebrug (A27)',types:['truck','bus'],
    start:'2026-07-18T15:30:00Z',end:null,reviewedAt:'2026-12-04',
    source:'Rijkswaterstaat',sourceUrl:'https://www.rijkswaterstaat.nl/wegen/wegenoverzicht/a27/merwedebrug',
    // RWS's published map marks the crossing at this point. The narrow barrier covers both carriageways.
    sourceGeometryUrl:'https://services-eu1.arcgis.com/4D1GBrbE6xp1T4YG/arcgis/rest/services/Merwedebrug_(weergave)/FeatureServer/0',
    polygon:box([4.94234479927271,51.8269695754876],85),
    explanation:'Verboden voor vrachtauto’s en touringcars. De uitzondering voor lijnbussen wordt niet verondersteld.'
  }];
  function active(type,now=Date.now()){return restrictions.filter(r=>r.types.includes(type)&&Date.parse(r.start)<=now&&(!r.end||Date.parse(r.end)>now));}
  function inside(p,ring){
    let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;
    }return hit;
  }
  function intersects(a,b,c,d){
    const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
    const overlap=(p,q,r)=>Math.min(p[0],q[0])-1e-12<=r[0]&&r[0]<=Math.max(p[0],q[0])+1e-12&&Math.min(p[1],q[1])-1e-12<=r[1]&&r[1]<=Math.max(p[1],q[1])+1e-12;
    const x=cross(a,b,c),y=cross(a,b,d),u=cross(c,d,a),v=cross(c,d,b);
    return x*y<0&&u*v<0||Math.abs(x)<1e-12&&overlap(a,b,c)||Math.abs(y)<1e-12&&overlap(a,b,d)||Math.abs(u)<1e-12&&overlap(c,d,a)||Math.abs(v)<1e-12&&overlap(c,d,b);
  }
  function crosses(points,ring){
    if(!Array.isArray(points)||points.length<2||!points.every(valid)||!Array.isArray(ring)||ring.length<4||!ring.every(valid))return false;
    const minX=Math.min(...ring.map(p=>p[0])),maxX=Math.max(...ring.map(p=>p[0])),minY=Math.min(...ring.map(p=>p[1])),maxY=Math.max(...ring.map(p=>p[1]));
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];if(Math.max(a[0],b[0])<minX||Math.min(a[0],b[0])>maxX||Math.max(a[1],b[1])<minY||Math.min(a[1],b[1])>maxY)continue;
      if(inside(a,ring)||inside(b,ring))return true;
      for(let j=1;j<ring.length;j++)if(intersects(a,b,ring[j-1],ring[j]))return true;
    }return false;
  }
  const yes=value=>value===true||value===1||value==='true';
  function has(route,key){
    const flag={ferry:'has_ferry',toll:'has_toll',motorway:'has_highway'}[key];
    if(yes(route.restrictions?.[key])||yes(route.summary?.[flag]))return true;
    for(const leg of route.legs||[]){
      if(yes(leg.summary?.[flag])||yes(leg.restrictions?.[key]))return true;
      for(const s of leg.steps||[]){
        if(yes(s.restrictions?.[key])||key==='ferry'&&(s.mode==='ferry'||yes(s.ferry)||/ferry/i.test(s.maneuver?.type||'')))return true;
        if((s.intersections||[]).some(i=>(i.classes||[]).includes(key)))return true;
      }
    }return false;
  }
  function inspect(route,{type='car',avoid=[],now=Date.now()}={}){
    const points=route?.geometry?.coordinates,violations=[];
    if(route?.geometry?.type!=='LineString'||!Array.isArray(points)||points.length<2||!points.every(valid))return [{id:'geometry',name:'Ongeldige routegeometrie'}];
    for(const key of avoid)if(has(route,key))violations.push({id:key,name:{ferry:'Veerpont',toll:'Tolweg',motorway:'Snelweg'}[key]||key});
    for(const rule of active(type,now))if(crosses(points,rule.polygon))violations.push({id:rule.id,name:rule.name,source:rule.source,sourceUrl:rule.sourceUrl});
    return violations;
  }
  function profile({vehicles,activeVehicleId,professional}={}){
    // The explicitly selected saved vehicle is authoritative after account/device restoration.
    if(Array.isArray(vehicles)&&activeVehicleId){const selected=vehicles.find(v=>v&&v.id===activeVehicleId);if(selected)return selected;}
    return professional&&typeof professional==='object'?professional:{type:'car',avoid:[]};
  }
  function settings(value={},type=value.type||'car'){
    const result={type,adr:!!value.adr};
    for(const key of ['height','width','length','mass','axle'])result[key]=Number(value[key])||0;
    return result;
  }
  function accepts(route,value,avoid=[],now=Date.now()){
    const type=value.type||'car',check=route?.routePolicy;
    return !!check&&check.revision===revision&&check.checkedAt<=now+60000&&now-check.checkedAt<1800000&&JSON.stringify(check.profile)===JSON.stringify(settings(value,type))&&avoid.every(key=>check.avoid?.includes(key))&&!inspect(route,{type,avoid,now}).length;
  }
  function pointAt(points,fraction){
    if(!points?.length)return null;const lengths=points.slice(1).map((b,i)=>distance(points[i],b)),total=lengths.reduce((n,x)=>n+x,0);let remaining=total*Math.max(0,Math.min(1,fraction));
    for(let i=0;i<lengths.length;i++){if(remaining<=lengths[i]){const t=remaining/(lengths[i]||1),a=points[i],b=points[i+1];return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];}remaining-=lengths[i];}return points.at(-1);
  }
  function same(a,b){
    const pa=a.geometry?.coordinates||[],pb=b.geometry?.coordinates||[];if(pa.length<2||pb.length<2)return false;
    const near=(p,points)=>{const k=Math.cos(p[1]*Math.PI/180);let best=Infinity;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=(b[0]-a[0])*k,y=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*k*x+(p[1]-a[1])*y)/(x*x+y*y||1)));best=Math.min(best,Math.hypot((p[0]-a[0])*k-t*x,p[1]-a[1]-t*y)*111195);}return best<150;};
    let matched=0;for(let i=1;i<=12;i++)if(near(pointAt(pa,i/13),pb)&&near(pointAt(pb,i/13),pa))matched++;
    return matched>=11&&Math.abs((a.distance||0)-(b.distance||0))<Math.max(500,Math.min(a.distance||0,b.distance||0)*.06);
  }
  return {revision,restrictions,active,valid,distance,box,inside,crosses,has,inspect,profile,settings,accepts,pointAt,same};
});
