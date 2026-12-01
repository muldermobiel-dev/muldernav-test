/* Shared calculations used by the web app and its regression checks. */
(() => {
  'use strict';
  const monthKey = value => {
    const date=new Date(value);
    return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
  };
  function filterTrips(trips,{month='',kind='all',search=''}={}) {
    const query=search.trim().toLocaleLowerCase('nl');
    return trips.filter(t=>(!month||monthKey(t.start)===month)&&(kind==='all'||(t.kind||'Privé')===kind)&&(!query||[t.from,t.destination,t.note].join(' ').toLocaleLowerCase('nl').includes(query)));
  }
  function tripTotals(trips) {
    return trips.reduce((total,t)=>{
      const meters=Math.max(0,Number(t.meters)||0),rate=Math.max(0,Number(t.rate)||0);
      total.meters+=meters;total.businessMeters+=t.kind==='Zakelijk'?meters:0;
      total.reimbursementCents+=Math.round(meters/1000*rate*100);
      total.duration+=Math.max(0,(t.end||t.start)-t.start);total.count++;
      return total;
    },{meters:0,businessMeters:0,reimbursementCents:0,duration:0,count:0});
  }
  function moneyCents(value) {
    const s=String(value).trim().replace(',','.');
    if(!/^\d{1,7}(\.\d{1,2})?$/.test(s))return null;
    const [whole,fraction='']=s.split('.');
    const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    return cents>0&&cents<=100000000?cents:null;
  }
  function moveStop(stops,index,delta) {
    const next=index+delta,copy=stops.slice();
    if(index<0||index>=copy.length||next<0||next>=copy.length)return copy;
    [copy[index],copy[next]]=[copy[next],copy[index]];
    return copy;
  }
  function mergeTrips(local,remote,deleted=[]) {
    const removed=new Set(deleted.map(t=>typeof t==='string'?t:t.id)),records=new Map();
    for(const t of [...remote,...local]){
      if(!t.id||removed.has(t.id))continue;
      const existing=records.get(t.id);
      if(!existing||(t.updatedAt||0)>(existing.updatedAt||0))records.set(t.id,t);
    }
    return [...records.values()].sort((a,b)=>b.start-a.start);
  }
  const core={monthKey,filterTrips,tripTotals,moneyCents,moveStop,mergeTrips};
  if(typeof module!=='undefined'&&module.exports)module.exports=core;
  else window.MulderJourney=core;
})();
