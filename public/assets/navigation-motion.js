/* Display-only GPS interpolation. Guidance, speed and trip recording keep the original fixes. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MulderNavigationMotion=api;})(typeof window==='object'?window:this,()=>{
  'use strict';
  const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const distance=(a,b)=>Math.hypot((b[0]-a[0])*Math.cos((a[1]+b[1])*Math.PI/360),b[1]-a[1])*111195;
  const angle=(a,b,t)=>((a+(((b-a+540)%360)-180)*t)%360+360)%360;
  const bearing=(a,b)=>(Math.atan2((b[0]-a[0])*Math.cos((a[1]+b[1])*Math.PI/360),b[1]-a[1])*180/Math.PI+360)%360;
  function model(points){
    if(!Array.isArray(points)||points.length<2||!points.every(valid))return null;
    const cumulative=[0];for(let i=1;i<points.length;i++)cumulative.push(cumulative[i-1]+distance(points[i-1],points[i]));
    return {points,cumulative,total:cumulative.at(-1)};
  }
  function at(path,along){
    along=clamp(along,0,path.total);let lo=1,hi=path.points.length-1;
    while(lo<hi){const mid=(lo+hi)>>1;if(path.cumulative[mid]<along)lo=mid+1;else hi=mid;}
    const a=path.points[lo-1],b=path.points[lo],t=(along-path.cumulative[lo-1])/(path.cumulative[lo]-path.cumulative[lo-1]||1);
    return {point:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],bearing:bearing(a,b),path,along};
  }
  function project(path,point,accuracy=20){
    if(!path||!valid(point))return {point,bearing:null};
    const k=Math.cos(point[1]*Math.PI/180);let best=Infinity,along=0;
    for(let i=1;i<path.points.length;i++){
      const a=path.points[i-1],b=path.points[i],x=(b[0]-a[0])*k,y=b[1]-a[1];
      const t=clamp(((point[0]-a[0])*k*x+(point[1]-a[1])*y)/(x*x+y*y||1),0,1);
      const q=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],d=distance(point,q);
      if(d<best-.01){best=d;along=path.cumulative[i-1]+t*(path.cumulative[i]-path.cumulative[i-1]);}
    }
    return best<=Math.min(35,Math.max(15,accuracy||20))?at(path,along):{point,bearing:null};
  }
  function interpolate(a,b,t){
    t=clamp(t,0,1);if(t===1)return {...b,point:b.point.slice()};
    // Follow the measured road between fixes, including corners. Never cut across a bend.
    const follows=a.path&&a.path===b.path&&Number.isFinite(a.along)&&Number.isFinite(b.along)&&Math.abs(b.along-a.along)<=Math.max(100,distance(a.point,b.point)*4);
    const pose=follows?at(a.path,a.along+(b.along-a.along)*t):{point:[a.point[0]+(b.point[0]-a.point[0])*t,a.point[1]+(b.point[1]-a.point[1])*t]};
    pose.bearing=angle(Number.isFinite(a.bearing)?a.bearing:b.bearing||0,Number.isFinite(b.bearing)?b.bearing:a.bearing||0,t);
    return pose;
  }
  function create({render,request=callback=>requestAnimationFrame(callback),cancel=id=>cancelAnimationFrame(id),now=()=>performance.now()}){
    let pose=null,transition=null,frame=null,lastAt=null,interval=1000;
    const sample=time=>transition?interpolate(transition.from,transition.to,(time-transition.at)/transition.duration):pose;
    const tick=time=>{
      frame=null;if(!transition)return;
      pose=sample(time);render(pose);
      if(time<transition.at+transition.duration)frame=request(tick);else transition=null;
    };
    return {
      push(target,{immediate=false}={}){
        if(!valid(target?.point))return;
        const time=now(),gap=lastAt===null?null:time-lastAt;pose=sample(time);
        if(gap!==null&&gap>=100&&gap<=2500)interval=clamp(gap,100,1200);
        lastAt=time;
        if(frame!==null){cancel(frame);frame=null;}
        if(!pose||immediate||gap>5000||distance(pose.point,target.point)>200){
          transition=null;pose={...target,point:target.point.slice()};render(pose);return;
        }
        if(distance(pose.point,target.point)<.03&&Math.abs(angle(pose.bearing||0,target.bearing||0,1)-(pose.bearing||0))<.1){transition=null;pose={...target,point:target.point.slice()};return;}
        transition={from:pose,to:{...target,point:target.point.slice()},at:time,duration:interval};frame=request(tick);
      },
      current(){return sample(now());},
      redraw(){const current=sample(now());if(current)render(current);},
      stop(){if(frame!==null)cancel(frame);frame=null;transition=null;pose=null;lastAt=null;interval=1000;}
    };
  }
  return {model,at,project,interpolate,angle,distance,create};
});
