/* Shared route comparison and visible-map geometry, without map-engine state. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MulderRouteOverview=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const colors=['#55b7ff','#f4bd70','#bbacff','#8bd7bf'];
  const valid=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
  const points=r=>(r?.geometry?.coordinates||[]).filter(valid);
  function bounds(routes){
    let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
    for(const route of routes||[])for(const [x,y] of points(route)){west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);}
    return Number.isFinite(west)?[[west,south],[east,north]]:null;
  }
  function roads(route){
    const refs=new Map(),names=new Map();let order=0;
    for(const leg of route?.legs||[])for(const step of leg.steps||[]){
      const distance=Math.max(0,Number(step.distance)||0);
      const add=(map,value)=>{const entry=map.get(value);if(entry)entry.distance+=distance;else map.set(value,{value,distance,order:order++});};
      for(const ref of String(step.ref||'').split(/[;,|]/).map(s=>s.trim().replace(/\b([A-Za-z]+)\s+(\d)/g,'$1$2')).filter(Boolean))add(refs,ref);
      if(step.name&&distance>=150)add(names,String(step.name));
    }
    const chosen=[...(refs.size?refs:names).values()].sort((a,b)=>b.distance-a.distance).slice(0,refs.size?3:2).sort((a,b)=>a.order-b.order);
    return chosen.length?'via '+chosen.map(x=>x.value).join(' · '):'Lokale wegen';
  }
  function duration(seconds){const minutes=Math.max(1,Math.ceil((Number(seconds)||0)/60));return minutes>=60?Math.floor(minutes/60)+' u'+(minutes%60?' '+minutes%60+' min':''):minutes+' min';}
  function describe(routes){
    const fastest=Math.min(...routes.map(r=>Number(r.duration)||0));
    return routes.map((route,index)=>({index,color:colors[index%colors.length],title:'Route '+(index+1),fastest:(Number(route.duration)||0)===fastest,time:duration(route.duration),distance:(Math.max(0,Number(route.distance)||0)/1000).toLocaleString('nl-NL',{maximumFractionDigits:1})+' km',extraMinutes:Math.max(0,Math.round(((Number(route.duration)||0)-fastest)/60)),delayMinutes:route.traffic?.available?Math.max(0,Math.round((Number(route.traffic.delaySeconds)||0)/60)):null,roads:roads(route)}));
  }
  function padding(width,height,panel,bar){
    const top=Math.max(32,(bar?.bottom||44)+24),result={top,bottom:32,left:32,right:32};
    if(panel&&panel.width>width*.65)result.bottom=Math.max(32,height-panel.top+24);
    else if(panel)result.left=Math.max(32,panel.right+32);
    return result;
  }
  const project=p=>[p[0],Math.log(Math.tan(Math.PI/4+Math.max(-85,Math.min(85,p[1]))*Math.PI/360))*180/Math.PI];
  function atFraction(coords,fraction){
    if(!coords.length)return null;if(coords.length===1)return coords[0];
    const lengths=[0];for(let i=1;i<coords.length;i++){const a=project(coords[i-1]),b=project(coords[i]);lengths.push(lengths.at(-1)+Math.hypot(b[0]-a[0],b[1]-a[1]));}
    const target=lengths.at(-1)*fraction,index=Math.max(1,lengths.findIndex(n=>n>=target)),ratio=(target-lengths[index-1])/(lengths[index]-lengths[index-1]||1),a=coords[index-1],b=coords[index];
    return [a[0]+(b[0]-a[0])*ratio,a[1]+(b[1]-a[1])*ratio];
  }
  function distanceToLine(point,coords){
    const p=project(point);let best=Infinity;const stride=Math.max(1,Math.floor(coords.length/80));
    for(let i=0;i<coords.length-1;i+=stride){const a=project(coords[i]),b=project(coords[Math.min(coords.length-1,i+stride)]),dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));best=Math.min(best,Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t));}
    return best;
  }
  function anchors(routes){
    const all=routes.map(points);
    return all.map((coords,index)=>{
      if(!coords.length)return null;
      const fractions=[.5,.35,.65,.22,.78],others=all.filter((line,i)=>i!==index&&line.length>1);
      const candidates=fractions.map(f=>{const point=atFraction(coords,f),separation=others.length?Math.min(...others.map(line=>distanceToLine(point,line))):0;return {point,separation};});
      candidates.sort((a,b)=>b.separation-a.separation);
      return candidates[0].separation>0.0001?candidates[0].point:atFraction(coords,.3+index*.17%0.45);
    });
  }
  function candidates(route){const coords=points(route);return [.22,.35,.5,.65,.78].map(f=>atFraction(coords,f)).filter(Boolean);}
  return {bounds,roads,duration,describe,padding,anchors,candidates};
});
