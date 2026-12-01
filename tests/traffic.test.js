const {test}=require('node:test');
const assert=require('node:assert/strict');
const {gzipSync}=require('node:zlib');
const {Readable}=require('node:stream');
const {parseTraffic,createTrafficService,routeTraffic}=require('../modules/traffic-service');
const NOW=Date.parse('2026-12-01T10:00:00Z');
const xml=extra=>`<d:publication xmlns:d="urn:datex" xmlns:s="urn:situation" xmlns:l="urn:location" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><d:publicationTime>2026-12-01T09:59:00Z</d:publicationTime><s:situationRecord id="queue-1" xsi:type="s:AbnormalTraffic"><s:validity><s:overallStartTime>2026-12-01T09:00:00Z</s:overallStartTime></s:validity><l:gmlLineString><l:posList>52 5 52.001 5 52.002 5</l:posList></l:gmlLineString><s:queueLength>220</s:queueLength><s:delayTimeValue>120</s:delayTimeValue></s:situationRecord>${extra||''}</d:publication>`;
test('NDW feed parsing uses real coordinates, reported delays and validity periods',()=>{
  const extra='<s:situationRecord id="expired" xsi:type="s:Accident"><s:overallEndTime>2026-12-01T09:00:00Z</s:overallEndTime><l:pointCoordinates><l:latitude>52</l:latitude><l:longitude>5</l:longitude></l:pointCoordinates></s:situationRecord><s:situationRecord id="future" xsi:type="s:Accident"><s:overallStartTime>2026-12-02T09:00:00Z</s:overallStartTime><l:pointCoordinates><l:latitude>52</l:latitude><l:longitude>5</l:longitude></l:pointCoordinates></s:situationRecord>';
  const feed=parseTraffic(xml(extra),NOW);assert.equal(feed.stale,false);assert.equal(feed.items.length,1);assert.deepEqual(feed.items[0].geometry.coordinates,[[5,52],[5,52.001],[5,52.002]]);assert.equal(feed.items[0].delaySeconds,120);
  assert.equal(parseTraffic(xml(),NOW+11*60000).stale,true);
});
test('traffic XML rejects external entities and absent publication times',()=>{
  assert.throws(()=>parseTraffic('<!DOCTYPE x [<!ENTITY file SYSTEM "file:///etc/passwd">]>'+xml(),NOW));
  assert.throws(()=>parseTraffic('<root/>',NOW));
});
test('a queue influences only a matching route direction',()=>{
  const traffic=parseTraffic(xml(),NOW),forward={geometry:{coordinates:[[5,51.999],[5,52],[5,52.001],[5,52.002],[5,52.003]]}};
  assert.equal(routeTraffic(forward,traffic).delaySeconds,120);
  assert.equal(routeTraffic({geometry:{coordinates:forward.geometry.coordinates.slice().reverse()}},traffic).delaySeconds,0);
  assert.equal(routeTraffic(forward,{...traffic,stale:true}).available,false);
});
test('traffic downloads are deduplicated and errors never masquerade as fresh data',async()=>{
  let time=NOW,calls=0,fail=false;
  const service=createTrafficService({now:()=>time,fetchImpl:async()=>{calls++;if(fail)throw Error('Unavailable');return {ok:true,body:Readable.from([gzipSync(xml())])};}});
  const pair=await Promise.all([service.snapshot(),service.snapshot()]);assert.equal(calls,1);assert.equal(pair[0].items.length,1);assert.equal(pair[1].stale,false);
  time+=70000;fail=true;const fallback=await service.snapshot();assert.equal(fallback.stale,true);assert.equal(fallback.items.length,1);assert.ok(fallback.error);
  await service.snapshot();assert.equal(calls,2);
});
