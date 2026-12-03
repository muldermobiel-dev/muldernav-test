const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../public/assets/navigation-motion');

function clock(){
  let time=0,id=0;const queue=new Map(),frames=[];
  const motion=M.create({now:()=>time,request:fn=>{queue.set(++id,fn);return id;},cancel:id=>queue.delete(id),render:pose=>frames.push({time,...pose,point:pose.point.slice()})});
  return {motion,frames,pending:()=>queue.size,step(t){time=t;const jobs=[...queue.values()];queue.clear();jobs.forEach(fn=>fn(time));},set(t){time=t;}};
}
test('one frame carries the same continuous position for marker and camera between 1 Hz GPS fixes',()=>{
  const c=clock(),a={point:[5,52],bearing:0},b={point:[5,52.0002],bearing:0};
  c.motion.push(a);c.set(1000);c.motion.push(b);
  assert.deepEqual(c.frames.at(-1).point,a.point,'a new GPS fix does not jump the marker ahead of the camera');
  for(let t=1016;t<2000;t+=16)c.step(t);
  assert.ok(c.frames.length>60);assert.ok(c.frames.at(-1).point[1]<b.point[1]);
  for(let i=2;i<c.frames.length;i++)assert.ok(M.distance(c.frames[i-1].point,c.frames[i].point)<.5);
  c.step(2000);assert.deepEqual(c.frames.at(-1).point,b.point);assert.equal(c.pending(),0);
  const count=c.frames.length;c.step(10000);assert.equal(c.frames.length,count,'no prediction when GPS stops');
});
test('animation follows the road through a right angle instead of crossing the inside of a corner',()=>{
  const path=M.model([[5,52],[5,52.0001],[5.0002,52.0001]]);
  const a=M.project(path,[5,52.00002]),b=M.project(path,[5.00018,52.0001]);
  for(let i=0;i<=100;i++){
    const p=M.interpolate(a,b,i/100).point;
    assert.ok(Math.abs(p[0]-5)<1e-10||Math.abs(p[1]-52.0001)<1e-10);
  }
});
test('heading turns across north using the short arc',()=>{
  assert.equal(M.angle(359,1,.5),0);assert.equal(M.angle(1,359,.5),0);
  assert.equal(M.angle(350,10,.5),0);
});
test('retargeting mid-animation remains continuous, including a change of route',()=>{
  const c=clock();c.motion.push({point:[5,52],bearing:350});c.set(1000);c.motion.push({point:[5.0002,52],bearing:10});c.step(1400);
  const previous=c.motion.current();c.motion.push({point:[5.0003,52.0001],bearing:20});
  assert.deepEqual(c.motion.current().point,previous.point);assert.equal(c.pending(),1);
  c.step(1416);assert.ok(M.distance(previous.point,c.frames.at(-1).point)<1);
});
test('poor route matches keep the measured GPS position and cannot attract the vehicle to a distant road',()=>{
  const path=M.model([[5,52],[5.01,52]]),point=[5.001,52.003];
  assert.deepEqual(M.project(path,point,80),{point,bearing:null});
});
test('stale gaps, large relocations, hiding and stopping cancel old motion',()=>{
  const c=clock();c.motion.push({point:[5,52],bearing:0});c.set(1000);c.motion.push({point:[5.001,52],bearing:0});assert.equal(c.pending(),1);
  c.motion.stop();assert.equal(c.pending(),0);assert.equal(c.motion.current(),null);const count=c.frames.length;c.step(1500);assert.equal(c.frames.length,count);
  c.motion.push({point:[6,53],bearing:45});assert.deepEqual(c.frames.at(-1).point,[6,53]);
  c.set(8000);c.motion.push({point:[6.0001,53],bearing:45});assert.equal(c.pending(),0);assert.deepEqual(c.frames.at(-1).point,[6.0001,53]);
  c.set(9000);c.motion.push({point:[7,54],bearing:45});assert.equal(c.pending(),0);assert.deepEqual(c.frames.at(-1).point,[7,54]);
});
