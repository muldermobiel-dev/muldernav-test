/* One active vehicle for planning, traffic rerouting and the car companion. */
(() => {
  'use strict';
  const M=window.MulderMobility,P=window.MulderRoutingPolicy;
  M.routeProfileText=()=>{
    const profile=navigationProfile(),type=profile.type||'car',parts=[profile.name||(navProfiles.find(p=>p[0]===type)||[type,type])[1]];
    if(['truck','bus','van','camper','trailer'].includes(type))parts.push(profile.mass+' t',profile.height+' m hoog');
    parts.push(M.carPlan().avoid.includes('ferry')?'Geen veerponten':'Veerponten toegestaan');
    return parts.join(' · ');
  };
  const original=navView;
  navView=function(on){
    if(on&&!P.accepts(activeRoute,navigationProfile(),M.carPlan().avoid)){
      navNotice('Je route past niet meer bij je voertuiginstellingen. De route wordt opnieuw berekend.');
      e('route').click();return false;
    }
    return original(on);
  };
  // Old menu entry points all open the same saved vehicle editor.
  showProfile=()=>M.open('vehicles');
})();
