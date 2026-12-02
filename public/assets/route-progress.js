/* Pure route projection shared by navigation and regression checks. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MulderRouteProgress=api;})(typeof window==='object'?window:this,()=>{
  'use strict';
  const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
  const meters=(a,b)=>Math.hypot((b[0]-a[0])*Math.cos((a[1]+b[1])*Math.PI/360),b[1]-a[1])*111000;
  function model(route){
    const segments=[];let totalSeconds=0,totalMeters=0;
    const steps=route.legs?.flatMap(leg=>leg.steps)||[];
    const add=(points,seconds,stepIndex)=>{
      if(!Array.isArray(points)||!points.every(valid))return;
      const lengths=points.slice(1).map((b,i)=>meters(points[i],b)),length=lengths.reduce((n,x)=>n+x,0);
      if(!length)return;
      for(let i=1;i<points.length;i++){if(lengths[i-1]<.01)continue;const duration=Math.max(0,Number(seconds)||0)*lengths[i-1]/length;segments.push({a:points[i-1],b:points[i],meters:lengths[i-1],seconds:duration,atSeconds:totalSeconds,atMeters:totalMeters,stepIndex});totalSeconds+=duration;totalMeters+=lengths[i-1];}
    };
    steps.forEach((s,i)=>add(s.geometry?.coordinates,s.duration,i));
    if(!segments.length)add(route.geometry?.coordinates,route.baseDuration??route.duration,0);
    return {segments,totalSeconds,totalMeters};
  }
  function remaining(routeModel,position,{minSegment=0,accuracy=20}={}){
    const {segments,totalSeconds,totalMeters}=routeModel;if(!valid(position)||!segments.length)return null;
    let best=null;const k=Math.cos(position[1]*Math.PI/180);
    for(let i=Math.max(0,minSegment-2);i<segments.length;i++){
      const s=segments[i],x=(s.b[0]-s.a[0])*k,y=s.b[1]-s.a[1],px=(position[0]-s.a[0])*k,py=position[1]-s.a[1],fraction=Math.max(0,Math.min(1,(px*x+py*y)/(x*x+y*y||1))),distance=Math.hypot(px-fraction*x,py-fraction*y)*111000;
      if(!best||distance<best.distance-.1)best={segment:i,fraction,distance,point:[s.a[0]+fraction*(s.b[0]-s.a[0]),s.a[1]+fraction*(s.b[1]-s.a[1])]};
    }
    if(!best)return null;const s=segments[best.segment],points=[best.point,...segments.slice(best.segment).map(s=>s.b)];
    return {...best,baseSeconds:Math.max(0,totalSeconds-s.atSeconds-s.seconds*best.fraction),meters:Math.max(0,totalMeters-s.atMeters-s.meters*best.fraction),offRoute:best.distance>Math.max(60,accuracy*2),geometry:{type:'LineString',coordinates:points.slice(0,16000)}};
  }
  const shouldApply=({session,currentSession,route,currentRoute,origin,position,accuracy,now,fixAt,startedAt,moving,nextTurnMeters,viaKey,currentViaKey})=>session===currentSession&&route===currentRoute&&viaKey===currentViaKey&&valid(position)&&accuracy<=50&&now-fixAt<=20000&&now-startedAt<35000&&meters(origin,position)<=100&&(!moving||nextTurnMeters>250);
  return {model,remaining,meters,shouldApply};
});
