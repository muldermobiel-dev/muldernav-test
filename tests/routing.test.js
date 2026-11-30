const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeRoutes}=require('../modules/route-normalizer');

test('a stop between route legs is never announced as the final destination',()=>{
  const arrive=()=>({maneuver:{type:'arrive',location:[5,52]}});
  const data={routes:[{legs:[{steps:[{maneuver:{type:'depart'}},arrive()]},{steps:[arrive()]},{steps:[arrive()]}]}]};
  normalizeRoutes(data);
  assert.deepEqual(data.routes[0].legs.map(l=>l.steps.at(-1).maneuver.type),['via','via','arrive']);
  assert.equal(data.routes[0].legs[0].steps[0].maneuver.type,'depart');
});
