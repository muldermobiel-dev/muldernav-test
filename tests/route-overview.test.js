const {test}=require('node:test');
const assert=require('node:assert/strict');
const overview=require('../public/assets/route-overview');
const route=(coordinates,duration=2580,ref='A2')=>({geometry:{type:'LineString',coordinates},duration,distance:36200,legs:[{steps:[{distance:12000,ref}]}]});

test('comparison bounds include the complete alternative instead of only the selected route',()=>{
  const routes=[route([[5,52],[5.1,52.2]]),route([[5,52],[5.5,52.4],[5.1,52.2]])];
  assert.deepEqual(overview.bounds(routes),[[5,52],[5.5,52.4]]);
  assert.deepEqual(overview.bounds(routes.slice().reverse()),overview.bounds(routes));
  assert.equal(overview.bounds([{geometry:{coordinates:[[NaN,52],[500,52]]}}]),null);
});
test('map framing excludes a real bottom sheet or landscape sidebar and the map header',()=>{
  const phone=overview.padding(390,844,{top:530,right:376,width:362},{bottom:60});
  assert.equal(844-phone.bottom,506);assert.equal(phone.top,84);
  assert.ok(844-phone.top-phone.bottom>=400);
  const landscape=overview.padding(844,390,{top:76,right:326,width:312},{bottom:58});
  assert.equal(landscape.left,358);assert.equal(landscape.bottom,32);
  assert.ok(844-landscape.left-landscape.right>=400);
});
test('route descriptions compare traffic-inclusive times without adding queue delay twice',()=>{
  const first=route([[5,52],[5.1,52.2]]),second=route([[5,52],[5.5,52.4],[5.1,52.2]],4500,'A27');
  second.traffic={available:true,delaySeconds:1740};
  const rows=overview.describe([first,second]);
  assert.equal(rows[0].time,'43 min');assert.equal(rows[1].time,'1 u 15 min');
  assert.equal(rows[1].extraMinutes,32);assert.equal(rows[1].delayMinutes,29);
  assert.equal(rows[0].delayMinutes,null);assert.notEqual(rows[0].color,rows[1].color);
  assert.equal(rows[1].roads,'via A27');assert.equal(second.duration,4500);
});
test('road summaries use the main roads and label anchors prefer the distinct branches',()=>{
  const first=route([[5,52],[5.1,52.2]]),second=route([[5,52],[5.5,52.1],[5.1,52.2]],3000);
  first.legs[0].steps=[{distance:500,ref:'N 322'},{distance:20000,ref:'A 2'},{distance:100,ref:'A2'},{distance:1000,ref:'A27'}];
  assert.equal(overview.roads(first),'via N322 · A2 · A27');
  const anchors=overview.anchors([first,second]);assert.equal(anchors.length,2);
  assert.ok(anchors[1][0]>5.2);assert.notDeepEqual(anchors[0],anchors[1]);
  assert.deepEqual(overview.anchors([route([[5,52],[5,52]])]),[[5,52]]);
});
test('alternative label positions stay on their route and preserve provider geometry',()=>{
  const input=route([[5,52],[5,52.4]]),original=structuredClone(input);
  const choices=overview.candidates(input);
  assert.equal(choices.length,5);
  for(const p of choices){assert.equal(p[0],5);assert.ok(p[1]>52&&p[1]<52.4);}
  assert.deepEqual(input,original);
  assert.equal(overview.duration(3600),'1 u');
});
