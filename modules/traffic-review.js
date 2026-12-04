'use strict';
const {coordinate,distance}=require('./mobility-service');
const {routeTraffic}=require('./traffic-service');
const {respectsAvoid}=require('./routing-service');
const policy=require('../public/assets/routing-policy');
const motorized=['car','truck','bus','van','camper','trailer','motor','moped'];
function createTrafficReview({trafficService,routingService,now=()=>Date.now()}){
  async function review(body,user){
    if(!body||typeof body!=='object')return {status:400,data:{error:'Ongeldige route voor verkeerscontrole.'}};
    const coords=body.geometry?.coordinates,via=body.via||[],profile=body.profile||{},avoid=body.avoid||[];
    if(body.geometry?.type!=='LineString'||!Array.isArray(coords)||coords.length<2||coords.length>16000||!coords.every(coordinate)||!coordinate(body.a)||!coordinate(body.b)||distance(body.a,coords[0])>250||!Number.isFinite(body.baseSeconds)||body.baseSeconds<0||body.baseSeconds>7*86400||!Array.isArray(via)||via.length>6||!via.every(coordinate)||!Array.isArray(avoid)||!Array.isArray(profile.avoid||[])||![...avoid,...(profile.avoid||[])].every(x=>['ferry','toll','motorway'].includes(x)))return {status:400,data:{error:'Ongeldige route voor verkeerscontrole.'}};
    if(!motorized.includes(body.type))return {status:400,data:{error:'Verkeersomleidingen zijn beschikbaar voor motorvoertuigen.'}};
    if(profile.type&&profile.type!==body.type)return {status:400,data:{error:'Het voertuigprofiel is gewijzigd. Bereken een nieuwe route.'}};
    const assess=feed=>({...routeTraffic({geometry:body.geometry},feed),checkedAt:now()});
    let feed=await trafficService.snapshot(),current=assess(feed);
    const result={current,alternative:null,savedSeconds:0,reason:current.available?'current':'unavailable',nextCheckSeconds:60};
    if(policy.inspect({geometry:body.geometry},{type:body.type,now:now()}).length)return {status:200,data:{...result,reason:'restricted',blocked:true,error:'Deze route loopt over een brug die voor dit voertuig is afgesloten. Bereken een nieuwe route.'}};
    // Unknown or stale traffic never justifies changing the route. Only a
    // significant reported delay warrants an additional provider request.
    if(!current.available||current.delaySeconds<120||body.auto===false)return {status:200,data:result};
    const routed=await routingService.route({a:body.a,b:body.b,via,type:body.type,profile,avoid,alternatives:true},user);
    if(routed.status!==200)return {status:200,data:{...result,reason:'provider-unavailable',error:routed.data.error}};
    feed=await trafficService.snapshot();current=assess(feed);result.current=current;
    if(!current.available)return {status:200,data:{...result,reason:'unavailable'}};
    const baseline=body.baseSeconds+current.delaySeconds,minimum=Math.max(120,baseline*.08),rules=[...new Set([...avoid,...(profile.avoid||[])])];
    const candidates=routed.data.routes.filter(r=>r.traffic?.available&&r.traffic.publishedAt===current.publishedAt&&Number.isFinite(r.duration)&&r.duration>0&&respectsAvoid(r,rules)&&!policy.inspect(r,{type:body.type,avoid:rules,now:now()}).length).sort((a,b)=>a.duration-b.duration);
    const best=candidates[0],saving=best?Math.floor(baseline-best.duration):0;
    if(best&&saving>=minimum)return {status:200,data:{...result,reason:'faster',alternative:best,savedSeconds:saving}};
    return {status:200,data:{...result,reason:'no-faster-route'}};
  }
  return {review};
}
module.exports={createTrafficReview};
