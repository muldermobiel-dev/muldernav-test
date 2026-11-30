'use strict';
// Intermediate OSRM legs end in "arrive". Only the final leg is the destination.
function normalizeRoutes(data) {
  for (const route of data.routes || []) {
    for (const [index, leg] of (route.legs || []).entries()) {
      if (index === route.legs.length - 1) continue;
      for (const step of leg.steps || []) {
        if (step.maneuver?.type === 'arrive') step.maneuver.type = 'via';
      }
    }
  }
  return data;
}
module.exports = { normalizeRoutes };
