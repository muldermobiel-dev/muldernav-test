const {test}=require('node:test');
const assert=require('node:assert/strict');
const {filterTrips,tripTotals,moneyCents,moveStop,mergeTrips}=require('../public/assets/journey-core');

test('trip filters and displayed totals use the same selected period and search',()=>{
  const trips=[{id:'one',start:new Date(2026,10,5,12).getTime(),end:new Date(2026,10,5,13).getTime(),meters:10000,kind:'Zakelijk',destination:'Utrecht',rate:.23},{id:'two',start:new Date(2026,10,6,12).getTime(),meters:5000,kind:'Privé',destination:'Amsterdam',rate:0},{id:'three',start:new Date(2026,9,6,12).getTime(),meters:25000,kind:'Zakelijk',destination:'Utrecht',rate:.25}];
  const selected=filterTrips(trips,{month:'2026-11',kind:'Zakelijk',search:'UTRECHT'});
  assert.deepEqual(selected.map(t=>t.id),['one']);assert.deepEqual(tripTotals(selected),{meters:10000,businessMeters:10000,reimbursementCents:230,duration:3600000,count:1});
  assert.equal(tripTotals(filterTrips(trips,{month:'2026-11'})).meters,15000);
});
test('expense amounts preserve cents and reject ambiguous or invalid inputs',()=>{
  assert.equal(moneyCents('12,34'),1234);assert.equal(moneyCents('0.01'),1);assert.equal(moneyCents('100'),10000);
  for(const input of ['',0,-1,'1.234','1e3','1,234.56','NaN','1000000.01'])assert.equal(moneyCents(input),null,String(input));
});
test('moving route stops keeps every point and leaves the input order untouched',()=>{
  const points=[{label:'A'},{label:'B'},{label:'C'}];
  assert.deepEqual(moveStop(points,1,1).map(p=>p.label),['A','C','B']);assert.deepEqual(points.map(p=>p.label),['A','B','C']);assert.deepEqual(moveStop(points,0,-1),points);
});
test('multi-device merge keeps newer edits but never resurrects a deleted trip',()=>{
  const local=[{id:'deleted',start:3,updatedAt:10},{id:'updated',start:2,updatedAt:20,note:'Local edit'}],remote=[{id:'updated',start:2,updatedAt:15,note:'Old'},{id:'remote',start:1,updatedAt:1}];
  const merged=mergeTrips(local,remote,[{id:'deleted'}]);assert.deepEqual(merged.map(t=>t.id),['updated','remote']);assert.equal(merged[0].note,'Local edit');
  assert.equal(mergeTrips(local,[{...local[1],updatedAt:30,note:'New remote'}])[0].id,'deleted');
  assert.equal(mergeTrips(local,[{...local[1],updatedAt:30,note:'New remote'}]).find(t=>t.id==='updated').note,'New remote');
});
